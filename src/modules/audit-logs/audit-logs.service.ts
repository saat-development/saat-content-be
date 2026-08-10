import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { GetAuditLogsQueryDto } from './dto/get-audit-logs-query.dto';
import {
  AuditLogResponseDto,
  PaginatedAuditLogsResponseDto,
} from './dto/audit-log-response.dto';
import { CreateAuditLogInput } from './interfaces/create-audit-log.interface';

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async findAll(
    query: GetAuditLogsQueryDto,
  ): Promise<PaginatedAuditLogsResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    this.validateDateRange(query.fromDate, query.toDate);

    const queryBuilder = this.auditLogRepository
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.actor', 'actor')
      .select([
        'audit.id',
        'audit.actorUserId',
        'audit.project',
        'audit.action',
        'audit.entityType',
        'audit.entityId',
        'audit.description',
        'audit.metadata',
        'audit.ipAddress',
        'audit.userAgent',
        'audit.createdAt',
        'actor.id',
        'actor.fullName',
        'actor.email',
      ]);

    if (query.actorUserId) {
      queryBuilder.andWhere('audit.actorUserId = :actorUserId', {
        actorUserId: query.actorUserId,
      });
    }

    if (query.project) {
      queryBuilder.andWhere('audit.project = :project', {
        project: query.project,
      });
    }

    if (query.action) {
      queryBuilder.andWhere('audit.action = :action', {
        action: query.action,
      });
    }

    if (query.entityType) {
      queryBuilder.andWhere('audit.entityType = :entityType', {
        entityType: query.entityType,
      });
    }

    if (query.fromDate) {
      queryBuilder.andWhere('audit.createdAt >= :fromDate', {
        fromDate: new Date(query.fromDate),
      });
    }

    if (query.toDate) {
      queryBuilder.andWhere('audit.createdAt <= :toDate', {
        toDate: new Date(query.toDate),
      });
    }

    queryBuilder
      .orderBy('audit.createdAt', 'DESC')
      .addOrderBy('audit.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [logs, total] = await queryBuilder.getManyAndCount();

    return {
      data: logs.map((log) => this.toResponse(log)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async record(
    input: CreateAuditLogInput,
    manager?: EntityManager,
  ): Promise<AuditLog> {
    const repository = manager
      ? manager.getRepository(AuditLog)
      : this.auditLogRepository;

    const auditLog = repository.create({
      actorUserId: input.actorUserId ?? null,
      project: input.project ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      description: input.description ?? null,
      metadata: this.sanitizeMetadata(input.metadata),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });

    return repository.save(auditLog);
  }

  private validateDateRange(fromDate?: string, toDate?: string): void {
    if (!fromDate || !toDate) {
      return;
    }

    if (new Date(fromDate).getTime() > new Date(toDate).getTime()) {
      throw new BadRequestException(
        'fromDate must be before or equal to toDate',
      );
    }
  }

  private sanitizeMetadata(
    metadata?: Record<string, unknown> | null,
  ): Record<string, unknown> | null {
    if (!metadata) {
      return null;
    }

    return this.sanitizeObject(metadata);
  }

  private sanitizeObject(
    value: Record<string, unknown>,
  ): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => {
        if (this.isSensitiveKey(key)) {
          return [key, '[REDACTED]'];
        }

        return [key, this.sanitizeValue(nestedValue)];
      }),
    );
  }

  private sanitizeValue(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.sanitizeValue(item));
    }

    if (
      typeof value === 'object' &&
      value !== null &&
      !(value instanceof Date)
    ) {
      return this.sanitizeObject(value as Record<string, unknown>);
    }

    return value;
  }

  private isSensitiveKey(key: string): boolean {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (normalizedKey.includes('password')) {
      return true;
    }

    if (normalizedKey.includes('secret')) {
      return true;
    }

    if (normalizedKey.includes('token')) {
      return true;
    }

    if (normalizedKey.includes('authorization')) {
      return true;
    }

    if (normalizedKey.includes('cookie')) {
      return true;
    }

    return (
      normalizedKey.includes('apikey') &&
      !normalizedKey.endsWith('apikeychanged')
    );
  }

  private toResponse(log: AuditLog): AuditLogResponseDto {
    return {
      id: log.id,
      actorUserId: log.actorUserId,
      actor: log.actor
        ? {
            id: log.actor.id,
            fullName: log.actor.fullName,
            email: log.actor.email,
          }
        : null,
      project: log.project,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      description: log.description,
      metadata: log.metadata,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      createdAt: log.createdAt,
    };
  }
}
