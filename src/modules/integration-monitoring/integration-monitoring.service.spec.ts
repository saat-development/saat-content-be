import { Repository } from 'typeorm';

import { ConnectionStatus } from '../../common/enums/connection-status.enum';
import { IntegrationResult } from '../../common/enums/integration-result.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { IntegrationLogQueryDto } from './dto/integration-log-query.dto';
import { IntegrationMonitoringService } from './integration-monitoring.service';
import { SaatMenuIntegrationLog } from './entities/saatmenu-integration-log.entity';

type LogRepoMock = {
  createQueryBuilder: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
};

describe('IntegrationMonitoringService', () => {
  let service: IntegrationMonitoringService;
  let logRepo: LogRepoMock;

  function setupQueryBuilder(result: [SaatMenuIntegrationLog[], number]) {
    const queryBuilder = {
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue(result),
    };
    logRepo.createQueryBuilder.mockReturnValue(queryBuilder);
    return queryBuilder;
  }

  beforeEach(() => {
    logRepo = {
      createQueryBuilder: jest.fn(),
      create: jest
        .fn()
        .mockImplementation((data) => ({ id: 'log-1', ...data })),
      save: jest.fn().mockImplementation(async (log) => log),
    };

    service = new IntegrationMonitoringService(
      logRepo as unknown as Repository<SaatMenuIntegrationLog>,
    );
  });

  describe('getHealth', () => {
    it('returns a connected mock health response', () => {
      const result = service.getHealth();

      expect(result.status).toBe(ConnectionStatus.CONNECTED);
      expect(result.provider).toBe('SaatMenu (Mock)');
      expect(result.message).toBe('Mock health check successful');
      expect(result.lastChecked).toBeInstanceOf(Date);
      expect(typeof result.responseTimeMs).toBe('number');
      expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('getLogs', () => {
    it('returns paginated logs with meta', async () => {
      const data = [{ id: 'log-1' }] as SaatMenuIntegrationLog[];
      const queryBuilder = setupQueryBuilder([data, 25]);

      const result = await service.getLogs({ page: 3, limit: 10 });

      expect(result).toEqual({ data, total: 25, page: 3, limit: 10 });
      expect(queryBuilder.skip).toHaveBeenCalledWith(20);
      expect(queryBuilder.take).toHaveBeenCalledWith(10);
    });

    it('defaults to page 1 and limit 20', async () => {
      setupQueryBuilder([[], 5]);

      const result = await service.getLogs({});

      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('orders by createdAt descending', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.getLogs({});

      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'log.createdAt',
        'DESC',
      );
    });

    it.each([
      ['project', ProjectCode.WATER],
      ['result', IntegrationResult.SUCCESS],
      ['connectionStatus', ConnectionStatus.DISCONNECTED],
      ['operation', 'GET_PRODUCTS'],
      ['httpStatus', 404],
    ] as const)(
      'applies the %s filter when provided',
      async (filter, value) => {
        const queryBuilder = setupQueryBuilder([[], 0]);
        const query = { [filter]: value } as IntegrationLogQueryDto;

        await service.getLogs(query);

        expect(queryBuilder.andWhere).toHaveBeenCalledWith(
          `log.${filter} = :${filter}`,
          { [filter]: value },
        );
      },
    );

    it('does not add any where clause when no filters are given', async () => {
      const queryBuilder = setupQueryBuilder([[], 0]);

      await service.getLogs({});

      expect(queryBuilder.andWhere).not.toHaveBeenCalled();
    });
  });

  describe('createLog', () => {
    it('creates and saves a log entry', async () => {
      const logData = {
        project: ProjectCode.WASH,
        operation: 'CHECKOUT',
        result: IntegrationResult.FAILURE,
      };

      const result = await service.createLog(logData);

      expect(logRepo.create).toHaveBeenCalledWith(logData);
      expect(logRepo.save).toHaveBeenCalledWith(
        expect.objectContaining(logData),
      );
      expect(result.id).toBe('log-1');
    });
  });
});
