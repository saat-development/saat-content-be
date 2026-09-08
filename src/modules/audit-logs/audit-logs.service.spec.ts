import { BadRequestException } from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';

import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLog } from './entities/audit-log.entity';
import { AuditLogsService } from './audit-logs.service';

describe('AuditLogsService', () => {
  let service: AuditLogsService;
  let repoCreate: jest.Mock;
  let repoSave: jest.Mock;
  let repo: Record<string, jest.Mock>;

  const baseLog = {
    id: 'log-1',
    actorUserId: 'user-1',
    actor: { id: 'user-1', fullName: 'Jane Doe', email: 'jane@example.com' },
    project: ProjectCode.WATER,
    action: 'SECTION_UPDATED',
    entityType: 'CMS_SECTION',
    entityId: 'section-1',
    description: 'section updated',
    metadata: { changedFields: ['title'] },
    ipAddress: '127.0.0.1',
    userAgent: 'jest',
    createdAt: new Date('2026-08-01T00:00:00Z'),
  };

  beforeEach(() => {
    repoCreate = jest
      .fn()
      .mockImplementation((data) => ({ ...baseLog, ...data }));
    repoSave = jest.fn().mockImplementation(async (log) => log);

    repo = {
      createQueryBuilder: jest.fn(),
      create: repoCreate,
      save: repoSave,
    };

    service = new AuditLogsService(repo as unknown as Repository<AuditLog>);
  });

  describe('record', () => {
    it('creates and saves an audit log using its own repository', async () => {
      const result = await service.record({
        actorUserId: 'user-1',
        project: ProjectCode.WATER,
        action: 'SECTION_CREATED',
        entityType: 'CMS_SECTION',
        entityId: 'section-1',
        description: 'created',
      });

      expect(repoCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'user-1',
          project: ProjectCode.WATER,
          action: 'SECTION_CREATED',
          entityType: 'CMS_SECTION',
          entityId: 'section-1',
          metadata: null,
          ipAddress: null,
          userAgent: null,
        }),
      );
      expect(result).toEqual(expect.objectContaining({ id: 'log-1' }));
    });

    it('uses the transactional manager repository when provided', async () => {
      const managerRepo = {
        create: jest
          .fn()
          .mockImplementation((data) => ({ ...baseLog, ...data })),
        save: jest.fn().mockImplementation(async (log) => log),
      };
      const manager = {
        getRepository: jest.fn().mockReturnValue(managerRepo),
      } as unknown as EntityManager;

      await service.record(
        { action: 'MEDIA_UPLOADED', entityType: 'MEDIA_ASSET' },
        manager,
      );

      expect(managerRepo.create).toHaveBeenCalled();
      expect(repoCreate).not.toHaveBeenCalled();
    });

    it('defaults optional fields to null', async () => {
      await service.record({ action: 'ACTION', entityType: 'ENTITY' });

      expect(repoCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          project: null,
          entityId: null,
          description: null,
          ipAddress: null,
          userAgent: null,
        }),
      );
    });

    it.each([
      ['password', { password: 'hunter2' }, { password: '[REDACTED]' }],
      ['apiKey', { apiKey: 'sk-live' }, { apiKey: '[REDACTED]' }],
      [
        'AuthorizationHeader',
        { AuthorizationHeader: 'Bearer x' },
        { AuthorizationHeader: '[REDACTED]' },
      ],
      ['sessionToken', { sessionToken: 't' }, { sessionToken: '[REDACTED]' }],
      ['cookie', { cookie: 'a=b' }, { cookie: '[REDACTED]' }],
    ])(
      'redacts sensitive key %s at the top level',
      async (_key, metadata, expected) => {
        await service.record({ action: 'A', entityType: 'E', metadata });

        expect(repoCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            metadata: expected,
          }),
        );
      },
    );

    it('keeps apiKeyChanged while redacting apiKey in the same payload', async () => {
      await service.record({
        action: 'SAATMENU_SETTINGS_UPDATED',
        entityType: 'SAATMENU_SETTING',
        metadata: { apiKeyChanged: true, changedFields: ['apiKey'] },
      });

      expect(repoCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: { apiKeyChanged: true, changedFields: ['apiKey'] },
        }),
      );
    });

    it('redacts nested keys inside arrays of objects', async () => {
      await service.record({
        action: 'A',
        entityType: 'E',
        metadata: {
          items: [{ clientSecret: 's', label: 'ok' }],
        },
      });

      expect(repoCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: { items: [{ clientSecret: '[REDACTED]', label: 'ok' }] },
        }),
      );
    });
  });

  describe('findAll', () => {
    function setupQueryBuilder(result: [unknown[], number]) {
      const queryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue(result),
      };
      repo.createQueryBuilder.mockReturnValue(queryBuilder);
      return queryBuilder;
    }

    it('returns paginated logs mapped to response dtos with meta', async () => {
      const queryBuilder = setupQueryBuilder([[{ ...baseLog }], 41]);

      const result = await service.findAll({ page: 3, limit: 10 });

      expect(queryBuilder.leftJoinAndSelect).toHaveBeenCalledWith(
        'audit.actor',
        'actor',
      );
      expect(result.data[0]).toEqual({
        id: 'log-1',
        actorUserId: 'user-1',
        actor: {
          id: 'user-1',
          fullName: 'Jane Doe',
          email: 'jane@example.com',
        },
        project: ProjectCode.WATER,
        action: 'SECTION_UPDATED',
        entityType: 'CMS_SECTION',
        entityId: 'section-1',
        description: 'section updated',
        metadata: { changedFields: ['title'] },
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
        createdAt: baseLog.createdAt,
      });
      expect(result.meta).toEqual({
        page: 3,
        limit: 10,
        total: 41,
        totalPages: 5,
      });
    });

    it('applies actor, project, action and entityType filters', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.findAll({
        actorUserId: 'user-9',
        project: ProjectCode.WASH,
        action: 'MEDIA_DELETED',
        entityType: 'MEDIA_ASSET',
      });

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.actorUserId = :actorUserId',
        { actorUserId: 'user-9' },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.project = :project',
        {
          project: ProjectCode.WASH,
        },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.action = :action',
        {
          action: 'MEDIA_DELETED',
        },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.entityType = :entityType',
        { entityType: 'MEDIA_ASSET' },
      );
    });

    it('applies date range filters as Date objects', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.findAll({
        fromDate: '2026-08-01T00:00:00Z',
        toDate: '2026-08-31T23:59:59Z',
      });

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.createdAt >= :fromDate',
        { fromDate: new Date('2026-08-01T00:00:00Z') },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.createdAt <= :toDate',
        { toDate: new Date('2026-08-31T23:59:59Z') },
      );
    });

    it('throws BadRequestException when fromDate is after toDate', async () => {
      await expect(
        service.findAll({
          fromDate: '2026-09-01T00:00:00Z',
          toDate: '2026-08-01T00:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('defaults to page 1 and limit 20', async () => {
      const queryBuilder = setupQueryBuilder([[], 7]);

      const result = await service.findAll({});

      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        total: 7,
        totalPages: 1,
      });
      expect(queryBuilder.skip).toHaveBeenCalledWith(0);
      expect(queryBuilder.take).toHaveBeenCalledWith(20);
    });

    it('maps a missing actor to null', async () => {
      setupQueryBuilder([[{ ...baseLog, actor: null }], 1]);

      const result = await service.findAll({});

      expect(result.data[0].actor).toBeNull();
    });

    it('filters for logs with no project when project is GLOBAL', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.findAll({ project: 'GLOBAL' });

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.project IS NULL',
      );
      expect(queryBuilder.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('audit.project = '),
        expect.anything(),
      );
    });
  });

  describe('exportCsv', () => {
    function setupExportQueryBuilder(logs: unknown[]) {
      const queryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(logs),
      };
      repo.createQueryBuilder.mockReturnValue(queryBuilder);
      return queryBuilder;
    }

    it('caps the export at the max row count', async () => {
      const queryBuilder = setupExportQueryBuilder([]);

      await service.exportCsv({});

      expect(queryBuilder.take).toHaveBeenCalledWith(5000);
    });

    it('reuses the same filters as findAll, including GLOBAL', async () => {
      const queryBuilder = setupExportQueryBuilder([]);

      await service.exportCsv({
        project: 'GLOBAL',
        action: 'LOGIN',
        entityType: 'USER',
      });

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.project IS NULL',
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.action = :action',
        { action: 'LOGIN' },
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'audit.entityType = :entityType',
        { entityType: 'USER' },
      );
    });

    it('produces a CSV with a header row and one row per log', async () => {
      setupExportQueryBuilder([{ ...baseLog }]);

      const result = await service.exportCsv({});

      expect(result.contentType).toBe('text/csv');
      expect(result.filename).toMatch(
        /^activity-logs-export-\d{4}-\d{2}-\d{2}\.csv$/,
      );

      const lines = result.data.split('\n');
      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe(
        '"Time","Admin Name","Admin Email","Project","Action","Entity Type","Entity ID","Details","IP Address","User Agent"',
      );
      expect(lines[1]).toContain('"Jane Doe"');
      expect(lines[1]).toContain('"jane@example.com"');
      expect(lines[1]).toContain('"WATER"');
      expect(lines[1]).toContain('"SECTION_UPDATED"');
    });

    it('labels a null actor as System and a null project as Global', async () => {
      setupExportQueryBuilder([{ ...baseLog, actor: null, project: null }]);

      const result = await service.exportCsv({});
      const [, row] = result.data.split('\n');

      expect(row).toContain('"System"');
      expect(row).toContain('"Global"');
    });

    it('neutralizes a formula-injection payload in a text field', async () => {
      setupExportQueryBuilder([{ ...baseLog, description: '=cmd|calc!A1' }]);

      const result = await service.exportCsv({});
      const [, row] = result.data.split('\n');

      expect(row).toContain('"\'=cmd|calc!A1"');
    });

    it('throws BadRequestException when fromDate is after toDate', async () => {
      await expect(
        service.exportCsv({
          fromDate: '2026-09-01T00:00:00Z',
          toDate: '2026-08-01T00:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });
});
