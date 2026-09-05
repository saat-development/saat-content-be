import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { AnalyticsDateRange } from './get-analytics-dashboard-query.dto';

export class AnalyticsKpiMetricDto {
  @ApiProperty({ example: 12480 })
  value: number;

  @ApiPropertyOptional({ example: 11512 })
  previousValue?: number;

  @ApiPropertyOptional({ example: 8.4 })
  changePercent?: number;

  @ApiPropertyOptional({ enum: ['up', 'down', 'neutral'], example: 'up' })
  trend?: 'up' | 'down' | 'neutral';
}

export class AnalyticsTopLanguageDto {
  @ApiProperty({ example: 'EN' })
  code: string;

  @ApiProperty({ example: 'English' })
  name: string;

  @ApiProperty({ example: 62 })
  sharePercent: number;
}

export class AnalyticsOverviewDto {
  @ApiProperty()
  pageViews: AnalyticsKpiMetricDto;

  @ApiProperty()
  visitors: AnalyticsKpiMetricDto;

  @ApiProperty()
  ctaClicks: AnalyticsKpiMetricDto;

  @ApiProperty()
  topLanguage: AnalyticsTopLanguageDto;
}

export class AnalyticsTrafficPointDto {
  @ApiProperty({ example: '2026-01-15' })
  date: string;

  @ApiProperty({ example: 420 })
  views: number;
}

export class AnalyticsTrafficDto {
  @ApiProperty({ type: [AnalyticsTrafficPointDto] })
  points: AnalyticsTrafficPointDto[];

  @ApiProperty({ example: 12480 })
  total: number;
}

export class AnalyticsTopPageDto {
  @ApiProperty({ example: '/' })
  path: string;

  @ApiProperty({ example: 'Home' })
  name: string;

  @ApiProperty({ example: 5420 })
  views: number;

  @ApiProperty({ example: 43 })
  percentage: number;
}

export class AnalyticsTopPagesDto {
  @ApiProperty({ type: [AnalyticsTopPageDto] })
  pages: AnalyticsTopPageDto[];
}

export class AnalyticsContentEventDto {
  @ApiProperty({ example: 'cta_click' })
  event: string;

  @ApiProperty({ example: 'CTA Click' })
  eventLabel: string;

  @ApiProperty({ example: 'Home' })
  page: string;

  @ApiProperty({ example: 1240 })
  count: number;

  @ApiPropertyOptional({ example: 12.3 })
  changePercent?: number;

  @ApiProperty({ example: '2026-01-15T10:30:00Z' })
  lastSeenAt: string;
}

export class AnalyticsTopEventsDto {
  @ApiProperty({ type: [AnalyticsContentEventDto] })
  events: AnalyticsContentEventDto[];
}

export class AnalyticsLanguageUsageItemDto {
  @ApiProperty({ example: 'EN' })
  code: string;

  @ApiProperty({ example: 'English' })
  name: string;

  @ApiPropertyOptional({ example: 4500 })
  sessions?: number;

  @ApiProperty({ example: 62 })
  sharePercent: number;
}

export class AnalyticsLanguageUsageDto {
  @ApiProperty({ type: [AnalyticsLanguageUsageItemDto] })
  languages: AnalyticsLanguageUsageItemDto[];
}

export class AnalyticsHealthDto {
  @ApiProperty({
    enum: ['active', 'delayed', 'inactive', 'unavailable'],
    example: 'active',
  })
  status: 'active' | 'delayed' | 'inactive' | 'unavailable';

  @ApiPropertyOptional({ example: '2026-01-15T10:30:00Z' })
  lastEventAt?: string;
}

export class AnalyticsDashboardResponseDto {
  @ApiProperty({ enum: ProjectCode })
  project: ProjectCode;

  @ApiProperty({ enum: AnalyticsDateRange })
  dateRange: AnalyticsDateRange;

  @ApiProperty()
  overview: AnalyticsOverviewDto;

  @ApiProperty()
  traffic: AnalyticsTrafficDto;

  @ApiProperty()
  topPages: AnalyticsTopPagesDto;

  @ApiProperty()
  topEvents: AnalyticsTopEventsDto;

  @ApiProperty()
  languageUsage: AnalyticsLanguageUsageDto;

  @ApiProperty()
  health: AnalyticsHealthDto;
}
