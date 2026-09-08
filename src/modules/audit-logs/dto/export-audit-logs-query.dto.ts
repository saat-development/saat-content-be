import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AUDIT_LOG_PROJECT_FILTER_VALUES } from './get-audit-logs-query.dto';
import type { AuditLogProjectFilter } from './get-audit-logs-query.dto';

function trimOptionalText({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmedValue = value.trim();
  return trimmedValue || undefined;
}

export class ExportAuditLogsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({ enum: AUDIT_LOG_PROJECT_FILTER_VALUES })
  @IsOptional()
  @IsIn(AUDIT_LOG_PROJECT_FILTER_VALUES)
  project?: AuditLogProjectFilter;

  @ApiPropertyOptional({ example: 'SECTION_UPDATED' })
  @IsOptional()
  @Transform(trimOptionalText)
  @IsString()
  @MaxLength(100)
  action?: string;

  @ApiPropertyOptional({ example: 'CMS_SECTION' })
  @IsOptional()
  @Transform(trimOptionalText)
  @IsString()
  @MaxLength(100)
  entityType?: string;

  @ApiPropertyOptional({ example: '2026-08-01T00:00:00Z' })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-08-10T23:59:59Z' })
  @IsOptional()
  @IsDateString()
  toDate?: string;
}
