import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectCode } from '../../../common/enums/project-code.enum';

function trimOptionalText({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmedValue = value.trim();
  return trimmedValue || undefined;
}

export class GetAuditLogsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({ enum: ProjectCode })
  @IsOptional()
  @IsEnum(ProjectCode)
  project?: ProjectCode;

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
