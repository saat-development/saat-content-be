import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { basename, extname } from 'path';
import { EntityManager, Repository } from 'typeorm';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { CreateMediaDto } from './dto/create-media.dto';
import { GetMediaQueryDto } from './dto/get-media-query.dto';
import { UpdateMediaDto } from './dto/update-media.dto';
import { MediaAsset } from './entities/media-asset.entity';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';
import {
  ALLOWED_MEDIA_FILES,
  AllowedMediaFile,
  MAX_MEDIA_FILE_SIZE_BYTES,
} from './media.constants';
import { MediaStorageService } from './media-storage.service';

type MediaUsage = {
  cmsSections: Array<{
    id: string;
    project: ProjectCode;
    pageKey: string;
    sectionKey: string;
  }>;

  siteSettings: Array<{
    id: string;
    project: ProjectCode;
    fields: string[];
  }>;

  seoSettings: Array<{
    id: string;
    project: ProjectCode;
    pagePath: string;
    language: LanguageCode;
  }>;

  total: number;
};

type ValidatedMediaFile = {
  file: UploadedMediaFile;
  allowedFile: AllowedMediaFile;
  originalFilename: string;
  mimeType: string;
};

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,

    @InjectRepository(CmsSection)
    private readonly cmsSectionRepository: Repository<CmsSection>,

    @InjectRepository(SiteSetting)
    private readonly siteSettingRepository: Repository<SiteSetting>,

    @InjectRepository(SeoSetting)
    private readonly seoSettingRepository: Repository<SeoSetting>,

    private readonly mediaStorageService: MediaStorageService,
  ) {}

  async upload(
    uploadedFile: UploadedMediaFile | undefined,
    dto: CreateMediaDto,
    userId: string,
  ): Promise<MediaAsset> {
    const { file, allowedFile, originalFilename, mimeType } = this.validateFile(uploadedFile);
    const mediaId = randomUUID();
    const project = dto.project ?? MediaProject.GENERAL;
    const storedFile = await this.mediaStorageService.store(
      file,
      project,
      mediaId,
    );

    const media = this.mediaRepository.create({
      id: mediaId,
      project,
      originalFilename,
      storageKey: storedFile.storageKey,
      publicUrl: `/public/media/${mediaId}/file`,
      mediaType: allowedFile.mediaType,
      mimeType,
      fileSizeBytes: String(file.buffer.length),
      width: null,
      height: null,
      altText: dto.altText ?? null,
      caption: dto.caption ?? null,
      uploadedBy: userId,
      deletedAt: null,
    });

    try {
      return await this.mediaRepository.save(media);
    } catch (error: unknown) {
      try {
        await this.mediaStorageService.delete(storedFile.storageKey);
      } catch (cleanupError: unknown) {
        this.logger.error(
          `Failed to clean up media file ${storedFile.storageKey}: ${
            cleanupError instanceof Error
              ? cleanupError.message
              : 'Unknown error'
          }`,
        );
      }
      throw error;
    }
  }

  async findAll(query: GetMediaQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const queryBuilder = this.mediaRepository.createQueryBuilder('media');

    if (query.project) {
      queryBuilder.andWhere('media.project = :project', {project: query.project});
    }

    if (query.mediaType) {
      queryBuilder.andWhere('media.mediaType = :mediaType', {mediaType: query.mediaType});
    }

    if (query.search) {
      queryBuilder.andWhere(
        `(
          media.originalFilename ILIKE :search
          OR COALESCE(media.altText, '') ILIKE :search
          OR COALESCE(media.caption, '') ILIKE :search
        )`,
        {
          search: `%${query.search}%`,
        },
      );
    }

    queryBuilder.orderBy('media.createdAt', 'DESC').skip((page - 1) * limit).take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const media = await this.findMediaOrThrow(id);
    const usage = await this.getUsage(id);
    return {
      ...media,
      usage,
    };
  }

  async update(id: string, dto: UpdateMediaDto) {
    if (
      dto.project === undefined &&
      dto.altText === undefined &&
      dto.caption === undefined
    ) {
      throw new BadRequestException('At least one media field is required');
    }

    const result = await this.mediaRepository.update(
      { id },
      {
        ...(dto.project !== undefined ? { project: dto.project } : {}),

        ...(dto.altText !== undefined  ? { altText: dto.altText } : {}),

        ...(dto.caption !== undefined ? { caption: dto.caption } : {}),
      },
    );

    if (result.affected !== 1) {
      throw new NotFoundException('Media asset not found');
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const storageKey = await this.mediaRepository.manager.transaction(
      async (manager): Promise<string> => {
        const mediaRepository = manager.getRepository(MediaAsset);

        const media = await mediaRepository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!media) {
          throw new NotFoundException('Media asset not found');
        }

        const usage = await this.getUsage(id, manager);

        if (usage.total > 0) {
          throw new ConflictException({
            message: 'Media asset is currently in use',
            usage,
          });
        }

        await mediaRepository.softDelete({ id });

        return media.storageKey;
      },
    );

    try {
      await this.mediaStorageService.delete(storageKey);
    } catch (error: unknown) {
      this.logger.error(
        `Failed to delete media file ${storageKey}: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );

      try {
        const restoreResult = await this.mediaRepository.restore({ id });

        if (restoreResult.affected !== 1) {
          throw new Error('Media record was not restored');
        }
      } catch (restoreError: unknown) {
        this.logger.error(
          `Failed to restore media record ${id}: ${
            restoreError instanceof Error
              ? restoreError.message
              : 'Unknown error'
          }`,
        );

        throw new ServiceUnavailableException('Media deletion failed and the database record could not be restored.');
      }

      throw new ServiceUnavailableException('Unable to delete the media file. The database record was restored.');
    }
  }

  private validateFile(
    file: UploadedMediaFile | undefined,
  ): ValidatedMediaFile {
    if (!file) {
      throw new BadRequestException('Media file is required');
    }

    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Media file is empty');
    }

    if (file.buffer.length > MAX_MEDIA_FILE_SIZE_BYTES) {
      throw new BadRequestException('Media file must not exceed 20 MB');
    }

    const mimeType = file.mimetype.trim().toLowerCase();

    const allowedFile = ALLOWED_MEDIA_FILES[mimeType];

    if (!allowedFile) {
      throw new BadRequestException('Unsupported media type. Allowed: JPG, JPEG, PNG, WEBP, GIF, MP4, WEBM and PDF.');
    }

    const originalFilename = basename(file.originalname.replace(/\\/g, '/')).trim();

    if (!originalFilename) {
      throw new BadRequestException('Original filename is required');
    }

    if (originalFilename.length > 255) {
      throw new BadRequestException('Original filename must not exceed 255 characters');
    }

    const extension = extname(originalFilename).toLowerCase();

    if (!allowedFile.extensions.includes(extension)) {
      throw new BadRequestException('File extension does not match the MIME type');
    }

    return {
      file,
      allowedFile,
      originalFilename,
      mimeType,
    };
  }

  private async findMediaOrThrow(id: string): Promise<MediaAsset> {
    const media = await this.mediaRepository.findOne({
      where: {
        id,
      },
    });

    if (!media) {
      throw new NotFoundException('Media asset not found');
    }

    return media;
  }

  private async getUsage(id: string, manager? : EntityManager): Promise<MediaUsage> {
    const cmsSectionRepository = manager? manager.getRepository(CmsSection) : this.cmsSectionRepository;

    const siteSettingRepository = manager? manager.getRepository(SiteSetting) : this.siteSettingRepository;

    const seoSettingRepository = manager? manager.getRepository(SeoSetting) : this.seoSettingRepository;

    const [cmsSections, siteSettings, seoSettings] = await Promise.all([
      cmsSectionRepository.find({
        where: { primaryMediaId: id },
      }),

      siteSettingRepository.find({where: [{ logoMediaId: id }, { faviconMediaId: id }]}),

      seoSettingRepository.find({where: { openGraphImageId: id }})
    ]);

    const cmsSectionReferences = cmsSections.map((section) => ({
      id: section.id,
      project: section.project,
      pageKey: section.pageKey,
      sectionKey: section.sectionKey,
    }));

    const siteSettingReferences = siteSettings.map((setting) => ({
      id: setting.id,
      project: setting.project,
      fields: [
        ...(setting.logoMediaId === id ? ['logoMediaId'] : []),

        ...(setting.faviconMediaId === id ? ['faviconMediaId'] : []),
      ],
    }));

    const seoSettingReferences = seoSettings.map((setting) => ({
      id: setting.id,
      project: setting.project,
      pagePath: setting.pagePath,
      language: setting.language,
    }));

    return {
      cmsSections: cmsSectionReferences,
      siteSettings: siteSettingReferences,
      seoSettings: seoSettingReferences,
      total:
        cmsSectionReferences.length +
        siteSettingReferences.length +
        seoSettingReferences.length,
    };
  }
}
