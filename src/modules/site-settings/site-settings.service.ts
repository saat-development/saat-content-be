import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { UpdateSiteSettingDto } from './dto/update-site-settings.dto';
import { SiteSetting } from './entities/site-setting.entity';

@Injectable()
export class SiteSettingsService {
  constructor(
    @InjectRepository(SiteSetting)
    private readonly siteSettingRepository: Repository<SiteSetting>,

    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findOne(project: ProjectCode): Promise<SiteSetting> {
    const setting = await this.siteSettingRepository.findOne({
      where: { project },
      relations: {
        logoMedia: true,
        faviconMedia: true,
      },
    });

    if (!setting) {
      throw new NotFoundException(`Site setting for ${project} were not found`);
    }

    return setting;
  }

  async update(
    project: ProjectCode,
    dto: UpdateSiteSettingDto,
    userId: string,
  ): Promise<SiteSetting> {
    this.resolveDeprecatedFooterText(dto);

    if (!this.hasChanges(dto)) {
      throw new BadRequestException(
        'At least one site setting field is required',
      );
    }

    await this.siteSettingRepository.manager.transaction(async (manager) => {
      await this.validateMediaReferences(project, dto, manager);

      const repository = manager.getRepository(SiteSetting);

      let setting = await repository.findOne({
        where: { project },
        lock: { mode: 'pessimistic_write' },
      });

      const isCreating = !setting;

      if (!setting) {
        if (!dto.brandName) {
          throw new BadRequestException(
            'brandName is required when creating site setting',
          );
        }

        setting = repository.create({
          project,
          brandName: dto.brandName,
          logoMediaId: dto.logoMediaId ?? null,
          faviconMediaId: dto.faviconMediaId ?? null,
          contactEmail: dto.contactEmail ?? null,
          contactPhone: dto.contactPhone ?? null,
          addressText: dto.addressText ?? null,
          socialLinks: dto.socialLinks ?? {},
          defaultLanguage: dto.defaultLanguage ?? LanguageCode.KM,
          footerTextEn: dto.footerTextEn ?? null,
          footerTextKm: dto.footerTextKm ?? null,
          maintenanceMode: dto.maintenanceMode ?? false,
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
            ? 'SITE_SETTINGS_CREATED'
            : 'SITE_SETTINGS_UPDATED',
          entityType: 'SITE_SETTING',
          entityId: savedSetting.id,
          description: `${project} site settings ${isCreating ? 'created' : 'updated'}`,
          metadata: {
            changedFields: this.getChangedFields(dto),
          },
        },
        manager,
      );
    });

    return this.findOne(project);
  }

  private applyUpdates(setting: SiteSetting, dto: UpdateSiteSettingDto): void {
    if (dto.brandName !== undefined) {
      setting.brandName = dto.brandName;
    }

    if (dto.logoMediaId !== undefined) {
      setting.logoMediaId = dto.logoMediaId;
    }

    if (dto.faviconMediaId !== undefined) {
      setting.faviconMediaId = dto.faviconMediaId;
    }

    if (dto.contactEmail !== undefined) {
      setting.contactEmail = dto.contactEmail;
    }

    if (dto.contactPhone !== undefined) {
      setting.contactPhone = dto.contactPhone;
    }

    if (dto.addressText !== undefined) {
      setting.addressText = dto.addressText;
    }

    if (dto.socialLinks !== undefined) {
      setting.socialLinks = dto.socialLinks;
    }

    if (dto.defaultLanguage !== undefined) {
      setting.defaultLanguage = dto.defaultLanguage;
    }

    if (dto.footerTextEn !== undefined) {
      setting.footerTextEn = dto.footerTextEn;
    }

    if (dto.footerTextKm !== undefined) {
      setting.footerTextKm = dto.footerTextKm;
    }

    if (dto.maintenanceMode !== undefined) {
      setting.maintenanceMode = dto.maintenanceMode;
    }
  }

  /**
   * Maps the deprecated `footerText` request field onto `footerTextEn` for
   * admin clients built before the EN/KM split, so they keep working
   * without a coordinated cutover. Rejects the request if the caller also
   * sent `footerTextEn` with a conflicting value, since silently picking
   * one would surprise whichever field the caller actually intended.
   */
  private resolveDeprecatedFooterText(dto: UpdateSiteSettingDto): void {
    if (dto.footerText === undefined) {
      return;
    }

    if (dto.footerTextEn !== undefined && dto.footerTextEn !== dto.footerText) {
      throw new BadRequestException(
        'footerText and footerTextEn were both provided with different values; send only footerTextEn (footerText is deprecated)',
      );
    }

    dto.footerTextEn = dto.footerText;
    dto.footerText = undefined;
  }

  private hasChanges(dto: UpdateSiteSettingDto): boolean {
    return Object.values(dto).some((value) => value !== undefined);
  }

  private getChangedFields(dto: object): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([field]) => field);
  }

  private async validateMediaReferences(
    project: ProjectCode,
    dto: UpdateSiteSettingDto,
    manager?: EntityManager,
  ): Promise<void> {
    if (dto.logoMediaId) {
      await this.validateImageMedia(
        dto.logoMediaId,
        project,
        'logoMediaId',
        manager,
      );
    }

    if (dto.faviconMediaId) {
      await this.validateImageMedia(
        dto.faviconMediaId,
        project,
        'faviconMediaId',
        manager,
      );
    }
  }

  private async validateImageMedia(
    mediaId: string,
    project: ProjectCode,
    fieldName: string,
    manager?: EntityManager,
  ): Promise<void> {
    const mediaProject = this.toMediaProject(project);
    const mediaRepository = manager
      ? manager.getRepository(MediaAsset)
      : this.mediaRepository;

    const media = await mediaRepository.findOne({
      where: {
        id: mediaId,
        mediaType: MediaType.IMAGE,
        project: In([mediaProject, MediaProject.GENERAL]),
        deletedAt: IsNull(),
      },
      lock: { mode: 'pessimistic_write' },
    });

    if (!media) {
      throw new BadRequestException(
        `${fieldName} must reference an active image from ${project} or GENERAL media`,
      );
    }
  }

  private toMediaProject(project: ProjectCode): MediaProject {
    return project === ProjectCode.WATER
      ? MediaProject.WATER
      : MediaProject.WASH;
  }
}
