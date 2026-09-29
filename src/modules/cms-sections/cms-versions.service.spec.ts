import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { ContentStatus } from '../../common/enums/content-status.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { CmsUpdateAction } from '../realtime/cms-update-action.enum';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CmsVersionsService } from './cms-versions.service';
import { CmsSection } from './entities/cms-section.entity';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';
import { CmsSectionVersion } from './entities/cms-section-version.entity';
import { CmsSectionSnapshot } from './interfaces/cms-section-snapshot.interface';

type RepoMocks = Record<string, jest.Mock>;

function makeQueryBuilder(
  rawOneResult: { maxVersionNumber: string | null } | undefined,
) {
  const queryBuilder = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue(rawOneResult),
  };
  return queryBuilder;
}

describe('CmsVersionsService', () => {
  let service: CmsVersionsService;
  let versionRepo: {
    manager: { transaction: jest.Mock };
    findAndCount: jest.Mock;
    findOne: jest.Mock;
  };
  let sectionRepo: { exists: jest.Mock };
  let mediaRepo: { findOne: jest.Mock };
  let managerSectionRepo: RepoMocks;
  let managerTranslationRepo: RepoMocks;
  let managerVersionRepo: RepoMocks;
  let managerMediaRepo: RepoMocks;
  let auditRecord: jest.Mock;
  let emitCmsUpdated: jest.Mock;

  const baseSection: Partial<CmsSection> = {
    id: 'section-1',
    project: ProjectCode.WATER,
    pageKey: 'Home',
    sectionKey: 'home-hero',
    sectionType: 'HERO',
    status: ContentStatus.DRAFT,
    displayOrder: 0,
    primaryMediaId: null,
  };

  const enTranslation: Partial<CmsSectionTranslation> = {
    sectionId: 'section-1',
    language: LanguageCode.EN,
    title: 'Current EN Title',
    subtitle: null,
    description: null,
    contentJson: { images: ['/current.png'] },
    buttonText: null,
    buttonUrl: null,
  };

  let rawOneResult: { maxVersionNumber: string | null } | undefined;

  function buildManager() {
    return {
      getRepository: jest.fn().mockImplementation((entity: unknown) => {
        if (entity === CmsSection) return managerSectionRepo;
        if (entity === CmsSectionTranslation) return managerTranslationRepo;
        if (entity === CmsSectionVersion) return managerVersionRepo;
        if (entity === MediaAsset) return managerMediaRepo;
        throw new Error('Unexpected entity in test manager mock');
      }),
    };
  }

  beforeEach(() => {
    rawOneResult = undefined;

    managerSectionRepo = {
      findOne: jest.fn().mockResolvedValue({ ...baseSection }),
      save: jest.fn().mockImplementation(async (section) => ({
        ...baseSection,
        ...section,
      })),
    };

    managerTranslationRepo = {
      find: jest.fn().mockResolvedValue([{ ...enTranslation }]),
      create: jest.fn().mockImplementation((data) => ({ ...data })),
      save: jest.fn().mockImplementation(async (t) => t),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    managerVersionRepo = {
      createQueryBuilder: jest
        .fn()
        .mockImplementation(() => makeQueryBuilder(rawOneResult)),
      create: jest.fn().mockImplementation((data) => ({ ...data })),
      save: jest.fn().mockImplementation(async (version) => ({
        id: 'version-new',
        ...version,
      })),
      findOne: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    managerMediaRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'media-1',
        mediaType: MediaType.IMAGE,
        project: MediaProject.WATER,
        deletedAt: null,
      }),
    };

    versionRepo = {
      manager: { transaction: jest.fn((cb) => cb(buildManager())) },
      findAndCount: jest.fn(),
      findOne: jest.fn(),
    };

    sectionRepo = { exists: jest.fn().mockResolvedValue(true) };
    mediaRepo = { findOne: jest.fn() };
    auditRecord = jest.fn().mockResolvedValue(undefined);
    emitCmsUpdated = jest.fn();

    service = new CmsVersionsService(
      versionRepo as unknown as Repository<CmsSectionVersion>,
      sectionRepo as unknown as Repository<CmsSection>,
      mediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
      { emitCmsUpdated } as unknown as RealtimeGateway,
    );
  });

  describe('captureSnapshot', () => {
    it('creates version 1 when no prior version exists for the section', async () => {
      rawOneResult = { maxVersionNumber: null };
      const manager = buildManager();

      const version = await service.captureSnapshot(
        'section-1',
        'user-1',
        manager as any,
      );

      expect(version.versionNumber).toBe(1);
    });

    it('increments versionNumber to MAX+1 when prior versions exist', async () => {
      rawOneResult = { maxVersionNumber: '4' };
      const manager = buildManager();

      const version = await service.captureSnapshot(
        'section-1',
        'user-1',
        manager as any,
      );

      expect(version.versionNumber).toBe(5);
    });

    it('embeds section fields (excluding identity fields) and every translation in the snapshot', async () => {
      rawOneResult = { maxVersionNumber: null };
      managerTranslationRepo.find.mockResolvedValue([
        { ...enTranslation },
        {
          sectionId: 'section-1',
          language: LanguageCode.KM,
          title: 'Current KM Title',
          subtitle: null,
          description: null,
          contentJson: {},
          buttonText: null,
          buttonUrl: null,
        },
      ]);
      const manager = buildManager();

      const version = await service.captureSnapshot(
        'section-1',
        'user-1',
        manager as any,
      );
      const snapshot = version.snapshot;

      expect(snapshot.section).toEqual({
        sectionKey: baseSection.sectionKey,
        sectionType: baseSection.sectionType,
        displayOrder: baseSection.displayOrder,
        status: baseSection.status,
        primaryMediaId: baseSection.primaryMediaId,
      });
      expect(snapshot).not.toHaveProperty('section.project');
      expect(snapshot).not.toHaveProperty('section.pageKey');
      expect(snapshot.section.sectionKey).toBe(baseSection.sectionKey);
      expect(snapshot.translations).toHaveLength(2);
      expect(snapshot.translations[0].language).toBe(LanguageCode.EN);
      expect(snapshot.translations[1].language).toBe(LanguageCode.KM);
    });

    it('throws NotFoundException when the section no longer exists', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);
      const manager = buildManager();

      await expect(
        service.captureSnapshot('missing-section', 'user-1', manager as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('computes and stores a SHA-256 contentHash for the snapshot', async () => {
      rawOneResult = { maxVersionNumber: null };
      const manager = buildManager();

      const version = await service.captureSnapshot(
        'section-1',
        'user-1',
        manager as any,
      );

      expect(version.contentHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('computes an identical contentHash for equivalent content regardless of translation order or object-key order', async () => {
      rawOneResult = { maxVersionNumber: null };

      managerTranslationRepo.find.mockResolvedValue([
        { ...enTranslation, contentJson: { a: 1, b: 2 } },
        {
          sectionId: 'section-1',
          language: LanguageCode.KM,
          title: 'Current KM Title',
          subtitle: null,
          description: null,
          contentJson: {},
          buttonText: null,
          buttonUrl: null,
        },
      ]);
      const versionA = await service.captureSnapshot(
        'section-1',
        'user-1',
        buildManager() as any,
      );

      // Same content, but translations array reversed and contentJson keys reordered.
      managerTranslationRepo.find.mockResolvedValue([
        {
          sectionId: 'section-1',
          language: LanguageCode.KM,
          title: 'Current KM Title',
          subtitle: null,
          description: null,
          contentJson: {},
          buttonText: null,
          buttonUrl: null,
        },
        { ...enTranslation, contentJson: { b: 2, a: 1 } },
      ]);
      const versionB = await service.captureSnapshot(
        'section-1',
        'user-1',
        buildManager() as any,
      );

      expect(versionA.contentHash).toBe(versionB.contentHash);
    });

    it('reuses an existing matching snapshot instead of inserting a duplicate', async () => {
      const existingVersion = {
        id: 'version-existing',
        sectionId: 'section-1',
        versionNumber: 1,
        contentHash: 'matching-hash',
      } as CmsSectionVersion;
      managerVersionRepo.findOne.mockResolvedValue(existingVersion);
      const manager = buildManager();

      const version = await service.captureSnapshot(
        'section-1',
        'user-1',
        manager as any,
      );

      expect(version).toBe(existingVersion);
      expect(managerVersionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('paginates and orders by versionNumber DESC', async () => {
      const versions = [
        { id: 'v2', versionNumber: 2 },
        { id: 'v1', versionNumber: 1 },
      ];
      versionRepo.findAndCount.mockResolvedValue([versions, 2]);

      const result = await service.findAll('section-1', { page: 1, limit: 20 });

      expect(versionRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sectionId: 'section-1' },
          order: { versionNumber: 'DESC' },
        }),
      );
      expect(result).toEqual({
        data: versions.map((version) => ({
          ...version,
          creator: null,
          createdAt: undefined,
        })),
        meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });
    });

    it('throws NotFoundException for a section that does not exist', async () => {
      sectionRepo.exists.mockResolvedValue(false);

      await expect(
        service.findAll('missing-section', { page: 1, limit: 20 }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOne', () => {
    const versionWithMedia = {
      id: 'v1',
      sectionId: 'section-1',
      versionNumber: 1,
      snapshot: {
        section: {
          sectionType: 'HERO',
          displayOrder: 0,
          status: ContentStatus.PUBLISHED,
          primaryMediaId: 'media-1',
        },
        translations: [],
      },
    };

    it('returns the version with its full snapshot', async () => {
      versionRepo.findOne.mockResolvedValue(versionWithMedia);
      mediaRepo.findOne.mockResolvedValue({ id: 'media-1', deletedAt: null });

      const result = await service.findOne('section-1', 'v1');

      expect(result.id).toBe('v1');
      expect(result.versionNumber).toBe(1);
    });

    it('throws NotFoundException when the versionId does not belong to the given sectionId', async () => {
      versionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findOne('section-1', 'v-from-another-section'),
      ).rejects.toThrow(NotFoundException);
    });

    it('resolves primaryMediaId into a full primaryMedia object, alongside the existing primaryMediaId', async () => {
      versionRepo.findOne.mockResolvedValue(versionWithMedia);
      const media = {
        id: 'media-1',
        publicUrl: '/public/media/media-1/file',
        altText: 'A hero image',
        deletedAt: null,
      };
      mediaRepo.findOne.mockResolvedValue(media);

      const result = await service.findOne('section-1', 'v1');

      expect(mediaRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'media-1' },
        withDeleted: true,
      });
      expect(result.snapshot.section.primaryMediaId).toBe('media-1');
      expect(result.snapshot.section.primaryMedia).toEqual(media);
    });

    it('returns only safe creator fields and omits persistence-only version fields', async () => {
      versionRepo.findOne.mockResolvedValue({
        ...versionWithMedia,
        contentHash: 'private-content-hash',
        creator: {
          id: 'user-1',
          fullName: 'Jane Admin',
          email: 'jane@example.com',
          passwordHash: 'private-password-hash',
        },
      });
      mediaRepo.findOne.mockResolvedValue(null);

      const result = await service.findOne('section-1', 'v1');

      expect(result.creator).toEqual({
        id: 'user-1',
        fullName: 'Jane Admin',
        email: 'jane@example.com',
      });
      expect(result).not.toHaveProperty('contentHash');
      expect(result).not.toHaveProperty('creator.passwordHash');
    });

    it('resolves a soft-deleted primaryMedia (withDeleted) instead of hiding it, for historical accuracy', async () => {
      versionRepo.findOne.mockResolvedValue(versionWithMedia);
      const softDeletedMedia = {
        id: 'media-1',
        publicUrl: '/public/media/media-1/file',
        deletedAt: new Date(),
      };
      mediaRepo.findOne.mockResolvedValue(softDeletedMedia);

      const result = await service.findOne('section-1', 'v1');

      expect(result.snapshot.section.primaryMedia).toEqual(softDeletedMedia);
    });

    it('returns primaryMedia: null when the media row is genuinely gone, without throwing', async () => {
      versionRepo.findOne.mockResolvedValue(versionWithMedia);
      mediaRepo.findOne.mockResolvedValue(null);

      const result = await service.findOne('section-1', 'v1');

      expect(result.snapshot.section.primaryMedia).toBeNull();
    });

    it('skips the media lookup entirely when the snapshot has no primaryMediaId', async () => {
      versionRepo.findOne.mockResolvedValue({
        ...versionWithMedia,
        snapshot: {
          ...versionWithMedia.snapshot,
          section: {
            ...versionWithMedia.snapshot.section,
            primaryMediaId: null,
          },
        },
      });

      const result = await service.findOne('section-1', 'v1');

      expect(mediaRepo.findOne).not.toHaveBeenCalled();
      expect(result.snapshot.section.primaryMedia).toBeNull();
    });
  });

  describe('rollback', () => {
    const targetSnapshot: CmsSectionSnapshot = {
      section: {
        sectionType: 'HERO',
        displayOrder: 3,
        status: ContentStatus.PUBLISHED,
        primaryMediaId: 'media-old',
      },
      translations: [
        {
          language: LanguageCode.EN,
          title: 'Old EN Title',
          subtitle: null,
          description: null,
          contentJson: { images: ['/old.png'] },
          buttonText: null,
          buttonUrl: null,
        },
      ],
    };

    let targetVersionRecord: {
      id: string;
      sectionId: string;
      versionNumber: number;
      snapshot: CmsSectionSnapshot;
      contentHash?: string | null;
    } | null;
    let dedupMatchRecord: { id: string; versionNumber: number } | null;

    beforeEach(() => {
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: targetSnapshot,
        contentHash: null,
      };
      dedupMatchRecord = null;

      // managerVersionRepo.findOne now serves two different lookups inside
      // rollback(): the target-version-by-id lookup, and the dedup lookup
      // by contentHash — dispatch on which `where` shape was queried so
      // each test only needs to set targetVersionRecord/dedupMatchRecord.
      managerVersionRepo.findOne.mockImplementation((options: any) =>
        Promise.resolve(
          options?.where?.contentHash !== undefined
            ? dedupMatchRecord
            : targetVersionRecord,
        ),
      );
      rawOneResult = { maxVersionNumber: '5' };
    });

    it('returns no-change and skips every write when the target matches current content', async () => {
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          section: {
            sectionKey: baseSection.sectionKey,
            sectionType: baseSection.sectionType!,
            displayOrder: baseSection.displayOrder!,
            status: baseSection.status!,
            primaryMediaId: baseSection.primaryMediaId!,
          },
          translations: [
            {
              language: LanguageCode.EN,
              title: enTranslation.title!,
              subtitle: enTranslation.subtitle!,
              description: enTranslation.description!,
              contentJson: enTranslation.contentJson!,
              buttonText: enTranslation.buttonText!,
              buttonUrl: enTranslation.buttonUrl!,
            },
          ],
        },
      };

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result).toEqual({
        rolledBack: false,
        reason: 'no-change',
        warnings: [],
      });
      expect(managerVersionRepo.save).not.toHaveBeenCalled();
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
      expect(managerTranslationRepo.save).not.toHaveBeenCalled();
      expect(managerTranslationRepo.remove).not.toHaveBeenCalled();
      expect(auditRecord).not.toHaveBeenCalled();
      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('locks the current section row with pessimistic_write', async () => {
      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(managerSectionRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'section-1' },
          lock: { mode: 'pessimistic_write' },
        }),
      );
    });

    it('restores the historical section key together with its compatible type', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        sectionKey: 'home-benefits',
        sectionType: 'FEATURES',
      });
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          ...targetSnapshot,
          section: {
            ...targetSnapshot.section,
            sectionKey: 'home-hero',
            sectionType: 'HERO',
          },
        },
      };

      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(managerSectionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          sectionKey: 'home-hero',
          sectionType: 'HERO',
        }),
      );
    });

    it('rejects a historical section key/type pair that is invalid for the section project and page', async () => {
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          ...targetSnapshot,
          section: {
            ...targetSnapshot.section,
            sectionKey: 'home-benefits',
            sectionType: 'HERO',
          },
        },
      };

      await expect(
        service.rollback('section-1', 'version-target', {}, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
      expect(managerVersionRepo.save).not.toHaveBeenCalled();
    });

    it('404s when the versionId does not belong to the given sectionId', async () => {
      targetVersionRecord = null;

      await expect(
        service.rollback('section-1', 'version-from-elsewhere', {}, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates a new version capturing the pre-rollback state before applying the target ("undo the undo"), when no existing version already matches the current content', async () => {
      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      // rawOneResult simulates 5 prior versions already existing, so the
      // pre-rollback snapshot becomes version 6.
      expect(result.preRollbackVersionNumber).toBe(6);
      expect(result.preRollbackVersionReused).toBe(false);
      expect(managerVersionRepo.save).toHaveBeenCalled();
    });

    it("reuses an existing version's number instead of creating a duplicate, when the current (pre-rollback) content already matches some OTHER version in history", async () => {
      dedupMatchRecord = { id: 'version-1', versionNumber: 1 };

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result).toEqual({
        rolledBack: true,
        preRollbackVersionNumber: 1,
        preRollbackVersionReused: true,
        warnings: [],
      });
      expect(managerVersionRepo.save).not.toHaveBeenCalled();
      expect(managerVersionRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sectionId: 'section-1', contentHash: expect.any(String) },
        }),
      );
    });

    it('trusts a present contentHash for the no-op check even when the snapshot object itself would compare unequal', async () => {
      const currentVersion = await service.captureSnapshot(
        'section-1',
        'user-1',
        buildManager() as any,
      );

      // Deliberately mismatched `snapshot` field — the point of this test is
      // that a present contentHash match is trusted over the JSON payload.
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: targetSnapshot,
        contentHash: currentVersion.contentHash,
      };

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result).toEqual({
        rolledBack: false,
        reason: 'no-change',
        warnings: [],
      });
    });

    it("applies the target snapshot's section fields, not identity fields", async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.ARCHIVED,
        archivedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      await service.rollback('section-1', 'version-target', {}, 'user-1');

      const savedSection = managerSectionRepo.save.mock.calls[0][0];
      expect(savedSection.sectionType).toBe('HERO');
      expect(savedSection.displayOrder).toBe(3);
      expect(savedSection.status).toBe(ContentStatus.PUBLISHED);
      expect(savedSection.archivedAt).toBeNull();
      expect(savedSection.primaryMediaId).toBe('media-old');
      // identity fields are untouched — baseSection's originals survive
      expect(savedSection.project).toBe(ProjectCode.WATER);
      expect(savedSection.pageKey).toBe('Home');
      expect(savedSection.sectionKey).toBe('home-hero');
    });

    it('upserts a translation language present in the snapshot', async () => {
      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(managerTranslationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          language: LanguageCode.EN,
          title: 'Old EN Title',
        }),
      );
    });

    it('hard-deletes a translation whose language exists now but not in the target snapshot', async () => {
      managerTranslationRepo.find.mockResolvedValue([
        { ...enTranslation },
        {
          sectionId: 'section-1',
          language: LanguageCode.KM,
          title: 'Added after this version',
          subtitle: null,
          description: null,
          contentJson: {},
          buttonText: null,
          buttonUrl: null,
        },
      ]);

      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(managerTranslationRepo.remove).toHaveBeenCalledWith([
        expect.objectContaining({ language: LanguageCode.KM }),
      ]);
    });

    it('does not delete anything when every current language is present in the snapshot', async () => {
      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(managerTranslationRepo.remove).not.toHaveBeenCalled();
    });

    it('writes a SECTION_ROLLED_BACK audit log entry with the reason and version numbers', async () => {
      await service.rollback(
        'section-1',
        'version-target',
        { reason: 'Fixing a typo' },
        'user-1',
      );

      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_ROLLED_BACK',
          entityId: 'section-1',
          metadata: expect.objectContaining({
            rolledBackToVersion: 2,
            preRollbackVersionNumber: 6,
            preRollbackVersionReused: false,
            reason: 'Fixing a typo',
          }),
        }),
        expect.anything(),
      );
    });

    it('defaults metadata.reason to null when no reason is given', async () => {
      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ reason: null }),
        }),
        expect.anything(),
      );
    });

    it('broadcasts ROLLED_BACK when the restored status is PUBLISHED', async () => {
      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        sectionId: 'section-1',
        action: CmsUpdateAction.ROLLED_BACK,
      });
    });

    it('does not broadcast when the restored status is not PUBLISHED', async () => {
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          ...targetSnapshot,
          section: { ...targetSnapshot.section, status: ContentStatus.DRAFT },
        },
      };

      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('broadcasts when rollback removes a currently published section from public content', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.PUBLISHED,
      });
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          ...targetSnapshot,
          section: { ...targetSnapshot.section, status: ContentStatus.DRAFT },
        },
      };

      await service.rollback('section-1', 'version-target', {}, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        sectionId: 'section-1',
        action: CmsUpdateAction.ROLLED_BACK,
      });
    });

    it('returns rolledBack: true with no warnings when primaryMediaId resolves to an active media asset', async () => {
      managerMediaRepo.findOne.mockResolvedValue({
        id: 'media-old',
        mediaType: MediaType.IMAGE,
        project: MediaProject.WATER,
        deletedAt: null,
      });

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result).toEqual({
        rolledBack: true,
        preRollbackVersionNumber: 6,
        preRollbackVersionReused: false,
        warnings: [],
      });
    });

    it('rejects an active historical image from another project before mutating the section', async () => {
      managerMediaRepo.findOne.mockResolvedValue({
        id: 'media-old',
        mediaType: MediaType.IMAGE,
        project: MediaProject.WASH,
        deletedAt: null,
      });

      await expect(
        service.rollback('section-1', 'version-target', {}, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
      expect(managerTranslationRepo.save).not.toHaveBeenCalled();
    });

    it('does not block the rollback when primaryMediaId is soft-deleted — returns a warning instead', async () => {
      managerMediaRepo.findOne.mockResolvedValue({
        id: 'media-old',
        mediaType: MediaType.IMAGE,
        project: MediaProject.WATER,
        deletedAt: new Date(),
      });

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result.rolledBack).toBe(true);
      expect(result.warnings).toContain(
        'primaryMediaId no longer resolves to an active media asset',
      );
      expect(managerSectionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ primaryMediaId: null }),
      );
    });

    it('does not block the rollback when primaryMediaId no longer exists at all — returns a warning instead', async () => {
      managerMediaRepo.findOne.mockResolvedValue(null);

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(result.rolledBack).toBe(true);
      expect(result.warnings).toContain(
        'primaryMediaId no longer resolves to an active media asset',
      );
      expect(managerSectionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ primaryMediaId: null }),
      );
    });

    it('skips the media check entirely when the target snapshot has no primaryMediaId', async () => {
      targetVersionRecord = {
        id: 'version-target',
        sectionId: 'section-1',
        versionNumber: 2,
        snapshot: {
          ...targetSnapshot,
          section: { ...targetSnapshot.section, primaryMediaId: null },
        },
      };

      const result = await service.rollback(
        'section-1',
        'version-target',
        {},
        'user-1',
      );

      expect(managerMediaRepo.findOne).not.toHaveBeenCalled();
      expect(result.warnings).toEqual([]);
    });

    it('404s when the current section itself no longer exists', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.rollback('section-1', 'version-target', {}, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    beforeEach(() => {
      managerVersionRepo.findOne.mockResolvedValue({
        id: 'version-1',
        sectionId: 'section-1',
        versionNumber: 3,
        snapshot: {},
      });
    });

    it('deletes the version', async () => {
      await service.remove('section-1', 'version-1', 'user-1');

      expect(managerVersionRepo.remove).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'version-1', versionNumber: 3 }),
      );
    });

    it('writes a SECTION_VERSION_DELETED audit log entry with deletedVersionNumber', async () => {
      await service.remove('section-1', 'version-1', 'user-1');

      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'user-1',
          action: 'SECTION_VERSION_DELETED',
          entityType: 'CMS_SECTION',
          entityId: 'section-1',
          metadata: { deletedVersionNumber: 3 },
        }),
        expect.anything(),
      );
    });

    it('does not emit a realtime broadcast (deleting history never changes live content)', async () => {
      await service.remove('section-1', 'version-1', 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('404s when the versionId does not belong to the given sectionId', async () => {
      managerVersionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.remove('section-1', 'version-from-elsewhere', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(managerVersionRepo.remove).not.toHaveBeenCalled();
    });

    it('404s when the versionId does not exist at all', async () => {
      managerVersionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.remove('section-1', 'nonexistent-version', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('404s when the section itself does not exist', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.remove('missing-section', 'version-1', 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(managerVersionRepo.remove).not.toHaveBeenCalled();
    });
  });
});
