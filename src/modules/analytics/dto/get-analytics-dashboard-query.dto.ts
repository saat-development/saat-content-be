import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export enum AnalyticsDateRange {
  LAST_7_DAYS = '7d',
  LAST_30_DAYS = '30d',
  LAST_90_DAYS = '90d',
}

export class GetAnalyticsDashboardQueryDto {
  @ApiPropertyOptional({
    enum: AnalyticsDateRange,
    default: AnalyticsDateRange.LAST_30_DAYS,
  })
  @IsOptional()
  @IsEnum(AnalyticsDateRange)
  dateRange?: AnalyticsDateRange = AnalyticsDateRange.LAST_30_DAYS;

  @ApiPropertyOptional({ format: 'date-time', example: '2026-01-01T00:00:00Z' })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({ format: 'date-time', example: '2026-01-31T23:59:59Z' })
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional({ enum: ProjectCode })
  @IsOptional()
  @IsEnum(ProjectCode)
  project?: ProjectCode;
}
