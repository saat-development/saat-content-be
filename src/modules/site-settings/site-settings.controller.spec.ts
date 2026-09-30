import { ProjectCode } from '../../common/enums/project-code.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { SiteSetting } from './entities/site-setting.entity';
import { SiteSettingsController } from './site-settings.controller';
import { SiteSettingsService } from './site-settings.service';

describe('SiteSettingsController', () => {
  let controller: SiteSettingsController;
  let service: { findOne: jest.Mock; update: jest.Mock };

  const setting = {
    id: 'setting-1',
    project: ProjectCode.WATER,
    brandName: 'SaatWater',
    logoMediaId: null,
    logoMedia: null,
    faviconMediaId: null,
    faviconMedia: null,
    contactEmail: null,
    contactPhone: null,
    addressText: null,
    socialLinks: {},
    defaultLanguage: LanguageCode.EN,
    footerTextEn: 'All rights reserved',
    footerTextKm: null,
    maintenanceMode: false,
    updatedBy: null,
  } as SiteSetting;

  beforeEach(() => {
    service = {
      findOne: jest.fn().mockResolvedValue(setting),
      update: jest.fn().mockResolvedValue(setting),
    };

    controller = new SiteSettingsController(
      service as unknown as SiteSettingsService,
    );
  });

  it('GET response keeps the deprecated footerText field mapped to footerTextEn', async () => {
    const result = await controller.findOne(ProjectCode.WATER);

    expect(result.footerTextEn).toBe('All rights reserved');
    expect(result.footerText).toBe('All rights reserved');
  });

  it('PATCH response keeps the deprecated footerText field mapped to footerTextEn', async () => {
    const result = await controller.update(
      ProjectCode.WATER,
      { footerTextEn: 'All rights reserved' },
      { id: 'user-1' },
    );

    expect(result.footerTextEn).toBe('All rights reserved');
    expect(result.footerText).toBe('All rights reserved');
  });
});
