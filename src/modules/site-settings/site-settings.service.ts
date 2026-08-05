import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { LanguageCode } from 'src/common/enums/language-code.enum';
import { MediaProject } from 'src/common/enums/media-project.enum';
import { ProjectCode } from 'src/common/enums/project-code.enum';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { UpdateSiteSettingDto } from './dto/update-site-settings.dto';
import { SiteSetting } from './entities/site-setting.entity';
import { MediaType } from 'src/common/enums/media-type.enum';

@Injectable()
export class SiteSettingsService {
  constructor(
    @InjectRepository(SiteSetting)
    private readonly siteSettingRepository: Repository<SiteSetting>,
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,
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
    if (!this.haschanges(dto)) {
      throw new BadRequestException(
        'At least one site setting field is required',
      );
    }
    await this.validateMediareferences(project, dto);
    let setting = await this.siteSettingRepository.findOne({
      where: { project },
    });

    if (!setting) {
      if (!dto.brandName) {
        throw new BadRequestException(
          'brandName is required when creating site setting',
        );
      }
      setting = this.siteSettingRepository.create({
        project,
        brandName: dto.brandName,
        logoMediaId: dto.logoMediaId ?? null,
        faviconMediaId: dto.faviconMediaId,
        contactEmail: dto.contactEmail,
        contactPhone: dto.contactPhone,
        addressText: dto.addressText ?? null,
        socialLinks: dto.socialLinks ?? {},
        defaultLanguage: dto.defaultLanguage ?? LanguageCode.KM,
        footerText: dto.footerText ?? null,
        maintenanceMode: dto.maintenanceMode ?? false,
        updatedBy: userId,
      });
    } else {
      this.applyUpdates(setting, dto);
      setting.updatedBy = userId;
    }
    await this.siteSettingRepository.save(setting);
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
    if (dto.footerText !== undefined) {
      setting.footerText = dto.footerText;
    }
    if (dto.maintenanceMode !== undefined) {
      setting.maintenanceMode = dto.maintenanceMode;
    }
  }

  private haschanges(dto: UpdateSiteSettingDto): boolean {
    return Object.values(dto).some((value) => value !== undefined);
  }

  private async validateMediareferences(
    project: ProjectCode,
    dto: UpdateSiteSettingDto,
  ): Promise<void> {
    if (dto.logoMediaId) {
      await this.validateImageMedia(dto.logoMediaId, project, 'logoMediaId');
    }
    if (dto.faviconMediaId) {
      await this.validateImageMedia(
        dto.faviconMediaId,
        project,
        'faviconMediaId',
      );
    }
  }

  private async validateImageMedia(
    mediaId: string,
    project: ProjectCode,
    fieldName: string,
  ): Promise<void> {
    const mediaProject = this.toMediaProject(project);

    const media = await this.mediaRepository.findOne({
      where: {
        id: mediaId,
        mediaType: MediaType.IMAGE,
        project: In([mediaProject, MediaProject.GENERAL]),
        deletedAt: IsNull(),
      },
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
