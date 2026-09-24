import { BadRequestException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';

import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { SeoSetting } from './entities/seo-setting.entity';
import { SeoSettingsService } from './seo-settings.service';

describe('SeoSettingsService', () => {
  let service: SeoSettingsService;
  let managerSeoRepo: Record<string, jest.Mock>;
  let managerMediaRepo: Record<string, jest.Mock>;
  let seoRepo: Record<string, any>;
  let mediaRepo: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const baseSeo = {
    id: 'seo-1',
    project: ProjectCode.WATER,
    pagePath: 'home',
    language: LanguageCode.EN,
    slug: null,
    metaTitle: null,
    metaDescription: null,
    openGraphTitle: null,
    openGraphDescription: null,
    openGraphImageId: null,
    canonicalUrl: null,
    robotsIndex: true,
    robotsFollow: true,
    includeInSitemap: true,
    updatedBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const activeImage = {
    id: 'media-1',
    mediaType: MediaType.IMAGE,
    project: MediaProject.WATER,
    deletedAt: null,
    publicUrl: '/public/media/media-1/file',
  };

  beforeEach(() => {
    managerSeoRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (setting) => setting),
      create: jest.fn().mockImplementation((data) => ({ ...baseSeo, ...data })),
    };
    managerMediaRepo = {
      findOne: jest.fn().mockResolvedValue(activeImage),
    };

    seoRepo = {
      findOne: jest.fn(),
      manager: {
        transaction: jest.fn((cb) =>
          cb({
            getRepository: jest.fn((entity: unknown) =>
              entity === MediaAsset ? managerMediaRepo : managerSeoRepo,
            ),
          }),
        ),
      },
    };

    mediaRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    };

    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new SeoSettingsService(
      seoRepo as unknown as Repository<SeoSetting>,
      mediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('findOne', () => {
    it('returns the setting mapped to a response, with the OG image resolved to a URL', async () => {
      seoRepo.findOne.mockResolvedValue({
        ...baseSeo,
        openGraphImageId: 'media-1',
        openGraphImage: activeImage,
      });

      const result = await service.findOne(
        ProjectCode.WATER,
        'home',
        LanguageCode.EN,
      );

      expect(seoRepo.findOne).toHaveBeenCalledWith({
        where: {
          project: ProjectCode.WATER,
          pagePath: 'home',
          language: LanguageCode.EN,
        },
        relations: { openGraphImage: true },
      });
      expect(result.id).toBe('seo-1');
      expect(result.openGraphImageUrl).toBe('/public/media/media-1/file');
    });

    it('returns an empty (never-saved) response instead of throwing when no row exists yet', async () => {
      seoRepo.findOne.mockResolvedValue(null);

      const result = await service.findOne(
        ProjectCode.WATER,
        'about',
        LanguageCode.KM,
      );

      expect(result).toEqual({
        id: null,
        project: ProjectCode.WATER,
        pagePath: 'about',
        language: LanguageCode.KM,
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
      });
    });
  });

  describe('upsert', () => {
    it('retries after a concurrent first-write unique constraint race', async () => {
      const existing = {
        ...baseSeo,
        id: 'winner-1',
        metaTitle: 'Winner title',
      };
      const uniqueError = new QueryFailedError(
        'INSERT INTO seo_settings',
        [],
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );

      managerSeoRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existing);
      managerSeoRepo.save.mockRejectedValueOnce(uniqueError);
      seoRepo.findOne.mockResolvedValue({
        ...existing,
        metaTitle: 'Retried title',
      });

      const result = await service.upsert(
        ProjectCode.WATER,
        'home',
        LanguageCode.EN,
        { metaTitle: 'Retried title' },
        'user-1',
      );

      expect(seoRepo.manager.transaction).toHaveBeenCalledTimes(2);
      expect(managerSeoRepo.save).toHaveBeenCalledTimes(2);
      expect(result.metaTitle).toBe('Retried title');
    });

    it('rejects an empty payload', async () => {
      await expect(
        service.upsert(
          ProjectCode.WATER,
          'home',
          LanguageCode.EN,
          {},
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates a new row when none exists for this project/pagePath/language', async () => {
      managerSeoRepo.findOne.mockResolvedValue(null);
      managerSeoRepo.save.mockImplementation(async (setting) => ({
        ...setting,
        id: 'new-1',
      }));
      seoRepo.findOne.mockResolvedValue({
        ...baseSeo,
        id: 'new-1',
        metaTitle: 'New Title',
      });

      const result = await service.upsert(
        ProjectCode.WATER,
        'home',
        LanguageCode.EN,
        { metaTitle: 'New Title' },
        'user-1',
      );

      expect(managerSeoRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          pagePath: 'home',
          language: LanguageCode.EN,
          metaTitle: 'New Title',
          robotsIndex: true,
          robotsFollow: true,
          includeInSitemap: true,
          updatedBy: 'user-1',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SEO_SETTINGS_CREATED' }),
        expect.objectContaining({ getRepository: expect.any(Function) }),
      );
      expect(result.id).toBe('new-1');
      expect(result.metaTitle).toBe('New Title');
    });

    it('updates only the provided fields when a row already exists', async () => {
      const existing = {
        ...baseSeo,
        metaTitle: 'Old Title',
        metaDescription: 'Old description',
        robotsIndex: false,
      };
      managerSeoRepo.findOne.mockResolvedValue(existing);
      managerSeoRepo.save.mockImplementation(async (s) => s);
      seoRepo.findOne.mockResolvedValue({
        ...existing,
        metaTitle: 'New Title',
        updatedBy: 'user-2',
      });

      const result = await service.upsert(
        ProjectCode.WATER,
        'home',
        LanguageCode.EN,
        { metaTitle: 'New Title' },
        'user-2',
      );

      expect(managerSeoRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          metaTitle: 'New Title',
          metaDescription: 'Old description',
          robotsIndex: false,
          updatedBy: 'user-2',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SEO_SETTINGS_UPDATED',
          metadata: expect.objectContaining({ changedFields: ['metaTitle'] }),
        }),
        expect.anything(),
      );
      expect(result.metaTitle).toBe('New Title');
    });

    it('validates openGraphImageId against an active image for the project (or GENERAL)', async () => {
      managerSeoRepo.findOne.mockResolvedValue(null);
      seoRepo.findOne.mockResolvedValue({
        ...baseSeo,
        openGraphImageId: 'media-1',
      });

      await service.upsert(
        ProjectCode.WATER,
        'home',
        LanguageCode.EN,
        { openGraphImageId: 'media-1' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'media-1',
            mediaType: MediaType.IMAGE,
          }),
          lock: { mode: 'pessimistic_write' },
        }),
      );
    });

    it('rejects a missing or non-image openGraphImageId', async () => {
      managerMediaRepo.findOne.mockResolvedValue(null);

      await expect(
        service.upsert(
          ProjectCode.WATER,
          'home',
          LanguageCode.EN,
          { openGraphImageId: 'missing' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(managerSeoRepo.save).not.toHaveBeenCalled();
    });

    it('skips media validation when openGraphImageId is not provided', async () => {
      managerSeoRepo.findOne.mockResolvedValue(null);
      seoRepo.findOne.mockResolvedValue({ ...baseSeo, metaTitle: 'x' });

      await service.upsert(
        ProjectCode.WASH,
        'home',
        LanguageCode.EN,
        { metaTitle: 'x' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).not.toHaveBeenCalled();
    });

    it('propagates transaction errors', async () => {
      seoRepo.manager.transaction.mockRejectedValueOnce(new Error('locked'));

      await expect(
        service.upsert(
          ProjectCode.WATER,
          'home',
          LanguageCode.EN,
          { metaTitle: 'x' },
          'user-1',
        ),
      ).rejects.toThrow('locked');
    });
  });
});
