import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { AnalyticsDateRange } from './get-analytics-dashboard-query.dto';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class AnalyticsExportQueryDto {
  @ApiProperty({ enum: AnalyticsDateRange })
  @IsEnum(AnalyticsDateRange)
  dateRange: AnalyticsDateRange;

  @ApiProperty({ enum: ProjectCode })
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @ApiPropertyOptional({ enum: ['csv', 'json'], default: 'csv' })
  @IsOptional()
  @IsEnum(['csv', 'json'])
  format?: 'csv' | 'json' = 'csv';
}

export class AnalyticsExportResponseDto {
  @ApiProperty({ example: 'analytics-water-30d.csv' })
  filename: string;

  @ApiProperty({ example: 'text/csv' })
  contentType: string;

  @ApiProperty({ format: 'binary', type: 'string' })
  data: Buffer | string;
}
