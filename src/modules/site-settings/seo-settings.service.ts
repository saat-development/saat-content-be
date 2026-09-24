import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  In,
  IsNull,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { UpdateSeoSettingsDto } from './dto/update-seo-settings.dto';
import { SeoSettingsResponseDto } from './dto/seo-settings-response.dto';
import { SeoSetting } from './entities/seo-setting.entity';

type PostgresDriverError = {
  code?: string;
};

@Injectable()
export class SeoSettingsService {
  constructor(
    @InjectRepository(SeoSetting)
    private readonly seoSettingRepository: Repository<SeoSetting>,

    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  /**
   * Unlike SiteSettingsService.findOne, this never 404s on an absent row —
   * the write side is an upsert (a row is only ever created on first
   * PATCH), so the admin UI loads this to prefill the form whether or not
   * anything has been saved yet, rather than needing to special-case a
   * "not found" response into an empty form.
   */
  async findOne(
    project: ProjectCode,
    pagePath: string,
    language: LanguageCode,
  ): Promise<SeoSettingsResponseDto> {
    const setting = await this.seoSettingRepository.findOne({
      where: { project, pagePath, language },
      relations: { openGraphImage: true },
    });

    if (!setting) {
      return this.toEmptyResponse(project, pagePath, language);
    }

    return this.toResponse(setting);
  }

  async upsert(
    project: ProjectCode,
    pagePath: string,
    language: LanguageCode,
    dto: UpdateSeoSettingsDto,
    userId: string,
  ): Promise<SeoSettingsResponseDto> {
    if (!this.hasChanges(dto)) {
      throw new BadRequestException(
        'At least one SEO setting field is required',
      );
    }

    let savedId: string | undefined;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        savedId = await this.seoSettingRepository.manager.transaction(
          async (manager) => {
            await this.validateOpenGraphImage(dto, project, manager);

            const repository = manager.getRepository(SeoSetting);

            let setting = await repository.findOne({
              where: { project, pagePath, language },
              lock: { mode: 'pessimistic_write' },
            });

            const isCreating = !setting;

            if (!setting) {
              setting = repository.create({
                project,
                pagePath,
                language,
                slug: dto.slug ?? null,
                metaTitle: dto.metaTitle ?? null,
                metaDescription: dto.metaDescription ?? null,
                openGraphTitle: dto.openGraphTitle ?? null,
                openGraphDescription: dto.openGraphDescription ?? null,
                openGraphImageId: dto.openGraphImageId ?? null,
                canonicalUrl: dto.canonicalUrl ?? null,
                robotsIndex: dto.robotsIndex ?? true,
                robotsFollow: dto.robotsFollow ?? true,
                includeInSitemap: dto.includeInSitemap ?? true,
                updatedBy: userId,
              });
            } else {
              this.applyUpdates(setting, dto);
              setting.updatedBy = userId;
            }

            const savedSetting = await repository.save(setting);

            await this.auditLogsService.record(
              {
                actorUserId: userId,
                project,
                action: isCreating
                  ? 'SEO_SETTINGS_CREATED'
                  : 'SEO_SETTINGS_UPDATED',
                entityType: 'SEO_SETTING',
                entityId: savedSetting.id,
                description: `${project} SEO settings for "${pagePath}" (${language}) ${isCreating ? 'created' : 'updated'}`,
                metadata: {
                  pagePath,
                  language,
                  changedFields: this.getChangedFields(dto),
                },
              },
              manager,
            );

            return savedSetting.id;
          },
        );
        break;
      } catch (error: unknown) {
        if (!this.isUniqueConstraintError(error) || attempt === 1) {
          throw error;
        }
      }
    }

    const saved = await this.seoSettingRepository.findOne({
      where: { id: savedId },
      relations: { openGraphImage: true },
    });

    return this.toResponse(saved!);
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as PostgresDriverError;

    return driverError.code === '23505';
  }

  private applyUpdates(setting: SeoSetting, dto: UpdateSeoSettingsDto): void {
    if (dto.slug !== undefined) setting.slug = dto.slug;
    if (dto.metaTitle !== undefined) setting.metaTitle = dto.metaTitle;
    if (dto.metaDescription !== undefined)
      setting.metaDescription = dto.metaDescription;
    if (dto.openGraphTitle !== undefined)
      setting.openGraphTitle = dto.openGraphTitle;
    if (dto.openGraphDescription !== undefined) {
      setting.openGraphDescription = dto.openGraphDescription;
    }
    if (dto.openGraphImageId !== undefined)
      setting.openGraphImageId = dto.openGraphImageId;
    if (dto.canonicalUrl !== undefined) setting.canonicalUrl = dto.canonicalUrl;
    if (dto.robotsIndex !== undefined) setting.robotsIndex = dto.robotsIndex;
    if (dto.robotsFollow !== undefined) setting.robotsFollow = dto.robotsFollow;
    if (dto.includeInSitemap !== undefined)
      setting.includeInSitemap = dto.includeInSitemap;
  }

  private hasChanges(dto: UpdateSeoSettingsDto): boolean {
    return Object.values(dto).some((value) => value !== undefined);
  }

  private getChangedFields(dto: object): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([field]) => field);
  }

  private async validateOpenGraphImage(
    dto: UpdateSeoSettingsDto,
    project: ProjectCode,
    manager: EntityManager,
  ): Promise<void> {
    if (!dto.openGraphImageId) return;

    const mediaProject = this.toMediaProject(project);
    const mediaRepository = manager.getRepository(MediaAsset);

    const media = await mediaRepository.findOne({
      where: {
        id: dto.openGraphImageId,
        mediaType: MediaType.IMAGE,
        project: In([mediaProject, MediaProject.GENERAL]),
        deletedAt: IsNull(),
      },
      lock: { mode: 'pessimistic_write' },
    });

    if (!media) {
      throw new BadRequestException(
        `openGraphImageId must reference an active image from ${project} or GENERAL media`,
      );
    }
  }

  private toMediaProject(project: ProjectCode): MediaProject {
    return project === ProjectCode.WATER
      ? MediaProject.WATER
      : MediaProject.WASH;
  }

  private toResponse(setting: SeoSetting): SeoSettingsResponseDto {
    return {
      id: setting.id,
      project: setting.project,
      pagePath: setting.pagePath,
      language: setting.language,
      slug: setting.slug,
      metaTitle: setting.metaTitle,
      metaDescription: setting.metaDescription,
      openGraphTitle: setting.openGraphTitle,
      openGraphDescription: setting.openGraphDescription,
      openGraphImageId: setting.openGraphImageId,
      openGraphImageUrl: setting.openGraphImage?.publicUrl ?? null,
      canonicalUrl: setting.canonicalUrl,
      robotsIndex: setting.robotsIndex,
      robotsFollow: setting.robotsFollow,
      includeInSitemap: setting.includeInSitemap,
      updatedBy: setting.updatedBy,
      createdAt: setting.createdAt,
      updatedAt: setting.updatedAt,
    };
  }

  private toEmptyResponse(
    project: ProjectCode,
    pagePath: string,
    language: LanguageCode,
  ): SeoSettingsResponseDto {
    return {
      id: null,
      project,
      pagePath,
      language,
      slug: null,
      metaTitle: null,
      metaDescription: null,
      openGraphTitle: null,
      openGraphDescription: null,
      openGraphImageId: null,
      openGraphImageUrl: null,
      canonicalUrl: null,
      robotsIndex: true,
      robotsFollow: true,
      includeInSitemap: true,
      updatedBy: null,
      createdAt: null,
      updatedAt: null,
    };
  }
}
