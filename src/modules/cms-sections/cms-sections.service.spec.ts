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
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { CmsSection } from './entities/cms-section.entity';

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

    service = new CmsService(
      sectionRepo as unknown as Repository<CmsSection>,
      managerMediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
      { emitCmsUpdated } as unknown as RealtimeGateway,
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
  });

  describe('create — project/sectionKey validation', () => {
    it('accepts a valid project+pageKey+sectionKey+sectionType pairing (curated WATER Home section)', async () => {
      const dto: CreateCmsSectionDto = {
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('HERO');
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
          sectionKey: 'ABOUT_WHO_WE_ARE',
          sectionType: 'ABOUT',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(aboutResult.sectionKey).toBe('ABOUT_WHO_WE_ARE');

      const contactResult = await service.create(
        {
          project: ProjectCode.WATER,
          pageKey: 'Contact',
          sectionKey: 'CONTACT_INFO',
          sectionType: 'CONTACT',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(contactResult.sectionKey).toBe('CONTACT_INFO');

      const solutionsResult = await service.create(
        {
          project: ProjectCode.WATER,
          pageKey: 'Solutions',
          sectionKey: 'SOLUTIONS_VENDING',
          sectionType: 'CARDS',
          displayOrder: 0,
        },
        'user-1',
      );
      expect(solutionsResult.sectionKey).toBe('SOLUTIONS_VENDING');
    });

    it('accepts every new WATER About/Contact sectionKey from the restructure', async () => {
      const newSections: {
        pageKey: string;
        sectionKey: string;
        sectionType: string;
      }[] = [
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_PURPOSE',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_MISSION_VISION',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_CORE_VALUE',
          sectionType: 'CARDS',
        },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_SOLUTION',
          sectionType: 'CARDS',
        },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_GALLERY',
          sectionType: 'CUSTOM',
        },
        {
          pageKey: 'About',
          sectionKey: 'ABOUT_PARTNER',
          sectionType: 'CUSTOM',
        },
        { pageKey: 'About', sectionKey: 'ABOUT_CTA', sectionType: 'CTA' },
        {
          pageKey: 'Contact',
          sectionKey: 'CONTACT_LOCATION',
          sectionType: 'CONTACT',
        },
        { pageKey: 'Contact', sectionKey: 'CONTACT_CTA', sectionType: 'CTA' },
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
  });

  describe('update — project/sectionKey validation', () => {
    it('accepts a valid resulting pairing after merging the PATCH onto the existing row', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      });

      const result = await service.update(
        'section-1',
        { displayOrder: 5 },
        'user-1',
      );

      expect(result.sectionKey).toBe('HERO');
    });

    it('rejects when an update produces a mismatched project+sectionKey pairing', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      });

      await expect(
        service.update('section-1', { sectionKey: 'home-hero' }, 'user-1'),
      ).rejects.toThrow(BadRequestException);
      expect(managerSectionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects moving a curated section to a project where its sectionKey does not exist', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'Home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      });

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
        sectionKey: 'HERO',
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
        sectionKey: 'HERO',
        sectionType: 'HERO',
        displayOrder: 0,
      };

      const result = await service.create(dto, 'user-1');

      expect(result.sectionKey).toBe('HERO');
    });

    it('update: rejects an update that produces a mismatched pairing even with a lowercase pageKey', async () => {
      managerSectionRepo.findOne.mockResolvedValue({
        ...baseSection,
        project: ProjectCode.WATER,
        pageKey: 'home',
        sectionKey: 'HERO',
        sectionType: 'HERO',
      });

      await expect(
        service.update('section-1', { sectionKey: 'home-hero' }, 'user-1'),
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
