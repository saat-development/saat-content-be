import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { basename, extname } from 'path';
import { EntityManager, Repository } from 'typeorm';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { CreateMediaDto } from './dto/create-media.dto';
import { GetMediaQueryDto, MediaUsageFilter } from './dto/get-media-query.dto';
import { UpdateMediaDto } from './dto/update-media.dto';
import { MediaAsset } from './entities/media-asset.entity';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';
import {
  ALLOWED_MEDIA_FILES,
  AllowedMediaFile,
  MAX_MEDIA_FILE_SIZE_BYTES,
} from './media.constants';
import { MediaStorageService } from './media-storage.service';

export type MediaAssetWithUsage = MediaAsset & { usageCount: number };

export type MediaSummary = {
  total: number;
  images: number;
  documents: number;
  videos: number;
  others: number;
  inUse: number;
};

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
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async upload(
    uploadedFile: UploadedMediaFile | undefined,
    dto: CreateMediaDto,
    userId: string,
  ): Promise<MediaAsset> {
    const { file, allowedFile, originalFilename, mimeType } =
      this.validateFile(uploadedFile);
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
      return await this.mediaRepository.manager.transaction(async (manager) => {
        const mediaRepository = manager.getRepository(MediaAsset);
        const savedMedia = await mediaRepository.save(media);

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: this.toAuditProject(savedMedia.project),
            action: 'MEDIA_UPLOADED',
            entityType: 'MEDIA_ASSET',
            entityId: savedMedia.id,
            description: `${savedMedia.originalFilename} uploaded`,
            metadata: {
              mediaType: savedMedia.mediaType,
              project: savedMedia.project,
            },
          },
          manager,
        );

        return savedMedia;
      });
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

  async findAll(query: GetMediaQueryDto): Promise<{
    data: MediaAssetWithUsage[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const queryBuilder = this.mediaRepository.createQueryBuilder('media');

    if (query.project) {
      queryBuilder.andWhere('media.project = :project', {
        project: query.project,
      });
    }

    if (query.mediaType) {
      queryBuilder.andWhere('media.mediaType = :mediaType', {
        mediaType: query.mediaType,
      });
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

    if (query.usage && query.usage !== MediaUsageFilter.ALL) {
      const subQuery = this.mediaRepository
        .createQueryBuilder('m')
        .select('m.id')
        .leftJoin('cms_sections', 'cs', 'cs.primary_media_id = m.id')
        .leftJoin(
          'site_settings',
          'ss',
          'ss.logo_media_id = m.id OR ss.favicon_media_id = m.id',
        )
        .leftJoin('seo_settings', 'se', 'se.open_graph_image_id = m.id');

      if (query.project) {
        subQuery.andWhere('m.project = :project', { project: query.project });
      }

      if (query.usage === MediaUsageFilter.IN_USE) {
        subQuery.andWhere(
          'cs.id IS NOT NULL OR ss.id IS NOT NULL OR se.id IS NOT NULL',
        );
      } else if (query.usage === MediaUsageFilter.UNUSED) {
        subQuery.andWhere('cs.id IS NULL AND ss.id IS NULL AND se.id IS NULL');
      }

      queryBuilder.andWhere(`media.id IN (${subQuery.getQuery()})`);
      queryBuilder.setParameters({
        ...queryBuilder.getParameters(),
        ...subQuery.getParameters(),
      });
    }

    queryBuilder
      .orderBy('media.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await queryBuilder.getManyAndCount();

    const usageMap = await this.getUsageCountBatch(
      items.map((item) => item.id),
    );

    const data: MediaAssetWithUsage[] = items.map((item) => ({
      ...item,
      usageCount: usageMap.get(item.id) ?? 0,
    }));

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

  private async getUsageCountBatch(
    mediaIds: string[],
  ): Promise<Map<string, number>> {
    if (mediaIds.length === 0) {
      return new Map();
    }

    const sql = `
      SELECT media_id, COUNT(*)::int AS cnt
      FROM (
        SELECT primary_media_id AS media_id
        FROM cms_sections
        WHERE primary_media_id = ANY($1::uuid[])

        UNION ALL

        SELECT logo_media_id AS media_id
        FROM site_settings
        WHERE logo_media_id = ANY($1::uuid[])

        UNION ALL

        SELECT favicon_media_id AS media_id
        FROM site_settings
        WHERE favicon_media_id = ANY($1::uuid[])

        UNION ALL

        SELECT open_graph_image_id AS media_id
        FROM seo_settings
        WHERE open_graph_image_id = ANY($1::uuid[])
      ) refs
      WHERE media_id IS NOT NULL
      GROUP BY media_id
    `;

    const rows = (await this.mediaRepository.manager.query(sql, [
      mediaIds,
    ])) as unknown as Array<{ media_id: string; cnt: number }>;

    const usageMap = new Map<string, number>();
    for (const row of rows) {
      usageMap.set(row.media_id, Number(row.cnt));
    }

    return usageMap;
  }

  async getSummary(query: GetMediaQueryDto): Promise<MediaSummary> {
    const project = query.project;

    const buildMediaQuery = (mediaType?: MediaType) => {
      const qb = this.mediaRepository.createQueryBuilder('media');

      if (mediaType) {
        qb.andWhere('media.mediaType = :mediaType', { mediaType });
      }

      if (project) {
        qb.andWhere('media.project = :project', { project });
      }

      return qb;
    };

    const total = await buildMediaQuery().getCount();
    const images = await buildMediaQuery(MediaType.IMAGE).getCount();
    const documents = await buildMediaQuery(MediaType.DOCUMENT).getCount();
    const videos = await buildMediaQuery(MediaType.VIDEO).getCount();
    const others = await buildMediaQuery(MediaType.OTHER).getCount();
    const inUse = await this.countUsedMediaByAssetProject(project);

    return {
      total,
      images,
      documents,
      videos,
      others,
      inUse,
    };
  }

  private async countUsedMediaByAssetProject(
    project?: MediaProject,
  ): Promise<number> {
    const mediaProjectCondition = project ? 'ma.project = $1' : '1 = 1';
    const parameters = project ? [project] : [];

    const sql = `
      SELECT COUNT(DISTINCT ma.id) AS cnt
      FROM media_assets ma
      WHERE ma.deleted_at IS NULL
        AND ${mediaProjectCondition}
        AND EXISTS (
          SELECT 1
          FROM (
            SELECT primary_media_id AS media_id
            FROM cms_sections
            WHERE primary_media_id IS NOT NULL
            UNION ALL
            SELECT logo_media_id AS media_id
            FROM site_settings
            WHERE logo_media_id IS NOT NULL
            UNION ALL
            SELECT favicon_media_id AS media_id
            FROM site_settings
            WHERE favicon_media_id IS NOT NULL
            UNION ALL
            SELECT open_graph_image_id AS media_id
            FROM seo_settings
            WHERE open_graph_image_id IS NOT NULL
          ) refs
          WHERE refs.media_id = ma.id
        )
    `;

    const rows = (await this.mediaRepository.manager.query(
      sql,
      parameters,
    )) as unknown as Array<{ cnt: number }>;

    return Number(rows[0]?.cnt ?? 0);
  }

  async findOne(id: string) {
    const media = await this.findMediaOrThrow(id);
    const usage = await this.getUsage(id);
    return {
      ...media,
      usage,
    };
  }

  async update(id: string, dto: UpdateMediaDto, userId: string) {
    if (
      dto.project === undefined &&
      dto.altText === undefined &&
      dto.caption === undefined
    ) {
      throw new BadRequestException('At least one media field is required');
    }

    await this.mediaRepository.manager.transaction(async (manager) => {
      const mediaRepository = manager.getRepository(MediaAsset);

      const media = await mediaRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!media) {
        throw new NotFoundException('Media asset not found');
      }

      if (dto.project !== undefined) {
        media.project = dto.project;
      }

      if (dto.altText !== undefined) {
        media.altText = dto.altText;
      }

      if (dto.caption !== undefined) {
        media.caption = dto.caption;
      }

      const savedMedia = await mediaRepository.save(media);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: this.toAuditProject(savedMedia.project),
          action: 'MEDIA_UPDATED',
          entityType: 'MEDIA_ASSET',
          entityId: savedMedia.id,
          description: `${savedMedia.originalFilename} updated`,
          metadata: {
            changedFields: Object.entries(dto)
              .filter(([, value]) => value !== undefined)
              .map(([field]) => field),
          },
        },
        manager,
      );
    });

    return this.findOne(id);
  }

  async replaceFile(
    id: string,
    uploadedFile: UploadedMediaFile | undefined,
    userId: string,
  ): Promise<MediaAsset> {
    const { file, allowedFile, originalFilename, mimeType } =
      this.validateFile(uploadedFile);

    const stagedFile = await this.mediaStorageService.stageFile(
      file,
      (await this.findMediaOrThrow(id)).project,
      id,
    );

    const newStorageKey = stagedFile.storageKey;

    return await this.mediaRepository.manager
      .transaction(async (manager) => {
        const mediaRepository = manager.getRepository(MediaAsset);

        const mediaToUpdate = await mediaRepository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!mediaToUpdate) {
          await this.mediaStorageService.cleanupStagedFile(stagedFile);
          throw new NotFoundException('Media asset not found');
        }

        const oldStorageKey = mediaToUpdate.storageKey;
        const oldOriginalFilename = mediaToUpdate.originalFilename;
        const oldMimeType = mediaToUpdate.mimeType;
        const oldFileSizeBytes = mediaToUpdate.fileSizeBytes;
        const oldMediaType = mediaToUpdate.mediaType;

        await this.validateReplacementConstraints(
          mediaToUpdate,
          allowedFile.mediaType,
          manager,
        );

        mediaToUpdate.originalFilename = originalFilename;
        mediaToUpdate.storageKey = newStorageKey;
        mediaToUpdate.publicUrl = `/public/media/${id}/file`;
        mediaToUpdate.mediaType = allowedFile.mediaType;
        mediaToUpdate.mimeType = mimeType;
        mediaToUpdate.fileSizeBytes = String(file.buffer.length);
        mediaToUpdate.width = null;
        mediaToUpdate.height = null;

        const savedMedia = await mediaRepository.save(mediaToUpdate);

        await this.mediaStorageService.promoteStagedFile(stagedFile);

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: this.toAuditProject(savedMedia.project),
            action: 'MEDIA_FILE_REPLACED',
            entityType: 'MEDIA_ASSET',
            entityId: savedMedia.id,
            description: `${oldOriginalFilename} replaced with ${savedMedia.originalFilename}`,
            metadata: {
              oldFilename: oldOriginalFilename,
              newFilename: savedMedia.originalFilename,
              oldMediaType: oldMediaType,
              newMediaType: savedMedia.mediaType,
              oldMimeType,
              newMimeType: mimeType,
              oldFileSizeBytes,
              newFileSizeBytes: String(file.buffer.length),
            },
          },
          manager,
        );

        return { savedMedia, oldStorageKey, stagedFile };
      })
      .then(
        async ({ savedMedia, oldStorageKey }) => {
          await this.mediaStorageService.deleteOldFileAfterCommit(
            oldStorageKey,
          );
          return savedMedia;
        },
        async (error: unknown) => {
          if (stagedFile.promoted) {
            await this.mediaStorageService.delete(stagedFile.storageKey);
          } else {
            await this.mediaStorageService.cleanupStagedFile(stagedFile);
          }
          throw error;
        },
      );
  }

  private async validateReplacementConstraints(
    media: MediaAsset,
    newMediaType: MediaType,
    manager: EntityManager,
  ): Promise<void> {
    const siteSettingRepository = manager.getRepository(SiteSetting);
    const seoSettingRepository = manager.getRepository(SeoSetting);

    const [siteSettings, seoSettings] = await Promise.all([
      siteSettingRepository.find({
        where: [{ logoMediaId: media.id }, { faviconMediaId: media.id }],
      }),
      seoSettingRepository.find({ where: { openGraphImageId: media.id } }),
    ]);

    const isUsedAsLogo = siteSettings.some((s) => s.logoMediaId === media.id);
    const isUsedAsFavicon = siteSettings.some(
      (s) => s.faviconMediaId === media.id,
    );
    const isUsedAsOpenGraphImage = seoSettings.length > 0;

    const isUsedAsImageOnly =
      isUsedAsLogo || isUsedAsFavicon || isUsedAsOpenGraphImage;

    if (isUsedAsImageOnly && newMediaType !== MediaType.IMAGE) {
      const roles: string[] = [];
      if (isUsedAsLogo) roles.push('logo');
      if (isUsedAsFavicon) roles.push('favicon');
      if (isUsedAsOpenGraphImage) roles.push('open graph image');

      throw new BadRequestException(
        `Media asset is used as ${roles.join(', ')} which requires IMAGE type; cannot replace with ${newMediaType}`,
      );
    }
  }

  async remove(id: string, userId: string): Promise<void> {
    const deletedMedia = await this.mediaRepository.manager.transaction(
      async (manager) => {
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

        const result = await mediaRepository.softDelete({ id });

        if (result.affected !== 1) {
          throw new NotFoundException('Media asset not found');
        }

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: this.toAuditProject(media.project),
            action: 'MEDIA_DELETED',
            entityType: 'MEDIA_ASSET',
            entityId: media.id,
            description: `${media.originalFilename} deleted`,
            metadata: {
              mediaType: media.mediaType,
              project: media.project,
            },
          },
          manager,
        );

        return {
          id: media.id,
          project: media.project,
          originalFilename: media.originalFilename,
          mediaType: media.mediaType,
          storageKey: media.storageKey,
        };
      },
    );
    try {
      await this.mediaStorageService.delete(deletedMedia.storageKey);
    } catch (error: unknown) {
      this.logger.error(
        `Media ${deletedMedia.id} was deleted from the database and audited, ` +
          `but physical file cleanup failed for ${deletedMedia.storageKey}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
      );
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
      throw new BadRequestException(
        'Unsupported media type. Allowed: JPG, JPEG, PNG, WEBP, GIF, MP4, WEBM and PDF.',
      );
    }

    const originalFilename = basename(
      file.originalname.replace(/\\/g, '/'),
    ).trim();

    if (!originalFilename) {
      throw new BadRequestException('Original filename is required');
    }

    if (originalFilename.length > 255) {
      throw new BadRequestException(
        'Original filename must not exceed 255 characters',
      );
    }

    const extension = extname(originalFilename).toLowerCase();

    if (!allowedFile.extensions.includes(extension)) {
      throw new BadRequestException(
        'File extension does not match the MIME type',
      );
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

  private async getUsage(
    id: string,
    manager?: EntityManager,
  ): Promise<MediaUsage> {
    const cmsSectionRepository = manager
      ? manager.getRepository(CmsSection)
      : this.cmsSectionRepository;

    const siteSettingRepository = manager
      ? manager.getRepository(SiteSetting)
      : this.siteSettingRepository;

    const seoSettingRepository = manager
      ? manager.getRepository(SeoSetting)
      : this.seoSettingRepository;

    const [cmsSections, siteSettings, seoSettings] = await Promise.all([
      cmsSectionRepository.find({
        where: { primaryMediaId: id },
      }),

      siteSettingRepository.find({
        where: [{ logoMediaId: id }, { faviconMediaId: id }],
      }),

      seoSettingRepository.find({ where: { openGraphImageId: id } }),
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
  private toAuditProject(project: MediaProject): ProjectCode | null {
    if (project === MediaProject.WATER) {
      return ProjectCode.WATER;
    }

    if (project === MediaProject.WASH) {
      return ProjectCode.WASH;
    }

    return null;
  }
}
