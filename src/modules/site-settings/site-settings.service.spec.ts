import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { SiteSetting } from './entities/site-setting.entity';
import { SiteSettingsService } from './site-settings.service';

describe('SiteSettingsService', () => {
  let service: SiteSettingsService;
  let managerSettingRepo: Record<string, jest.Mock>;
  let managerMediaRepo: Record<string, jest.Mock>;
  let settingRepo: Record<string, any>;
  let mediaRepo: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const baseSetting = {
    id: 'setting-1',
    project: ProjectCode.WATER,
    brandName: 'SaatWater',
    logoMediaId: null,
    faviconMediaId: null,
    contactEmail: null,
    contactPhone: null,
    addressText: null,
    socialLinks: {},
    defaultLanguage: LanguageCode.KM,
    footerTextEn: null,
    footerTextKm: null,
    maintenanceMode: false,
    updatedBy: null,
  };

  const activeImage = {
    id: 'media-1',
    mediaType: MediaType.IMAGE,
    project: MediaProject.WATER,
    deletedAt: null,
  };

  beforeEach(() => {
    managerSettingRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (setting) => setting),
      create: jest
        .fn()
        .mockImplementation((data) => ({ ...baseSetting, ...data })),
    };
    managerMediaRepo = {
      findOne: jest.fn().mockResolvedValue(activeImage),
    };

    settingRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      find: jest.fn(),
      manager: {
        transaction: jest.fn((cb) =>
          cb({
            getRepository: jest.fn((entity: unknown) =>
              entity === MediaAsset ? managerMediaRepo : managerSettingRepo,
            ),
          }),
        ),
      },
    };

    mediaRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(),
    };

    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new SiteSettingsService(
      settingRepo as unknown as Repository<SiteSetting>,
      mediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('findOne', () => {
    it('returns the setting with logo and favicon relations', async () => {
      const setting = { ...baseSetting, logoMedia: activeImage } as SiteSetting;
      settingRepo.findOne.mockResolvedValue(setting);

      const result = await service.findOne(ProjectCode.WATER);

      expect(settingRepo.findOne).toHaveBeenCalledWith({
        where: { project: ProjectCode.WATER },
        relations: { logoMedia: true, faviconMedia: true },
      });
      expect(result).toEqual(setting);
    });

    it.each([ProjectCode.WATER, ProjectCode.WASH])(
      'throws NotFoundException when settings for %s do not exist',
      async (project) => {
        settingRepo.findOne.mockResolvedValue(null);

        await expect(service.findOne(project)).rejects.toThrow(
          NotFoundException,
        );
      },
    );
  });

  describe('update', () => {
    it('rejects an empty payload', async () => {
      await expect(
        service.update(ProjectCode.WATER, {}, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates default settings when none exist yet', async () => {
      settingRepo.findOne.mockResolvedValue({
        ...baseSetting,
        id: 'new-1',
      });
      managerSettingRepo.save.mockImplementation(async (setting) => ({
        ...setting,
        id: 'new-1',
      }));

      const result = await service.update(
        ProjectCode.WATER,
        { brandName: 'SaatWater' },
        'user-1',
      );

      expect(managerSettingRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          brandName: 'SaatWater',
          logoMediaId: null,
          faviconMediaId: null,
          socialLinks: {},
          defaultLanguage: LanguageCode.KM,
          maintenanceMode: false,
          updatedBy: 'user-1',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SITE_SETTINGS_CREATED' }),
        expect.objectContaining({ getRepository: expect.any(Function) }),
      );
      expect(result.id).toBe('new-1');
    });

    it('requires brandName when creating', async () => {
      settingRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update(ProjectCode.WATER, { footerTextEn: 'hi' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('merges only provided fields on update', async () => {
      const existing = {
        ...baseSetting,
        brandName: 'Old Brand',
        contactEmail: 'old@example.com',
        maintenanceMode: true,
      } as SiteSetting;
      managerSettingRepo.findOne.mockResolvedValue(existing);
      managerSettingRepo.save.mockImplementation(async (s) => s);
      settingRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { brandName: 'New Brand', contactEmail: 'new@example.com' },
        'user-2',
      );

      expect(result.brandName).toBe('New Brand');
      expect(result.contactEmail).toBe('new@example.com');
      expect(result.maintenanceMode).toBe(true);
      expect(result.updatedBy).toBe('user-2');
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SITE_SETTINGS_UPDATED',
          metadata: { changedFields: ['brandName', 'contactEmail'] },
        }),
        expect.anything(),
      );
    });

    it('maps the deprecated footerText field onto footerTextEn', async () => {
      const existing = { ...baseSetting } as SiteSetting;
      managerSettingRepo.findOne.mockResolvedValue(existing);
      managerSettingRepo.save.mockImplementation(async (s) => s);
      settingRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { footerText: 'legacy client text' },
        'user-1',
      );

      expect(result.footerTextEn).toBe('legacy client text');
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: { changedFields: ['footerTextEn'] },
        }),
        expect.anything(),
      );
    });

    it('accepts footerText and footerTextEn together when they agree', async () => {
      const existing = { ...baseSetting } as SiteSetting;
      managerSettingRepo.findOne.mockResolvedValue(existing);
      managerSettingRepo.save.mockImplementation(async (s) => s);
      settingRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { footerText: 'same text', footerTextEn: 'same text' },
        'user-1',
      );

      expect(result.footerTextEn).toBe('same text');
    });

    it('rejects footerText and footerTextEn together when they conflict', async () => {
      settingRepo.findOne.mockResolvedValue(baseSetting);

      await expect(
        service.update(
          ProjectCode.WATER,
          { footerText: 'legacy value', footerTextEn: 'new value' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts an image owned by the same project', async () => {
      managerSettingRepo.findOne.mockResolvedValue({
        ...baseSetting,
      });
      managerSettingRepo.save.mockImplementation(async (s) => s);
      settingRepo.findOne.mockResolvedValue(baseSetting);

      await service.update(
        ProjectCode.WASH,
        { logoMediaId: 'media-2' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'media-2',
            mediaType: MediaType.IMAGE,
          }),
          lock: { mode: 'pessimistic_write' },
        }),
      );
    });

    it('merges every supported field when provided', async () => {
      const existing = { ...baseSetting } as SiteSetting;
      managerSettingRepo.findOne.mockResolvedValue(existing);
      managerSettingRepo.save.mockImplementation(async (s) => s);
      settingRepo.findOne.mockResolvedValue(existing);

      await service.update(
        ProjectCode.WATER,
        {
          logoMediaId: 'logo-1',
          faviconMediaId: 'favicon-1',
          contactPhone: '+855123456',
          addressText: 'Phnom Penh',
          socialLinks: { facebook: 'https://facebook.com/saatwater' },
          defaultLanguage: LanguageCode.EN,
          footerTextEn: '© SaatWater',
          maintenanceMode: true,
        },
        'user-3',
      );

      expect(managerSettingRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          logoMediaId: 'logo-1',
          faviconMediaId: 'favicon-1',
          contactPhone: '+855123456',
          addressText: 'Phnom Penh',
          socialLinks: { facebook: 'https://facebook.com/saatwater' },
          defaultLanguage: LanguageCode.EN,
          footerTextEn: '© SaatWater',
          maintenanceMode: true,
        }),
      );
    });

    it('rejects a missing or non-image media reference', async () => {
      managerMediaRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update(ProjectCode.WATER, { logoMediaId: 'missing' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSettingRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a favicon reference that does not exist', async () => {
      managerMediaRepo.findOne
        .mockResolvedValueOnce(activeImage)
        .mockResolvedValueOnce(null);

      await expect(
        service.update(
          ProjectCode.WATER,
          { logoMediaId: 'media-1', faviconMediaId: 'media-broken' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('skips media validation when no media references are provided', async () => {
      settingRepo.findOne.mockResolvedValue({ ...baseSetting });
      managerSettingRepo.save.mockImplementation(async (s) => s);

      await service.update(
        ProjectCode.WASH,
        { brandName: 'SaatWash' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).not.toHaveBeenCalled();
    });

    it('propagates transaction errors', async () => {
      settingRepo.manager.transaction.mockRejectedValueOnce(
        new Error('locked'),
      );

      await expect(
        service.update(ProjectCode.WATER, { brandName: 'x' }, 'user-1'),
      ).rejects.toThrow('locked');
    });
  });
});
