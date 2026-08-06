import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IntegrationLogQueryDto } from './dto/integration-log-query.dto';
import { SaatMenuIntegrationLog } from './entities/saatmenu-integration-log.entity';
import { HealthResponseDto } from './dto/health-response.dto';
import { ConnectionStatus } from '../../common/enums/connection-status.enum';

@Injectable()
export class IntegrationMonitoringService {
  constructor(
    @InjectRepository(SaatMenuIntegrationLog)
    private readonly integrationLogRepository: Repository<SaatMenuIntegrationLog>,
  ) {}

  /**
   * Check SaatMenu integration health
   * Currently using mock because SaatMenu API is not available
   */
  getHealth(): HealthResponseDto {
    const startTime = Date.now();
    //Mock health check
    const responseTimeMs = Date.now() - startTime;
    return {
      status: ConnectionStatus.CONNECTED,
      provider: 'SaatMenu (Mock)',
      lastChecked: new Date(),
      responseTimeMs,
      message: 'Mock health check successful',
    };
  }

  async getLogs(query: IntegrationLogQueryDto) {
    const {
      project,
      result,
      connectionStatus,
      operation,
      httpStatus,
      page = 1,
      limit = 20,
    } = query;

    const queryBuilder = this.integrationLogRepository
      .createQueryBuilder('log')
      .orderBy('log.createdAt', 'DESC');

    if (project) {
      queryBuilder.andWhere('log.project = :project', {
        project,
      });
    }

    if (result) {
      queryBuilder.andWhere('log.result = :result', {
        result,
      });
    }

    if (connectionStatus) {
      queryBuilder.andWhere('log.connectionStatus = :connectionStatus', {
        connectionStatus,
      });
    }

    if (operation) {
      queryBuilder.andWhere('log.operation = :operation', {
        operation,
      });
    }

    if (httpStatus) {
      queryBuilder.andWhere('log.httpStatus = :httpStatus', {
        httpStatus,
      });
    }

    const [data, total] = await queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
    };
  }

  createLog(
    logData: Partial<SaatMenuIntegrationLog>,
  ): Promise<SaatMenuIntegrationLog> {
    const log = this.integrationLogRepository.create(logData);
    return this.integrationLogRepository.save(log);
  }
}
