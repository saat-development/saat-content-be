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
  let lastSaved: Partial<CmsSection> | undefined;

  const baseSection: Partial<CmsSection> = {
    id: 'section-1',
    project: ProjectCode.WATER,
    pageKey: 'home',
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

    service = new CmsService(
      sectionRepo as unknown as Repository<CmsSection>,
      managerMediaRepo as unknown as Repository<MediaAsset>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('create', () => {
    const dto: CreateCmsSectionDto = {
      project: ProjectCode.WATER,
      pageKey: 'home',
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
        'section.pageKey = :pageKey',
        {
          pageKey: 'home',
        },
      );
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
  });

  describe('reorder', () => {
    const items = [
      { id: 'a', displayOrder: 0 },
      { id: 'b', displayOrder: 1 },
    ];
    const dto: ReorderCmsSectionsDto = {
      project: ProjectCode.WATER,
      pageKey: 'home',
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

    it('updates display orders and returns ordered sections', async () => {
      sectionRepo.findBy.mockResolvedValue([
        { ...baseSection, id: 'a' },
        { ...baseSection, id: 'b' },
      ]);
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
  });
});
