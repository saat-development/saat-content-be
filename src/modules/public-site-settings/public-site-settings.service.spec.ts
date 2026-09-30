import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicSiteSettingsService } from './public-site-settings.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';

type SiteSettingsRepoMock = {
  findOne: jest.Mock;
};

function makeMedia(id: string): Partial<MediaAsset> {
  return {
    id,
    project: MediaProject.WATER,
    publicUrl: `https://cdn.example.com/${id}.png`,
    mediaType: MediaType.IMAGE,
    mimeType: 'image/png',
    width: 256,
    height: 256,
    altText: `${id} alt`,
    caption: null,
  };
}

describe('PublicSiteSettingsService', () => {
  let service: PublicSiteSettingsService;
  let siteSettingRepo: SiteSettingsRepoMock;

  const baseSetting: Partial<SiteSetting> = {
    project: ProjectCode.WATER,
    brandName: 'SaatWater',
    maintenanceMode: false,
    logoMedia: makeMedia('logo') as MediaAsset,
    faviconMedia: makeMedia('favicon') as MediaAsset,
    contactEmail: 'info@saatwater.com',
    contactPhone: '+855123456789',
    addressText: 'Phnom Penh, Cambodia',
    socialLinks: { facebook: 'https://facebook.com/saatwater' },
    defaultLanguage: LanguageCode.EN,
    footerTextEn: 'All rights reserved',
    footerTextKm: null,
  };

  beforeEach(() => {
    siteSettingRepo = {
      findOne: jest.fn(),
    };

    service = new PublicSiteSettingsService(
      siteSettingRepo as unknown as Repository<SiteSetting>,
    );
  });

  it('looks up settings by project with logo and favicon relations', async () => {
    siteSettingRepo.findOne.mockResolvedValue({ ...baseSetting });

    await service.getSiteSettings(ProjectCode.WATER);

    expect(siteSettingRepo.findOne).toHaveBeenCalledWith({
      where: { project: ProjectCode.WATER },
      relations: { logoMedia: true, faviconMedia: true },
    });
  });

  it('maps settings including logo and favicon media to the public dto', async () => {
    siteSettingRepo.findOne.mockResolvedValue({ ...baseSetting });

    const result = await service.getSiteSettings(ProjectCode.WATER);

    expect(result).toEqual({
      project: ProjectCode.WATER,
      brandName: 'SaatWater',
      maintenanceMode: false,
      logoMedia: {
        id: 'logo',
        url: 'https://cdn.example.com/logo.png',
        mediaType: MediaType.IMAGE,
        mimeType: 'image/png',
        width: 256,
        height: 256,
        altText: 'logo alt',
        caption: null,
      },
      faviconMedia: {
        id: 'favicon',
        url: 'https://cdn.example.com/favicon.png',
        mediaType: MediaType.IMAGE,
        mimeType: 'image/png',
        width: 256,
        height: 256,
        altText: 'favicon alt',
        caption: null,
      },
      contactEmail: 'info@saatwater.com',
      contactPhone: '+855123456789',
      addressText: 'Phnom Penh, Cambodia',
      socialLinks: { facebook: 'https://facebook.com/saatwater' },
      defaultLanguage: LanguageCode.EN,
      footerTextEn: 'All rights reserved',
      footerTextKm: null,
      footerText: 'All rights reserved',
    });
  });

  it('returns null logo and favicon media when they are not set', async () => {
    siteSettingRepo.findOne.mockResolvedValue({
      ...baseSetting,
      logoMedia: null,
      faviconMedia: null,
    });

    const result = await service.getSiteSettings(ProjectCode.WASH);

    expect(result.logoMedia).toBeNull();
    expect(result.faviconMedia).toBeNull();
  });

  it('throws NotFoundException when settings do not exist for the project', async () => {
    siteSettingRepo.findOne.mockResolvedValue(null);

    await expect(service.getSiteSettings(ProjectCode.WASH)).rejects.toThrow(
      new NotFoundException('Site settings not found'),
    );
  });
});
