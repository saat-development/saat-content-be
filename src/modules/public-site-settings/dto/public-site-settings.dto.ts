import { ProjectCode } from '../../../common/enums/project-code.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

import { MediaAsset } from '../../media/entities/media-asset.entity';
import { SiteSetting } from '../../site-settings/entities/site-setting.entity';
import { PublicMediaDto } from '../../public-media/dto/public-media.dto';

export class PublicSiteSettingsDto {
    project: ProjectCode;
    brandName: string;
    maintenanceMode: boolean;
    logoMedia: PublicMediaDto | null;
    faviconMedia: PublicMediaDto | null;
    contactEmail: string | null;
    contactPhone: string | null;
    addressText: string | null;
    socialLinks: Record<string, unknown>;
    defaultLanguage: LanguageCode;
    footerText: string | null;

    constructor(setting: SiteSetting) {
        this.project = setting.project;
        this.brandName = setting.brandName;
        this.maintenanceMode = setting.maintenanceMode;

        this.logoMedia = setting.logoMedia
            ? this.mapMedia(setting.logoMedia)
            : null;

        this.faviconMedia = setting.faviconMedia
            ? this.mapMedia(setting.faviconMedia)
            : null;

        this.contactEmail = setting.contactEmail;

        this.contactPhone = setting.contactPhone;

        this.addressText = setting.addressText;

        this.socialLinks = setting.socialLinks;

        this.defaultLanguage = setting.defaultLanguage;

        this.footerText = setting.footerText;
    }

    private mapMedia(media: MediaAsset): PublicMediaDto {
        return {
            id: media.id,
            url: media.publicUrl,
            mediaType: media.mediaType,
            mimeType: media.mimeType,
            width: media.width,
            height: media.height,
            altText: media.altText,
            caption: media.caption,
        };
    }
}