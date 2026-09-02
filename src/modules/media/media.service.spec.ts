import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';

import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { GetMediaQueryDto } from './dto/get-media-query.dto';
import { MediaAsset } from './entities/media-asset.entity';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';
import { MAX_MEDIA_FILE_SIZE_BYTES } from './media.constants';
import { MediaService } from './media.service';
import { MediaStorageService } from './media-storage.service';

type RepoMock = {
  manager: { transaction: jest.Mock; query?: jest.Mock };
  createQueryBuilder: jest.Mock;
  findOne: jest.Mock;
  find: jest.Mock;
};

function makeManager(mediaRepoMock: Record<string, jest.Mock>) {
  return {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === MediaAsset) {
        return mediaRepoMock;
      }
      return {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue(null),
      };
    }),
  };
}

describe('MediaService', () => {
  let service: MediaService;
  let mediaRepo: Record<string, any>;
  let cmsSectionRepo: RepoMock;
  let siteSettingRepo: RepoMock;
  let seoSettingRepo: RepoMock;
  let managerMediaRepo: Record<string, jest.Mock>;
  let manager: ReturnType<typeof makeManager>;
  let storage: { store: jest.Mock; delete: jest.Mock };
  let auditRecord: jest.Mock;

  const baseFile = (
    overrides: Partial<UploadedMediaFile> = {},
  ): UploadedMediaFile => ({
    originalname: 'banner.png',
    mimetype: 'image/png',
    size: 4,
    buffer: Buffer.from('data'),
    ...overrides,
  });

  const baseMedia = {
    id: 'media-1',
    project: MediaProject.WATER,
    originalFilename: 'banner.png',
    storageKey: 'water/2026/08/media-1.png',
    publicUrl: '/public/media/media-1/file',
    mediaType: MediaType.IMAGE,
    mimeType: 'image/png',
  };

  beforeEach(() => {
    managerMediaRepo = {
      save: jest.fn().mockImplementation(async (media) => ({
        ...baseMedia,
        ...media,
      })),
      findOne: jest.fn(),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    manager = makeManager(managerMediaRepo);

    mediaRepo = {
      manager: {
        transaction: jest.fn((cb) => cb(manager)),
        query: jest.fn().mockResolvedValue([]),
      },
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockImplementation((data) => ({ ...baseMedia, ...data })),
    };

    const usageRepo = (): RepoMock => ({
      manager: { transaction: jest.fn() },
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    });
    cmsSectionRepo = usageRepo();
    siteSettingRepo = usageRepo();
    seoSettingRepo = usageRepo();

    storage = {
      store: jest.fn().mockResolvedValue({ storageKey: 'water/2026/08/x.png' }),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new MediaService(
      mediaRepo as unknown as Repository<MediaAsset>,
      cmsSectionRepo as unknown as Repository<CmsSection>,
      siteSettingRepo as unknown as Repository<SiteSetting>,
      seoSettingRepo as unknown as Repository<SeoSetting>,
      storage as unknown as MediaStorageService,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('upload validation', () => {
    it.each([
      [
        'missing file',
        undefined as UploadedMediaFile | undefined,
        'Media file is required',
      ],
      [
        'empty buffer',
        baseFile({ buffer: Buffer.alloc(0) }),
        'Media file is empty',
      ],
      [
        'oversized file',
        baseFile({ buffer: Buffer.alloc(MAX_MEDIA_FILE_SIZE_BYTES + 1) }),
        'Media file must not exceed 20 MB',
      ],
      [
        'unsupported mime type',
        baseFile({ mimetype: 'image/svg+xml' }),
        'Unsupported media type',
      ],
      [
        'extension mismatch',
        baseFile({ originalname: 'banner.gif' }),
        'File extension does not match the MIME type',
      ],
      [
        'empty filename',
        baseFile({ originalname: '   ' }),
        'Original filename is required',
      ],
    ])('rejects %s', async (_label, file, expectedMessage) => {
      await expect(service.upload(file, {}, 'user-1')).rejects.toThrow(
        new RegExp(expectedMessage),
      );
      expect(storage.store).not.toHaveBeenCalled();
    });

    it('rejects filenames longer than 255 characters', async () => {
      await expect(
        service.upload(
          baseFile({ originalname: `${'a'.repeat(256)}.png` }),
          {},
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('upload metadata extraction', () => {
    it('stores the file and persists extracted metadata', async () => {
      await service.upload(
        baseFile({
          originalname: 'C:\\temp\\promo.mp4',
          mimetype: 'video/mp4',
        }),
        { project: MediaProject.WATER, altText: 'Promo', caption: 'Launch' },
        'user-1',
      );

      expect(storage.store).toHaveBeenCalledWith(
        expect.objectContaining({ mimetype: 'video/mp4' }),
        MediaProject.WATER,
        expect.any(String),
      );
      expect(mediaRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          originalFilename: 'promo.mp4',
          publicUrl: expect.stringMatching(
            /^\/public\/media\/[0-9a-f-]{36}\/file$/,
          ),
          mediaType: MediaType.VIDEO,
          mimeType: 'video/mp4',
          fileSizeBytes: '4',
          width: null,
          height: null,
          altText: 'Promo',
          caption: 'Launch',
          uploadedBy: 'user-1',
          deletedAt: null,
        }),
      );
      expect(managerMediaRepo.save).toHaveBeenCalled();
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'MEDIA_UPLOADED',
          entityType: 'MEDIA_ASSET',
          project: ProjectCode.WATER,
          actorUserId: 'user-1',
          description: 'promo.mp4 uploaded',
        }),
        manager,
      );
    });

    it('defaults project to GENERAL and maps it to a null audit project', async () => {
      await service.upload(baseFile(), { altText: 'x' }, 'user-1');

      expect(storage.store).toHaveBeenCalledWith(
        expect.anything(),
        MediaProject.GENERAL,
        expect.any(String),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ project: null }),
        manager,
      );
    });

    it('deletes the stored file when the transaction fails and rethrows', async () => {
      managerMediaRepo.save.mockRejectedValueOnce(new Error('db down'));

      await expect(service.upload(baseFile(), {}, 'user-1')).rejects.toThrow(
        'db down',
      );

      expect(storage.delete).toHaveBeenCalledWith('water/2026/08/x.png');
    });

    it('does not fail when cleanup also fails', async () => {
      managerMediaRepo.save.mockRejectedValueOnce(new Error('db down'));
      storage.delete.mockRejectedValueOnce(new Error('disk locked'));

      await expect(service.upload(baseFile(), {}, 'user-1')).rejects.toThrow(
        'db down',
      );
    });
  });

  describe('findAll', () => {
    function setupQueryBuilder(result: [MediaAsset[], number]) {
      const queryBuilder = {
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue(result),
      };
      mediaRepo.createQueryBuilder.mockReturnValue(queryBuilder);
      return queryBuilder;
    }

    it('returns paginated media with meta', async () => {
      const data = [{ ...baseMedia }] as MediaAsset[];
      const queryBuilder = setupQueryBuilder([data, 21]);

      const result = await service.findAll({ page: 2, limit: 5 });

      expect(result.data).toEqual([
        {
          ...data[0],
          usageCount: 0,
        },
      ]);
      expect(result.meta).toEqual({
        page: 2,
        limit: 5,
        total: 21,
        totalPages: 5,
      });
      expect(queryBuilder.skip).toHaveBeenCalledWith(5);
      expect(queryBuilder.take).toHaveBeenCalledWith(5);
      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'media.createdAt',
        'DESC',
      );
    });

    it('defaults to page 1 and limit 20', async () => {
      const queryBuilder = setupQueryBuilder([[], 3]);

      const result = await service.findAll({} as GetMediaQueryDto);

      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        total: 3,
        totalPages: 1,
      });
      expect(queryBuilder.skip).toHaveBeenCalledWith(0);
    });

    it('applies project, mediaType and search filters', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.findAll({
        project: MediaProject.WASH,
        mediaType: MediaType.IMAGE,
        search: 'logo',
      } as GetMediaQueryDto);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'media.project = :project',
        { project: MediaProject.WASH },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'media.mediaType = :mediaType',
        { mediaType: MediaType.IMAGE },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('ILIKE :search'),
        { search: '%logo%' },
      );
    });

    describe('getUsageCountBatch (batched usage)', () => {
      const mediaId1 = '11111111-1111-1111-1111-111111111111';
      const mediaId2 = '22222222-2222-2222-2222-222222222222';
      const mediaId3 = '33333333-3333-3333-3333-333333333333';

      beforeEach(() => {
        mediaRepo.manager.query.mockResolvedValue([]);
      });

      it('returns empty Map for empty mediaIds', async () => {
        const result = await (service as any).getUsageCountBatch([]);

        expect(result).toEqual(new Map());
        expect(mediaRepo.manager.query).not.toHaveBeenCalled();
      });

      it('queries with single UUID array parameter for one media ID', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '2' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('ANY($1::uuid[])'),
          [[mediaId1]],
        );
        expect(result.get(mediaId1)).toBe(2);
      });

      it('queries with single UUID array parameter for multiple media IDs', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '1' },
          { media_id: mediaId2, cnt: '3' },
        ]);

        const result = await (service as any).getUsageCountBatch([
          mediaId1,
          mediaId2,
          mediaId3,
        ]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('ANY($1::uuid[])'),
          [[mediaId1, mediaId2, mediaId3]],
        );
        expect(result.get(mediaId1)).toBe(1);
        expect(result.get(mediaId2)).toBe(3);
        expect(result.get(mediaId3)).toBeUndefined();
      });

      it('aggregates usage from CMS sections', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '1' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('cms_sections'),
          expect.any(Array),
        );
        expect(result.get(mediaId1)).toBe(1);
      });

      it('aggregates usage from site_settings logo', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '1' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('logo_media_id'),
          expect.any(Array),
        );
        expect(result.get(mediaId1)).toBe(1);
      });

      it('aggregates usage from site_settings favicon', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '1' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('favicon_media_id'),
          expect.any(Array),
        );
        expect(result.get(mediaId1)).toBe(1);
      });

      it('aggregates usage from seo_settings open_graph_image', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '1' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(mediaRepo.manager.query).toHaveBeenCalledWith(
          expect.stringContaining('open_graph_image_id'),
          expect.any(Array),
        );
        expect(result.get(mediaId1)).toBe(1);
      });

      it('sums multiple references to same media across sources', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([
          { media_id: mediaId1, cnt: '3' },
        ]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(result.get(mediaId1)).toBe(3);
      });

      it('returns zero for unused media through caller default', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([]);

        const result = await (service as any).getUsageCountBatch([mediaId1]);

        expect(result.get(mediaId1)).toBeUndefined();
      });

      it('does not use per-item queries (no N+1)', async () => {
        const ids = [mediaId1, mediaId2, mediaId3];
        mediaRepo.manager.query.mockResolvedValueOnce([]);

        await (service as any).getUsageCountBatch(ids);

        expect(mediaRepo.manager.query).toHaveBeenCalledTimes(1);
      });

      it('uses parameterized query (no SQL interpolation)', async () => {
        mediaRepo.manager.query.mockResolvedValueOnce([]);

        await (service as any).getUsageCountBatch([mediaId1, mediaId2]);

        const call = mediaRepo.manager.query.mock.calls[0];
        const sql = call[0];
        const params = call[1];

        expect(params).toEqual([[mediaId1, mediaId2]]);
        expect(sql).not.toContain(mediaId1);
        expect(sql).not.toContain(mediaId2);
        expect(sql).toContain('$1');
      });
    });
  });

  describe('findOne', () => {
    it('returns the media asset with its usage', async () => {
      mediaRepo.findOne.mockResolvedValue({ ...baseMedia });
      cmsSectionRepo.find.mockResolvedValue([
        {
          id: 'section-1',
          project: ProjectCode.WATER,
          pageKey: 'home',
          sectionKey: 'hero-main',
        },
      ]);
      siteSettingRepo.find.mockResolvedValue([
        {
          id: 'settings-1',
          project: ProjectCode.WATER,
          logoMediaId: 'media-1',
          faviconMediaId: null,
        },
      ]);

      const result = await service.findOne('media-1');

      expect(result.usage.cmsSections).toHaveLength(1);
      expect(result.usage.siteSettings).toEqual([
        {
          id: 'settings-1',
          project: ProjectCode.WATER,
          fields: ['logoMediaId'],
        },
      ]);
      expect(result.usage.total).toBe(2);
    });

    it('throws NotFoundException when the asset does not exist', async () => {
      mediaRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('rejects an empty update payload', async () => {
      await expect(service.update('media-1', {}, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('updates alt text and caption inside a transaction and audits changes', async () => {
      managerMediaRepo.findOne.mockResolvedValue({
        ...baseMedia,
        altText: null,
        caption: null,
      });
      mediaRepo.findOne.mockResolvedValue({
        ...baseMedia,
        altText: 'New alt',
        caption: 'New caption',
      });

      const result = await service.update(
        'media-1',
        { altText: 'New alt', caption: 'New caption' },
        'user-1',
      );

      expect(result.altText).toBe('New alt');
      expect(result.caption).toBe('New caption');
      expect(managerMediaRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ altText: 'New alt', caption: 'New caption' }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'MEDIA_UPDATED',
          metadata: { changedFields: ['altText', 'caption'] },
        }),
        manager,
      );
    });

    it('moves an asset between projects and audits the WASH scope', async () => {
      managerMediaRepo.findOne.mockResolvedValue({
        ...baseMedia,
        project: MediaProject.WATER,
      });
      mediaRepo.findOne.mockResolvedValue({
        ...baseMedia,
        project: MediaProject.WASH,
      });

      const result = await service.update(
        'media-1',
        { project: MediaProject.WASH },
        'user-1',
      );

      expect(result.project).toBe(MediaProject.WASH);
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'MEDIA_UPDATED',
          project: ProjectCode.WASH,
          metadata: { changedFields: ['project'] },
        }),
        manager,
      );
    });

    it('throws NotFoundException when the asset is missing', async () => {
      managerMediaRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update('missing', { altText: 'x' }, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft deletes and removes the physical file when unused', async () => {
      managerMediaRepo.findOne.mockResolvedValue({ ...baseMedia });
      manager
        .getRepository(MediaAsset)
        .softDelete.mockResolvedValueOnce({ affected: 1 });

      await service.remove('media-1', 'user-1');

      expect(managerMediaRepo.softDelete).toHaveBeenCalledWith({
        id: 'media-1',
      });
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'MEDIA_DELETED',
          entityType: 'MEDIA_ASSET',
          entityId: 'media-1',
          actorUserId: 'user-1',
        }),
        manager,
      );
      expect(storage.delete).toHaveBeenCalledWith('water/2026/08/media-1.png');
    });

    it('throws ConflictException with usage details when the asset is referenced', async () => {
      managerMediaRepo.findOne.mockResolvedValue({ ...baseMedia });
      manager.getRepository = jest.fn().mockImplementation(() => ({
        findOne: jest.fn().mockResolvedValue({ ...baseMedia }),
        softDelete: jest.fn(),
        find: jest
          .fn()
          .mockResolvedValue([
            { id: 'section-1', logoMediaId: 'media-1', faviconMediaId: null },
          ]),
      }));

      await expect(service.remove('media-1', 'user-1')).rejects.toThrow(
        ConflictException,
      );
      expect(managerMediaRepo.softDelete).not.toHaveBeenCalled();
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when soft delete affects no rows', async () => {
      managerMediaRepo.findOne.mockResolvedValue({ ...baseMedia });
      manager.getRepository(MediaAsset).softDelete.mockResolvedValueOnce({
        affected: 0,
      });

      await expect(service.remove('media-1', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('swallows physical file deletion failures after a successful soft delete', async () => {
      managerMediaRepo.findOne.mockResolvedValue({ ...baseMedia });
      storage.delete.mockRejectedValueOnce(new Error('disk locked'));

      await expect(
        service.remove('media-1', 'user-1'),
      ).resolves.toBeUndefined();
    });

    it('throws NotFoundException when the asset does not exist', async () => {
      managerMediaRepo.findOne.mockResolvedValue(null);

      await expect(service.remove('missing', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
