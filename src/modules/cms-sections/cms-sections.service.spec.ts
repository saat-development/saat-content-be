import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';

import { ContentStatus } from '../../common/enums/content-status.enum';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { CmsUpdateAction } from '../realtime/cms-update-action.enum';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CmsService } from './cms-sections.service';
import { CmsTranslationsService } from './cms-translations.service';
import { CmsVersionsService } from './cms-versions.service';
import { CreateCmsSectionWithTranslationsDto } from './dto/create-cms-section-with-translations.dto';
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { SaveCmsSectionDto } from './dto/save-cms-section.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { CmsSection } from './entities/cms-section.entity';
import { LanguageCode } from '../../common/enums/language-code.enum';

type SectionRepoMock = {
  manager: { transaction: jest.Mock };
  createQueryBuilder: jest.Mock;
  findOne: jest.Mock;
  find: jest.Mock;
  findBy: jest.Mock;
};

function makeUniqueConstraintError(): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO cms_sections',
    [],
    Object.assign(new Error('duplicate key'), { code: '23505' }),
  );
}

function buildManager(sectionRepo: Record<string, jest.Mock>) {
  return {
    getRepository: jest.fn().mockReturnValue(sectionRepo),
    update: jest.fn().mockResolvedValue({}),
  };
}

describe('CmsService', () => {
  let service: CmsService;
  let sectionRepo: SectionRepoMock;
  let managerSectionRepo: Record<string, jest.Mock>;
  let managerMediaRepo: Record<string, jest.Mock>;
  let manager: ReturnType<typeof buildManager>;
  let auditRecord: jest.Mock;
  let emitCmsUpdated: jest.Mock;
  let captureSnapshot: jest.Mock;
  let applyTranslationUpsert: jest.Mock;
  let lastSaved: Partial<CmsSection> | undefined;

  // Deliberately an uncurated page ("Products" has no registry entry for
  // either project) with a generic sectionType ("Hero" is in
  // GENERIC_SECTION_TYPES). Most tests below only care about create/update
  // mechanics (audit logs, emits, conflict handling) — not section-registry
  // rules — and the generic fallback accepts any sectionKey/project/
  // sectionType combination those tests exercise, so it stays valid across
  // all of them. Registry-specific behavior has its own dedicated describe
  // blocks below with real curated pageKey/sectionKey/sectionType values.
  const baseSection: Partial<CmsSection> = {
    id: 'section-1',
    project: ProjectCode.WATER,
    pageKey: 'Products',
    sectionKey: 'hero-main',
    sectionType: 'Hero',
    status: ContentStatus.DRAFT,
    displayOrder: 0,
  };

  const activeImageMedia: Partial<MediaAsset> = {
    id: 'media-1',
    project: MediaProject.WATER,
    mediaType: MediaType.IMAGE,
    deletedAt: null,
  };

  beforeEach(() => {
    lastSaved = undefined;

    managerSectionRepo = {
      create: jest
        .fn()
        .mockImplementation((data) => ({ ...baseSection, ...data })),
      save: jest.fn().mockImplementation(async (section) => {
        lastSaved = section;
        return section;
      }),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    };
    managerMediaRepo = {
      findOne: jest.fn().mockResolvedValue(activeImageMedia),
    };
    manager = buildManager(managerSectionRepo);
    manager.getRepository = jest
      .fn()
      .mockImplementation((entity: unknown) =>
        entity === MediaAsset ? managerMediaRepo : managerSectionRepo,
      );

    sectionRepo = {
      manager: { transaction: jest.fn((cb) => cb(manager)) },
      createQueryBuilder: jest.fn(),
      // The service re-fetches (with relations) after create/update commit,
      // so by default this simulates the DB returning whatever was just saved.
      findOne: jest.fn().mockImplementation(async () => lastSaved),
      find: jest.fn(),
      findBy: jest.fn(),
    };

    auditRecord = jest.fn().mockResolvedValue(undefined);
    emitCmsUpdated = jest.fn();
    captureSnapshot = jest.fn().mockResolvedValue(undefined);
    applyTranslationUpsert = jest
      .fn()
      .mockResolvedValue({ savedTranslation: {}, isCreating: true });

    service = new CmsService(
      sectionRepo as unknown as Repository<CmsSection>,
      managerMediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
      { emitCmsUpdated } as unknown as RealtimeGateway,
      { captureSnapshot } as unknown as CmsVersionsService,
      { applyTranslationUpsert } as unknown as CmsTranslationsService,
    );
  });

  describe('create', () => {
    const dto: CreateCmsSectionDto = {
      project: ProjectCode.WATER,
      pageKey: 'Products',
      sectionKey: 'hero-main',
      sectionType: 'Hero',
      displayOrder: 2,
    };

    it('creates a draft section and records an audit log', async () => {
      const result = await service.create(dto, 'user-1');

      expect(managerSectionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project: dto.project,
          pageKey: dto.pageKey,
          sectionKey: dto.sectionKey,
          sectionType: dto.sectionType,
          displayOrder: 2,
          status: ContentStatus.DRAFT,
          createdBy: 'user-1',
          updatedBy: 'user-1',
        }),
      );
      expect(result.status).toBe(ContentStatus.DRAFT);
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_CREATED',
          entityType: 'CMS_SECTION',
          actorUserId: 'user-1',
        }),
        manager,
      );
    });

    it('defaults displayOrder to 0 when not provided', async () => {
      await service.create({ ...dto, displayOrder: undefined }, 'user-1');

      expect(managerSectionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ displayOrder: 0 }),
      );
    });

    it('throws ConflictException on a unique constraint violation', async () => {
      managerSectionRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('rethrows unrelated errors', async () => {
      managerSectionRepo.save.mockRejectedValueOnce(new Error('boom'));

      await expect(service.create(dto, 'user-1')).rejects.toThrow('boom');
    });

    it('validates and sets primaryMediaId when provided', async () => {
      const result = await service.create(
        { ...dto, primaryMediaId: 'media-1' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'media-1' }),
        }),
      );
      expect(managerSectionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ primaryMediaId: 'media-1' }),
      );
      expect(result.primaryMediaId).toBe('media-1');
    });

    it('rejects a primaryMediaId that is not an active image for the project', async () => {
      managerMediaRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create({ ...dto, primaryMediaId: 'missing-media' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('captures an initial version for the retained section create route', async () => {
      await service.create(dto, 'user-1');

      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
      );
    });
  });

  describe('createWithTranslations', () => {
    const dto: CreateCmsSectionWithTranslationsDto = {
      project: ProjectCode.WATER,
      pageKey: 'Products',
      sectionKey: 'hero-main',
      sectionType: 'Hero',
      displayOrder: 2,
      translations: {
        EN: { title: 'EN Title' },
        KM: { title: 'KM Title' },
      },
    };

    it('creates the section row the same way create() does', async () => {
      const result = await service.createWithTranslations(dto, 'user-1');

      expect(managerSectionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project: dto.project,
          pageKey: dto.pageKey,
          sectionKey: dto.sectionKey,
          sectionType: dto.sectionType,
          status: ContentStatus.DRAFT,
        }),
      );
      expect(result.status).toBe(ContentStatus.DRAFT);
    });

    it('upserts every provided language via the shared translation helper', async () => {
      await service.createWithTranslations(dto, 'user-1');

      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.EN,
        dto.translations!.EN,
      );
      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.KM,
        dto.translations!.KM,
      );
      expect(applyTranslationUpsert).toHaveBeenCalledTimes(2);
    });

    it('upserts only the language provided when the other is omitted', async () => {
      await service.createWithTranslations(
        { ...dto, translations: { EN: { title: 'Only EN' } } },
        'user-1',
      );

      expect(applyTranslationUpsert).toHaveBeenCalledTimes(1);
      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.EN,
        { title: 'Only EN' },
      );
    });

    it('creates no translations at all when none are provided', async () => {
      await service.createWithTranslations(
        { ...dto, translations: undefined },
        'user-1',
      );

      expect(applyTranslationUpsert).not.toHaveBeenCalled();
    });

    it('writes exactly one SECTION_CREATED audit log entry noting which languages were included', async () => {
      await service.createWithTranslations(dto, 'user-1');

      expect(auditRecord).toHaveBeenCalledTimes(1);
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_CREATED',
          metadata: expect.objectContaining({
            translationLanguages: [LanguageCode.EN, LanguageCode.KM],
          }),
        }),
        manager,
      );
    });

    it('captures exactly one version snapshot — version 1 — unlike a bare create', async () => {
      await service.createWithTranslations(dto, 'user-1');

      expect(captureSnapshot).toHaveBeenCalledTimes(1);
      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
      );
    });

    it('throws ConflictException on a unique constraint violation, same as create()', async () => {
      managerSectionRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );

      await expect(
        service.createWithTranslations(dto, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('create — project/sectionKey validation', () => {
    it('accepts a valid project+pageKey+sectionKey+sectionType pairing (curated WATER Home section)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('home-hero');
    });

    it('rejects a sectionKey that belongs to the other project (WASH-style key under WATER)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'Hero',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a WASH create attempt using a WATER-legacy alias key (e.g. "HERO") — WASH has never used these keys and must never accept them (regression: Codex finding — alias leaking into WASH namespace)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WASH,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'Hero',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a WATER create attempt using its own pre-rename legacy alias key (e.g. "HERO") — new content must always use the canonical key, never the alias (regression: Codex finding — aliases must not be silently canonicalized and accepted on writes)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('never persists a raw alias sectionKey under any circumstance — a rejected alias create never reaches the database', async () => {
      for (const project of [ProjectCode.WASH, ProjectCode.WATER]) {
        managerSectionRepo.save.mockClear();

        const dto: CreateCmsSectionDto = {
          project,
          pageKey: 'Home',
          sectionKey: 'BENEFITS',
          sectionType: project === ProjectCode.WASH ? 'Cards' : 'FEATURES',
          displayOrder: 0,
        };

        await expect(service.create(dto, 'user-1')).rejects.toThrow(
          BadRequestException,
        );
        expect(managerSectionRepo.save).not.toHaveBeenCalled();
      }
    });

    it('cannot produce two rows that resolve to the same canonical sectionKey in the public API — the alias is rejected pre-save, and a duplicate canonical key hits the unique constraint (regression: Codex finding — confirm no write-path scenario can create this)', async () => {
      // Path 1: attempting to create under the raw alias never reaches the
      // database at all (asserted above/below in this describe block).
      const aliasDto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HOME_CTA',
        sectionType: 'CTA',
        displayOrder: 0,
      };
      await expect(service.create(aliasDto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();

      // Path 2: creating a second row under the already-canonical key hits
      // the DB's (project, sectionKey) unique constraint instead — so even
      // if a legacy "HOME_CTA" row already exists from before this fix, a
      // new "home-cta" create cannot silently succeed alongside it.
      managerSectionRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );
      const canonicalDto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-cta',
        sectionType: 'CTA',
        displayOrder: 0,
      };
      await expect(service.create(canonicalDto, 'user-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('rejects a sectionKey that does not exist at all for a curated page', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'NOT_A_REAL_SECTION',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('still accepts a generic sectionType for an uncurated page (WATER Products — no guided editors yet)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Products',
        sectionKey: 'water-products-intro',
        sectionType: 'About',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('water-products-intro');
    });

    it('accepts a valid WATER About/Contact/Solutions section now that those pages are curated', async () => {
      const aboutResult = await service.create(
        {
          project: ProjectCode.WATER,
          pageKey: 'About',
          sectionKey: 'about-who-we-are',
          sectionType: 'ABOUT',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(aboutResult.sectionKey).toBe('about-who-we-are');

      const contactResult = await service.create(
        {
          project: ProjectCode.WATER,
          pageKey: 'Contact',
          sectionKey: 'contact-info',
          sectionType: 'CONTACT',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(contactResult.sectionKey).toBe('contact-info');

      const solutionsResult = await service.create(
        {
          project: ProjectCode.WATER,
          pageKey: 'Solutions',
          sectionKey: 'solutions-vending',
          sectionType: 'CARDS',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(solutionsResult.sectionKey).toBe('solutions-vending');
    });

    it('accepts every new WATER About/Contact sectionKey from the restructure', async () => {
      const newSections: {
        pageKey: string;
        sectionKey: string;
        sectionType: string;
      }[] = [
        {
          pageKey: 'About',
          sectionKey: 'about-purpose',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'about-mission-vision',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'about-core-value',
          sectionType: 'CARDS',
        },
        {
          pageKey: 'About',
          sectionKey: 'about-solution',
          sectionType: 'CARDS',
        },
        {
          pageKey: 'About',
          sectionKey: 'about-gallery',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'about-partner',
          sectionType: 'CUSTOM',
        },
        { pageKey: 'About', sectionKey: 'about-cta', sectionType: 'CTA' },
        {
          pageKey: 'Contact',
          sectionKey: 'contact-location',
          sectionType: 'CONTACT',
        },
        { pageKey: 'Contact', sectionKey: 'contact-cta', sectionType: 'CTA' },
      ];

      for (const section of newSections) {
        const result = await service.create(
          {
            project: ProjectCode.WATER,
            pageKey: section.pageKey,
            sectionKey: section.sectionKey,
            sectionType: section.sectionType,
            displayOrder: 0,
          },
          'user-1',
        );
        expect(result.sectionKey).toBe(section.sectionKey);
      }
    });

    it('rejects the old pre-restructure WATER About/Contact sectionKeys', async () => {
      const oldSections: {
        pageKey: string;
        sectionKey: string;
        sectionType: string;
      }[] = [
        { pageKey: 'About', sectionKey: 'ABOUT_MISSION', sectionType: 'ABOUT' },
        { pageKey: 'About', sectionKey: 'ABOUT_VISION', sectionType: 'ABOUT' },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_WHY_CHOOSE',
          sectionType: 'CARDS',
        },
        {
          pageKey: 'Contact',
          sectionKey: 'CONTACT_OFFICE',
          sectionType: 'CONTACT',
        },
        {
          pageKey: 'Contact',
          sectionKey: 'CONTACT_HELP',
          sectionType: 'CONTACT',
        },
      ];

      for (const section of oldSections) {
        await expect(
          service.create(
            {
              project: ProjectCode.WATER,
              pageKey: section.pageKey,
              sectionKey: section.sectionKey,
              sectionType: section.sectionType,
              displayOrder: 0,
            },
            'user-1',
          ),
        ).rejects.toThrow(BadRequestException);
      }
    });
  });

  describe('create/update — canonical write blocked while a legacy alias row still exists (Codex finding on PR #46: cms-section-registry.ts:36 accepted canonical keys without checking for a coexisting legacy row)', () => {
    it('create: rejects a canonical WATER Home key when a legacy-key row for the same page already exists', async () => {
      // "HERO" is the legacy alias of "home-hero" on "Home" — simulate it
      // still being present (migration not yet run in this environment).
      managerSectionRepo.findOne.mockResolvedValueOnce({
        ...baseSection,
        id: 'legacy-row',
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      });

      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        ConflictException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('create: does not conflict with an unrelated row on a different (uncurated) page that happens to share the legacy key string', async () => {
      // A "Products" section keyed "HERO" is not the "Home" page's legacy
      // alias row — the generic fallback permits arbitrary keys there, and
      // this row must never block a "Home" canonical create.
      managerSectionRepo.findOne.mockResolvedValueOnce({
        ...baseSection,
        id: 'unrelated-row',
        project: ProjectCode.WATER,
        pageKey: 'Products',
        sectionKey: 'HERO',
        sectionType: 'Hero',
      });

      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('home-hero');
    });

    it('update: rejects moving a different row onto a canonical key while another row still holds its legacy alias on the same page', async () => {
      // The row being updated is a distinct row (id "section-1") from the
      // legacy alias holder (id "legacy-row") — renaming section-1 to
      // "home-hero" must not create a second "home" hero alongside the
      // still-unmigrated "HERO" row.
      managerSectionRepo.findOne
        .mockResolvedValueOnce({
          ...baseSection,
          id: 'section-1',
          project: ProjectCode.WATER,
          pageKey: 'Home',
          sectionKey: 'home-benefits',
          sectionType: 'FEATURES',
        })
        .mockResolvedValueOnce({
          ...baseSection,
          id: 'legacy-row',
          project: ProjectCode.WATER,
          pageKey: 'Home',
          sectionKey: 'HERO',
          sectionType: 'HERO',
        });

      await expect(
        service.update(
          'section-1',
          { sectionKey: 'home-hero', sectionType: 'HERO' },
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('update: allows a row to rename itself from its own legacy key to the canonical key (excludes itself from the conflict check)', async () => {
      // The only row holding "HERO" is the very row being updated — this is
      // the legitimate self-migration path and must be allowed even before
      // the data migration runs.
      const selfRow = {
        ...baseSection,
        id: 'section-1',
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      };
      managerSectionRepo.findOne
        .mockResolvedValueOnce(selfRow)
        .mockResolvedValueOnce(selfRow);

      const result = await service.update(
        'section-1',
        { sectionKey: 'home-hero' },
        'user-1',
      );

      expect(result.sectionKey).toBe('home-hero');
      expect(managerSectionRepo.save).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    function setupQueryBuilder(result: [CmsSection[], number]) {
      const queryBuilder = {
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue(result),
      };
      sectionRepo.createQueryBuilder.mockReturnValue(queryBuilder);
      return queryBuilder;
    }

    it('returns paginated sections with meta', async () => {
      const data = [{ ...baseSection }] as CmsSection[];
      setupQueryBuilder([data, 21]);

      const result = await service.findAll({ page: 3, limit: 10 });

      expect(result).toEqual({
        data,
        meta: { page: 3, limit: 10, total: 21, totalPages: 3 },
      });
    });

    it('applies project, status and pageKey filters', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.findAll({
        project: ProjectCode.WATER,
        status: ContentStatus.PUBLISHED,
        pageKey: 'home',
      } as GetCmsSectionsQueryDto);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'section.project = :project',
        {
          project: ProjectCode.WATER,
        },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'section.status = :status',
        {
          status: ContentStatus.PUBLISHED,
        },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'LOWER(section.pageKey) = LOWER(:pageKey)',
        {
          pageKey: 'home',
        },
      );
    });

    it('matches a stored pageKey regardless of casing (case-insensitive DB comparison, not an exact-match filter)', async () => {
      // The query builder is mocked here, so this can't exercise Postgres's
      // actual LOWER() comparison — that's covered by the SQL-predicate
      // assertion above. What this proves is that the service itself does
      // no additional exact-match filtering in JS on top of the DB query:
      // a row the (case-insensitive) DB match returned — even one whose
      // stored pageKey casing differs from the request's — passes straight
      // through untouched.
      const legacyCasedRow = {
        ...baseSection,
        pageKey: 'home',
      } as CmsSection;
      setupQueryBuilder([[legacyCasedRow], 1]);

      const result = await service.findAll({
        pageKey: 'Home',
      } as GetCmsSectionsQueryDto);

      expect(result.data).toEqual([legacyCasedRow]);
    });

    it('defaults to page 1 and limit 20', async () => {
      const queryBuilder = setupQueryBuilder([[], 5]);

      const result = await service.findAll({} as GetCmsSectionsQueryDto);

      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        total: 5,
        totalPages: 1,
      });
      expect(queryBuilder.skip).toHaveBeenCalledWith(0);
      expect(queryBuilder.take).toHaveBeenCalledWith(20);
    });
  });

  describe('findOne', () => {
    it('returns the section with translations when found', async () => {
      const section = { ...baseSection, translations: [] } as CmsSection;
      sectionRepo.findOne.mockResolvedValue(section);

      const result = await service.findOne('section-1');

      expect(sectionRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'section-1' },
        relations: { translations: true, primaryMedia: true },
      });
      expect(result).toEqual(section);
    });

    it('throws NotFoundException when the section does not exist', async () => {
      sectionRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates only provided fields and audits changed fields', async () => {
      const existing = { ...baseSection } as CmsSection;
      managerSectionRepo.findOne.mockResolvedValue(existing);

      const dto: UpdateCmsSectionDto = { sectionType: 'CTA', displayOrder: 4 };
      const result = await service.update('section-1', dto, 'user-1');

      expect(result.sectionType).toBe('CTA');
      expect(result.displayOrder).toBe(4);
      expect(result.updatedBy).toBe('user-1');
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_UPDATED',
          metadata: { changedFields: ['sectionType', 'displayOrder'] },
        }),
        manager,
      );
    });

    it('throws NotFoundException when the section is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(service.update('missing', {}, 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException on unique constraint violations', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });
      managerSectionRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );

      await expect(
        service.update('section-1', { sectionKey: 'taken' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('validates and sets primaryMediaId when provided', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });

      const result = await service.update(
        'section-1',
        { primaryMediaId: 'media-1' },
        'user-1',
      );

      expect(managerMediaRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'media-1' }),
        }),
      );
      expect(result.primaryMediaId).toBe('media-1');
    });

    it('clears primaryMediaId when explicitly set to null', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        primaryMediaId: 'media-1',
      });

      const result = await service.update(
        'section-1',
        { primaryMediaId: null },
        'user-1',
      );

      expect(managerMediaRepo.findOne).not.toHaveBeenCalled();
      expect(result.primaryMediaId).toBeNull();
    });

    it('rejects a primaryMediaId that is not an active image for the project', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });
      managerMediaRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(
          'section-1',
          { primaryMediaId: 'missing-media' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('emits cms:updated with action "updated" when the section is already published', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.PUBLISHED,
      });

      await service.update('section-1', { sectionType: 'CTA' }, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: baseSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
    });

    it('does not emit cms:updated when the section is a draft', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });

      await service.update('section-1', { sectionType: 'CTA' }, 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('emits once when a published section is updated without a project change', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WASH,
        status: ContentStatus.PUBLISHED,
      });

      await service.update('section-1', { sectionType: 'CTA' }, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledTimes(1);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
    });

    it('emits to both WASH and WATER when a published section moves WASH -> WATER', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WASH,
        status: ContentStatus.PUBLISHED,
      });

      await service.update(
        'section-1',
        { project: ProjectCode.WATER },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledTimes(2);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
    });

    it('emits to both WATER and WASH when a published section moves WATER -> WASH', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        status: ContentStatus.PUBLISHED,
      });

      await service.update(
        'section-1',
        { project: ProjectCode.WASH },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledTimes(2);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WASH,
        sectionId: 'section-1',
        action: CmsUpdateAction.UPDATED,
      });
    });

    it('does not emit when a draft section moves projects', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WASH,
        status: ContentStatus.DRAFT,
      });

      await service.update(
        'section-1',
        { project: ProjectCode.WATER },
        'user-1',
      );

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('does not emit when the update transaction fails', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WASH,
        status: ContentStatus.PUBLISHED,
      });
      managerSectionRepo.save.mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.update('section-1', { project: ProjectCode.WATER }, 'user-1'),
      ).rejects.toThrow('db down');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('captures a version for the retained section update route', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });

      await service.update('section-1', { displayOrder: 4 }, 'user-1');

      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
      );
    });
  });

  describe('save', () => {
    beforeEach(() => {
      managerSectionRepo.findOne.mockResolvedValue({ ...baseSection });
    });

    it('applies section field updates the same way update() does', async () => {
      const dto: SaveCmsSectionDto = {
        section: { sectionType: 'CTA', displayOrder: 4 },
      };

      const result = await service.save('section-1', dto, 'user-1');

      expect(result.sectionType).toBe('CTA');
      expect(result.displayOrder).toBe(4);
      expect(result.updatedBy).toBe('user-1');
    });

    it('upserts every provided translation language via the shared helper', async () => {
      const dto: SaveCmsSectionDto = {
        section: {},
        translations: {
          EN: { title: 'EN Title' },
          KM: { title: 'KM Title' },
        },
      };

      await service.save('section-1', dto, 'user-1');

      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.EN,
        { title: 'EN Title' },
      );
      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.KM,
        { title: 'KM Title' },
      );
      expect(applyTranslationUpsert).toHaveBeenCalledTimes(2);
    });

    it('leaves the omitted language completely untouched — only EN is upserted when KM is absent', async () => {
      const dto: SaveCmsSectionDto = {
        section: {},
        translations: { EN: { title: 'Only EN' } },
      };

      await service.save('section-1', dto, 'user-1');

      expect(applyTranslationUpsert).toHaveBeenCalledTimes(1);
      expect(applyTranslationUpsert).toHaveBeenCalledWith(
        manager,
        'section-1',
        LanguageCode.EN,
        { title: 'Only EN' },
      );
    });

    it('touches no translations when none are provided', async () => {
      await service.save(
        'section-1',
        { section: { displayOrder: 1 } },
        'user-1',
      );

      expect(applyTranslationUpsert).not.toHaveBeenCalled();
    });

    it('writes exactly one SECTION_SAVED audit log entry covering both parts of the change', async () => {
      const dto: SaveCmsSectionDto = {
        section: { displayOrder: 4 },
        translations: { EN: { title: 'EN Title' } },
      };

      await service.save('section-1', dto, 'user-1');

      expect(auditRecord).toHaveBeenCalledTimes(1);
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SECTION_SAVED',
          metadata: {
            changedFields: ['displayOrder'],
            translationLanguages: [LanguageCode.EN],
          },
        }),
        manager,
      );
    });

    it('captures exactly one version snapshot for the whole combined save', async () => {
      const dto: SaveCmsSectionDto = {
        section: { displayOrder: 4 },
        translations: { EN: { title: 'EN Title' }, KM: { title: 'KM Title' } },
      };

      await service.save('section-1', dto, 'user-1');

      expect(captureSnapshot).toHaveBeenCalledTimes(1);
      expect(captureSnapshot).toHaveBeenCalledWith(
        'section-1',
        'user-1',
        manager,
      );
    });

    it('throws NotFoundException when the section is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.save('missing', { section: {} }, 'user-1'),
      ).rejects.toThrow(NotFoundException);
      expect(captureSnapshot).not.toHaveBeenCalled();
    });

    it('throws ConflictException on a unique constraint violation', async () => {
      managerSectionRepo.save.mockRejectedValueOnce(
        makeUniqueConstraintError(),
      );

      await expect(
        service.save(
          'section-1',
          { section: { sectionKey: 'taken' } },
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('broadcasts UPDATED when the resulting status is PUBLISHED', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.PUBLISHED,
      });

      await service.save(
        'section-1',
        { section: { displayOrder: 1 } },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ action: CmsUpdateAction.UPDATED }),
      );
    });
  });

  describe('update — project/sectionKey validation', () => {
    it('accepts a valid resulting pairing after merging the PATCH onto the existing row', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
      });

      const result = await service.update(
        'section-1',
        { displayOrder: 5 },
        'user-1',
      );

      expect(result.sectionKey).toBe('home-hero');
    });

    it('rejects when an update produces a mismatched project+sectionKey pairing', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
      });

      // home-benefits is a real WATER Home key, but only with sectionType
      // "FEATURES" — pairing it with the existing row's unchanged "HERO"
      // sectionType is the mismatch.
      await expect(
        service.update('section-1', { sectionKey: 'home-benefits' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects an identity-changing update that tries to move a row onto a WATER-legacy alias key (e.g. "HERO") — updates must always target the canonical key, never the alias (regression: Codex finding — aliases must be rejected on identity-changing updates too)', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-benefits',
        sectionType: 'FEATURES',
      });

      await expect(
        service.update(
          'section-1',
          { sectionKey: 'HERO', sectionType: 'HERO' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects moving a curated section to a project where its sectionKey/sectionType pairing does not exist', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
      });

      // WASH also has a "home-hero" key, but only with sectionType "Hero"
      // (lowercase) — moving this WATER row's unchanged uppercase "HERO"
      // sectionType to WASH is still a mismatch.
      await expect(
        service.update('section-1', { project: ProjectCode.WASH }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects an invalid/non-existent sectionKey on a curated page', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
      });

      await expect(
        service.update(
          'section-1',
          { sectionKey: 'NOT_A_REAL_SECTION' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('create/update — pageKey casing is normalized, not bypassed', () => {
    // Regression coverage for the bug the registry validation was added to
    // catch in the first place: a lowercase (or otherwise differently-cased)
    // pageKey must resolve to the same curated entries as "Home", not miss
    // the lookup and fall through to the always-accepting generic fallback.
    it('create: rejects a WASH-style sectionKey/sectionType under WATER even with a lowercase pageKey', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'home',
        sectionKey: 'home-hero',
        sectionType: 'Hero',
        displayOrder: 0,
      };

      await expect(service.create(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('create: accepts a real curated WATER Home section with a lowercase pageKey', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('home-hero');
    });

    it('update: rejects an update that produces a mismatched pairing even with a lowercase pageKey', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'home',
        sectionKey: 'home-hero',
        sectionType: 'HERO',
      });

      // home-benefits is a real WATER Home key, but only with sectionType
      // "FEATURES" — pairing it with the existing row's unchanged "HERO"
      // sectionType is the mismatch.
      await expect(
        service.update('section-1', { sectionKey: 'home-benefits' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('update — legacy rows predating the registry (or a later registry restructure)', () => {
    // A row whose stored sectionType/sectionKey doesn't match any current
    // registry entry for its page (e.g. it was created before the registry
    // existed, or before a later restructure renamed/merged its section).
    // A dev-DB audit done alongside this change found no such rows today,
    // but the service must not let a future case like this get permanently
    // stuck on ordinary, non-identity edits.
    const legacyRow = {
      ...baseSection,
      project: ProjectCode.WATER,
      pageKey: 'Home',
      sectionKey: 'hero-main',
      sectionType: 'hero-legacy',
    };

    it('succeeds on a non-identity PATCH (displayOrder) despite the row not matching any current registry entry', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...legacyRow });

      const result = await service.update(
        'section-1',
        { displayOrder: 7 },
        'user-1',
      );

      expect(result.displayOrder).toBe(7);
      expect(result.sectionType).toBe('hero-legacy');
    });

    it('succeeds on a non-identity PATCH (primaryMediaId) despite the row not matching any current registry entry', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...legacyRow });

      const result = await service.update(
        'section-1',
        { primaryMediaId: 'media-1' },
        'user-1',
      );

      expect(result.primaryMediaId).toBe('media-1');
    });

    it('still re-validates identity, and rejects, once the PATCH actually touches an identity field', async () => {
      managerSectionRepo.findOne.mockResolvedValue({ ...legacyRow });

      await expect(
        service.update(
          'section-1',
          { displayOrder: 7, sectionType: 'CUSTOM' },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it.each([
      [ContentStatus.PUBLISHED, 'SECTION_PUBLISHED', null],
      [ContentStatus.HIDDEN, 'SECTION_HIDDEN', null],
      [ContentStatus.ARCHIVED, 'SECTION_ARCHIVED', expect.any(Date)],
      [ContentStatus.DRAFT, 'SECTION_UPDATED', null],
    ])(
      'maps %s to the correct audit action and archivedAt',
      async (status, expectedAction, expectedArchivedAt) => {
        const existing = { ...baseSection } as CmsSection;
        managerSectionRepo.findOne.mockResolvedValue(existing);

        const dto: UpdateCmsSectionStatusDto = { status };
        const result = await service.updateStatus('section-1', dto, 'user-1');

        expect(result.status).toBe(status);
        expect(auditRecord).toHaveBeenCalledWith(
          expect.objectContaining({ action: expectedAction }),
          manager,
        );

        if (expectedArchivedAt === null) {
          expect(result.archivedAt).toBeNull();
        } else {
          expect(result.archivedAt).toBeInstanceOf(Date);
        }
      },
    );

    it('throws NotFoundException when the section is missing', async () => {
      managerSectionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updateStatus(
          'missing',
          { status: ContentStatus.PUBLISHED },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('emits "published" when a draft section is published', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.DRAFT,
      });

      await service.updateStatus(
        'section-1',
        { status: ContentStatus.PUBLISHED },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: baseSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.PUBLISHED,
      });
    });

    it('does not emit when the publish transaction fails', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.DRAFT,
      });
      managerSectionRepo.save.mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.updateStatus(
          'section-1',
          { status: ContentStatus.PUBLISHED },
          'user-1',
        ),
      ).rejects.toThrow('db down');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('emits "hidden" when a published section is hidden', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.PUBLISHED,
      });

      await service.updateStatus(
        'section-1',
        { status: ContentStatus.HIDDEN },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: baseSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.HIDDEN,
      });
    });

    it('emits "archived" when a published section is archived', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.PUBLISHED,
      });

      await service.updateStatus(
        'section-1',
        { status: ContentStatus.ARCHIVED },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: baseSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.ARCHIVED,
      });
    });

    it('emits "published" when a hidden section is republished', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.HIDDEN,
      });

      await service.updateStatus(
        'section-1',
        { status: ContentStatus.PUBLISHED },
        'user-1',
      );

      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: baseSection.project,
        sectionId: 'section-1',
        action: CmsUpdateAction.PUBLISHED,
      });
    });

    it('does not emit when a draft section is hidden', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.DRAFT,
      });

      await service.updateStatus(
        'section-1',
        { status: ContentStatus.HIDDEN },
        'user-1',
      );

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('does not fail the update when the socket emission throws', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        status: ContentStatus.DRAFT,
      });
      emitCmsUpdated.mockImplementationOnce(() => {
        throw new Error('socket down');
      });

      const result = await service.updateStatus(
        'section-1',
        { status: ContentStatus.PUBLISHED },
        'user-1',
      );

      expect(result.status).toBe(ContentStatus.PUBLISHED);
      expect(emitCmsUpdated).toHaveBeenCalled();
    });
  });

  describe('reorder', () => {
    const items = [
      { id: 'a', displayOrder: 0 },
      { id: 'b', displayOrder: 1 },
    ];
    const dto: ReorderCmsSectionsDto = {
      project: ProjectCode.WATER,
      pageKey: 'Products',
      items,
    };

    it('rejects duplicated ids', async () => {
      await expect(
        service.reorder(
          { ...dto, items: [...items, { id: 'a', displayOrder: 2 }] },
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects when some sections are missing', async () => {
      sectionRepo.findBy.mockResolvedValue([{ id: 'a' }]);

      await expect(service.reorder(dto, 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects sections that belong to another project or page', async () => {
      sectionRepo.findBy.mockResolvedValue([
        { id: 'a', project: ProjectCode.WASH, pageKey: 'home' },
        { id: 'b', project: ProjectCode.WATER, pageKey: 'home' },
      ]);

      await expect(service.reorder(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('accepts sections whose stored pageKey differs in casing from the request (e.g. a legacy-cased row)', async () => {
      // dto.pageKey is 'Products' (see the shared `dto` above); these rows
      // are stored with a lowercase 'products' — an exact-match ownership
      // check would wrongly reject this as "belongs to another page".
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          pageKey: 'products',
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          pageKey: 'PRODUCTS',
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([]);

      await expect(service.reorder(dto, 'user-1')).resolves.toBeDefined();
      expect(manager.update).toHaveBeenCalledTimes(items.length);
    });

    it('still rejects a genuinely different page even when casing matches', async () => {
      sectionRepo.findBy.mockResolvedValue([
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          pageKey: 'Home',
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          pageKey: 'Home',
        },
      ]);

      await expect(service.reorder(dto, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    /** Stubs the transaction's per-item locked lookup (manager.getRepository(CmsSection).findOne)
     * to resolve from the same section snapshot used for the pre-transaction validation fetch. */
    function mockLockedLookup(sections: Partial<CmsSection>[]) {
      managerSectionRepo.findOne.mockImplementation(
        async ({ where: { id } }: { where: { id: string } }) =>
          sections.find((section) => section.id === id) ?? null,
      );
    }

    it('updates display orders and returns ordered sections', async () => {
      const sections = [
        { ...baseSection, id: 'a' },
        { ...baseSection, id: 'b' },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([
        { ...baseSection, id: 'a', displayOrder: 0 },
        { ...baseSection, id: 'b', displayOrder: 1 },
      ]);

      const result = await service.reorder(dto, 'user-1');

      expect(manager.update).toHaveBeenCalledTimes(items.length);
      expect(manager.update).toHaveBeenCalledWith(
        CmsSection,
        { id: 'b' },
        { displayOrder: 1, updatedBy: 'user-1' },
      );
      expect(captureSnapshot).toHaveBeenCalledTimes(items.length);
      expect(captureSnapshot).toHaveBeenNthCalledWith(
        1,
        'a',
        'user-1',
        manager,
      );
      expect(captureSnapshot).toHaveBeenNthCalledWith(
        2,
        'b',
        'user-1',
        manager,
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SECTION_REORDERED' }),
        manager,
      );
      expect(result).toHaveLength(2);
    });

    it('emits cms:updated for WASH when a reordered WASH section is published', async () => {
      const washDto: ReorderCmsSectionsDto = {
        project: ProjectCode.WASH,
        pageKey: 'Products',
        items,
      };
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WASH,
          status: ContentStatus.PUBLISHED,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WASH,
          status: ContentStatus.DRAFT,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([]);

      await service.reorder(washDto, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledTimes(1);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WASH,
        action: CmsUpdateAction.REORDERED,
      });
    });

    it('emits cms:updated for WATER when a reordered WATER section is published', async () => {
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          status: ContentStatus.PUBLISHED,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          status: ContentStatus.PUBLISHED,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([]);

      await service.reorder(dto, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledTimes(1);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        action: CmsUpdateAction.REORDERED,
      });
    });

    it('does not emit when all reordered sections are draft/hidden/archived', async () => {
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          status: ContentStatus.DRAFT,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          status: ContentStatus.HIDDEN,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([]);

      await service.reorder(dto, 'user-1');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });

    it('emits only once when the project has a mix of published and draft sections', async () => {
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          status: ContentStatus.PUBLISHED,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          status: ContentStatus.DRAFT,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      sectionRepo.find.mockResolvedValue([]);

      await service.reorder(dto, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledTimes(1);
    });

    it('reflects a concurrent publish that commits before the reorder transaction locks the row', async () => {
      // Pre-transaction snapshot sees both sections as drafts...
      const preTransactionSnapshot = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          status: ContentStatus.DRAFT,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          status: ContentStatus.DRAFT,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(preTransactionSnapshot);
      // ...but by the time the transaction locks each row, section 'a' has
      // since been published by a concurrent request. The locked read must
      // observe this, not the stale pre-transaction snapshot.
      mockLockedLookup([
        { ...preTransactionSnapshot[0], status: ContentStatus.PUBLISHED },
        preTransactionSnapshot[1],
      ]);
      sectionRepo.find.mockResolvedValue([]);

      await service.reorder(dto, 'user-1');

      expect(emitCmsUpdated).toHaveBeenCalledTimes(1);
      expect(emitCmsUpdated).toHaveBeenCalledWith({
        project: ProjectCode.WATER,
        action: CmsUpdateAction.REORDERED,
      });
    });

    it('does not emit when the reorder transaction fails', async () => {
      const sections = [
        {
          ...baseSection,
          id: 'a',
          project: ProjectCode.WATER,
          status: ContentStatus.PUBLISHED,
        },
        {
          ...baseSection,
          id: 'b',
          project: ProjectCode.WATER,
          status: ContentStatus.PUBLISHED,
        },
      ];
      sectionRepo.findBy.mockResolvedValue(sections);
      mockLockedLookup(sections);
      manager.update.mockRejectedValueOnce(new Error('db down'));

      await expect(service.reorder(dto, 'user-1')).rejects.toThrow('db down');

      expect(emitCmsUpdated).not.toHaveBeenCalled();
    });
  });
});
