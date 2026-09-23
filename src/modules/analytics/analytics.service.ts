/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AnalyticsEventType } from '../../common/enums/analytics-event-type.enum';
import { AnalyticsEvent } from './entities/analytics-event.entity';
import {
  GetAnalyticsDashboardQueryDto,
  AnalyticsDateRange,
} from './dto/get-analytics-dashboard-query.dto';
import { IngestAnalyticsEventDto } from './dto/ingest-analytics-event.dto';
import {
  AnalyticsDashboardResponseDto,
  AnalyticsOverviewDto,
  AnalyticsTopLanguageDto,
  AnalyticsTrafficDto,
  AnalyticsTrafficPointDto,
  AnalyticsTopPagesDto,
  AnalyticsTopPageDto,
  AnalyticsTopEventsDto,
  AnalyticsContentEventDto,
  AnalyticsLanguageUsageDto,
  AnalyticsLanguageUsageItemDto,
  AnalyticsHealthDto,
} from './dto/analytics-dashboard-response.dto';
import { IngestAnalyticsEventResponseDto } from './dto/ingest-analytics-event-response.dto';
import { RealtimeGateway } from '../realtime/realtime.gateway';

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

function subDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

function getDateRangeBounds(
  dateRange: AnalyticsDateRange,
  fromDate?: string,
  toDate?: string,
): { from: Date; to: Date } {
  const now = new Date();

  if (fromDate && toDate) {
    return {
      from: startOfDay(new Date(fromDate)),
      to: endOfDay(new Date(toDate)),
    };
  }

  switch (dateRange) {
    case AnalyticsDateRange.LAST_7_DAYS:
      return {
        from: startOfDay(subDays(now, 6)),
        to: endOfDay(now),
      };
    case AnalyticsDateRange.LAST_30_DAYS:
      return {
        from: startOfDay(subDays(now, 29)),
        to: endOfDay(now),
      };
    case AnalyticsDateRange.LAST_90_DAYS:
      return {
        from: startOfDay(subDays(now, 89)),
        to: endOfDay(now),
      };
    default:
      return {
        from: startOfDay(subDays(now, 29)),
        to: endOfDay(now),
      };
  }
}

function calculateChangePercent(
  current: number,
  previous: number,
): {
  changePercent: number;
  trend: 'up' | 'down' | 'neutral';
} {
  if (previous === 0) {
    return {
      changePercent: current > 0 ? 100 : 0,
      trend: current > 0 ? 'up' : 'neutral',
    };
  }

  const change = ((current - previous) / previous) * 100;
  return {
    changePercent: Number(change.toFixed(1)),
    trend: change > 0 ? 'up' : change < 0 ? 'down' : 'neutral',
  };
}

function getPreviousPeriodBounds(
  dateRange: AnalyticsDateRange,
  from: Date,
  to: Date,
): { from: Date; to: Date } {
  const diffDays = Math.ceil(
    (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24),
  );

  return {
    from: subDays(from, diffDays),
    to: subDays(to, diffDays),
  };
}

function getBucketInterval(dateRange: AnalyticsDateRange): 'day' | 'week' {
  switch (dateRange) {
    case AnalyticsDateRange.LAST_7_DAYS:
    case AnalyticsDateRange.LAST_30_DAYS:
      return 'day';
    case AnalyticsDateRange.LAST_90_DAYS:
      return 'week';
    default:
      return 'day';
  }
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(AnalyticsEvent)
    private readonly analyticsEventRepository: Repository<AnalyticsEvent>,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  async ingestEvent(
    dto: IngestAnalyticsEventDto,
  ): Promise<IngestAnalyticsEventResponseDto> {
    const event = this.analyticsEventRepository.create({
      project: dto.project,
      eventType: dto.eventType,
      pagePath: dto.pagePath ?? null,
      language: dto.language ?? null,
      sessionHash: dto.sessionHash ?? null,
      metadata: dto.metadata ?? null,
    });

    await this.analyticsEventRepository.save(event);

    this.realtimeGateway.emitAnalyticsUpdated({
      project: event.project,
      eventType: event.eventType,
      pagePath: event.pagePath,
      createdAt: (event.createdAt ?? new Date()).toISOString(),
    });

    return {
      success: true,
      message: 'Event recorded successfully',
    };
  }

  async getDashboard(
    query: GetAnalyticsDashboardQueryDto,
  ): Promise<AnalyticsDashboardResponseDto> {
    const project = query.project ?? ProjectCode.WATER;
    const dateRange = query.dateRange ?? AnalyticsDateRange.LAST_30_DAYS;
    this.validateCustomDateRange(query.fromDate, query.toDate);
    const { from, to } = getDateRangeBounds(
      dateRange,
      query.fromDate,
      query.toDate,
    );

    const [overview, traffic, topPages, topEvents, languageUsage, health] =
      await Promise.all([
        this.getOverview(project, dateRange, from, to),
        this.getTraffic(project, dateRange, from, to),
        this.getTopPages(project, from, to),
        this.getTopEvents(project, dateRange, from, to),
        this.getLanguageUsage(project, from, to),
        this.getHealth(project),
      ]);

    return {
      project,
      dateRange,
      overview,
      traffic,
      topPages,
      topEvents,
      languageUsage,
      health,
    };
  }

  private validateCustomDateRange(fromDate?: string, toDate?: string): void {
    if (!fromDate && !toDate) {
      return;
    }

    if (!fromDate || !toDate) {
      throw new BadRequestException(
        'fromDate and toDate must be provided together',
      );
    }

    if (new Date(fromDate).getTime() > new Date(toDate).getTime()) {
      throw new BadRequestException(
        'fromDate must be before or equal to toDate',
      );
    }
  }

  private async getOverview(
    project: ProjectCode,
    dateRange: AnalyticsDateRange,
    from: Date,
    to: Date,
  ): Promise<AnalyticsOverviewDto> {
    const previousBounds = getPreviousPeriodBounds(dateRange, from, to);

    const [
      currentPageViews,
      previousPageViews,
      currentVisitors,
      previousVisitors,
      currentCtaClicks,
      previousCtaClicks,
      topLanguage,
    ] = await Promise.all([
      this.countEvents(project, AnalyticsEventType.PAGE_VIEW, from, to),
      this.countEvents(
        project,
        AnalyticsEventType.PAGE_VIEW,
        previousBounds.from,
        previousBounds.to,
      ),
      this.countUniqueVisitors(project, from, to),
      this.countUniqueVisitors(project, previousBounds.from, previousBounds.to),
      this.countEvents(project, AnalyticsEventType.CTA_CLICK, from, to),
      this.countEvents(
        project,
        AnalyticsEventType.CTA_CLICK,
        previousBounds.from,
        previousBounds.to,
      ),
      this.getTopLanguage(project, from, to),
    ]);

    const pageViewsChange = calculateChangePercent(
      currentPageViews,
      previousPageViews,
    );
    const visitorsChange = calculateChangePercent(
      currentVisitors,
      previousVisitors,
    );
    const ctaClicksChange = calculateChangePercent(
      currentCtaClicks,
      previousCtaClicks,
    );

    return {
      pageViews: {
        value: currentPageViews,
        previousValue: previousPageViews,
        changePercent: pageViewsChange.changePercent,
        trend: pageViewsChange.trend,
      },
      visitors: {
        value: currentVisitors,
        previousValue: previousVisitors,
        changePercent: visitorsChange.changePercent,
        trend: visitorsChange.trend,
      },
      ctaClicks: {
        value: currentCtaClicks,
        previousValue: previousCtaClicks,
        changePercent: ctaClicksChange.changePercent,
        trend: ctaClicksChange.trend,
      },
      topLanguage,
    };
  }

  private async getTraffic(
    project: ProjectCode,
    dateRange: AnalyticsDateRange,
    from: Date,
    to: Date,
  ): Promise<AnalyticsTrafficDto> {
    const interval = getBucketInterval(dateRange);

    let sql: string;
    if (interval === 'day') {
      sql = `
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') as date, COUNT(*)::int as views
        FROM analytics_events
        WHERE project = $1
          AND event_type = 'PAGE_VIEW'
          AND created_at >= $2
          AND created_at <= $3
        GROUP BY TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
        ORDER BY date ASC
      `;
    } else {
      sql = `
        SELECT TO_CHAR(DATE_TRUNC('week', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') as date, COUNT(*)::int as views
        FROM analytics_events
        WHERE project = $1
          AND event_type = 'PAGE_VIEW'
          AND created_at >= $2
          AND created_at <= $3
        GROUP BY DATE_TRUNC('week', created_at AT TIME ZONE 'UTC')
        ORDER BY date ASC
      `;
    }

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      from,
      to,
    ]);

    const points: AnalyticsTrafficPointDto[] = rows.map((row) => ({
      date: row.date,
      views: row.views,
    }));

    const total = rows.reduce((sum, row) => sum + row.views, 0);

    return { points, total };
  }

  private async getTopPages(
    project: ProjectCode,
    from: Date,
    to: Date,
    limit = 10,
  ): Promise<AnalyticsTopPagesDto> {
    const sql = `
      SELECT page_path as path, COUNT(*)::int as views
      FROM analytics_events
      WHERE project = $1
        AND event_type = 'PAGE_VIEW'
        AND page_path IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
      GROUP BY page_path
      ORDER BY views DESC
      LIMIT $4
    `;

    const totalSql = `
      SELECT COUNT(*)::int as total
      FROM analytics_events
      WHERE project = $1
        AND event_type = 'PAGE_VIEW'
        AND page_path IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
    `;

    const [rows, totalRows] = await Promise.all([
      this.analyticsEventRepository.manager.query(sql, [
        project,
        from,
        to,
        limit,
      ]),
      this.analyticsEventRepository.manager.query(totalSql, [
        project,
        from,
        to,
      ]),
    ]);

    const totalViews = totalRows[0]?.total ?? 0;

    const pages: AnalyticsTopPageDto[] = rows.map((row) => ({
      path: row.path,
      name: this.formatPageName(row.path),
      views: row.views,
      percentage:
        totalViews > 0 ? Math.round((row.views / totalViews) * 100) : 0,
    }));

    return { pages };
  }

  private formatPageName(path: string): string {
    if (path === '/' || path === '') {
      return 'Home';
    }

    const segments = path.split('/').filter(Boolean);
    if (segments.length === 0) {
      return 'Home';
    }

    const lastSegment = segments[segments.length - 1];
    return lastSegment
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  private async getTopEvents(
    project: ProjectCode,
    dateRange: AnalyticsDateRange,
    from: Date,
    to: Date,
    limit = 10,
  ): Promise<AnalyticsTopEventsDto> {
    const previousBounds = getPreviousPeriodBounds(dateRange, from, to);

    const sql = `
      SELECT 
        event_type as event,
        page_path as page,
        COUNT(*)::int as count,
        MAX(created_at) as last_seen_at
      FROM analytics_events
      WHERE project = $1
        AND event_type IN ('CTA_CLICK', 'PRODUCT_VIEW', 'CONTACT_CLICK', 'LANGUAGE_SWITCH')
        AND created_at >= $2
        AND created_at <= $3
      GROUP BY event_type, page_path
      ORDER BY count DESC
      LIMIT $4
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      from,
      to,
      limit,
    ]);

    const previousMap = new Map<string, number>();

    if (rows.length > 0) {
      const previousParams: unknown[] = [
        project,
        previousBounds.from,
        previousBounds.to,
      ];
      const previousConditions = rows
        .map((row) => {
          previousParams.push(row.event, row.page);
          const eventIdx = previousParams.length - 1;
          const pageIdx = previousParams.length;
          return `(event_type = $${eventIdx} AND page_path IS NOT DISTINCT FROM $${pageIdx})`;
        })
        .join(' OR ');

      const previousSql = `
        SELECT
          event_type as event,
          page_path as page,
          COUNT(*)::int as count
        FROM analytics_events
        WHERE project = $1
          AND created_at >= $2
          AND created_at <= $3
          AND (${previousConditions})
        GROUP BY event_type, page_path
      `;

      const previousRows = await this.analyticsEventRepository.manager.query(
        previousSql,
        previousParams,
      );

      for (const row of previousRows) {
        const key = `${row.event}|${row.page}`;
        previousMap.set(key, row.count);
      }
    }

    const eventLabels: Record<string, string> = {
      CTA_CLICK: 'CTA Click',
      PRODUCT_VIEW: 'Product View',
      CONTACT_CLICK: 'Contact Click',
      LANGUAGE_SWITCH: 'Language Switch',
    };

    const events: AnalyticsContentEventDto[] = rows.map((row) => {
      const key = `${row.event}|${row.page}`;
      const previousCount = previousMap.get(key) ?? 0;
      const change = calculateChangePercent(row.count, previousCount);

      return {
        event: row.event,
        eventLabel: eventLabels[row.event] || row.event,
        page: row.page || 'Unknown',
        count: row.count,
        changePercent: change.changePercent,
        lastSeenAt: row.last_seen_at.toISOString(),
      };
    });

    return { events };
  }

  private async getLanguageUsage(
    project: ProjectCode,
    from: Date,
    to: Date,
  ): Promise<AnalyticsLanguageUsageDto> {
    const sql = `
      SELECT 
        language as code,
        COUNT(DISTINCT session_hash)::int as sessions,
        COUNT(*)::int as events
      FROM analytics_events
      WHERE project = $1
        AND language IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
      GROUP BY language
      ORDER BY sessions DESC
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      from,
      to,
    ]);

    const totalSessions = rows.reduce((sum, row) => sum + row.sessions, 0);

    const languageNames: Record<string, string> = {
      EN: 'English',
      KM: 'Khmer',
    };

    const languages: AnalyticsLanguageUsageItemDto[] = rows.map((row) => ({
      code: row.code,
      name: languageNames[row.code] || row.code,
      sessions: row.sessions,
      sharePercent:
        totalSessions > 0
          ? Math.round((row.sessions / totalSessions) * 100)
          : 0,
    }));

    return { languages };
  }

  private async getHealth(project: ProjectCode): Promise<AnalyticsHealthDto> {
    const sql = `
      SELECT MAX(created_at) as last_event_at
      FROM analytics_events
      WHERE project = $1
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
    ]);

    const lastEventAt = rows[0]?.last_event_at;
    const now = new Date();

    let status: 'active' | 'delayed' | 'inactive' | 'unavailable';

    if (!lastEventAt) {
      status = 'unavailable';
    } else {
      const minutesSinceLastEvent =
        (now.getTime() - new Date(lastEventAt).getTime()) / (1000 * 60);

      if (minutesSinceLastEvent <= 5) {
        status = 'active';
      } else if (minutesSinceLastEvent <= 60) {
        status = 'delayed';
      } else if (minutesSinceLastEvent <= 1440) {
        status = 'inactive';
      } else {
        status = 'unavailable';
      }
    }

    return {
      status,
      lastEventAt: lastEventAt?.toISOString() ?? undefined,
    };
  }

  private async countEvents(
    project: ProjectCode,
    eventType: AnalyticsEventType,
    from: Date,
    to: Date,
  ): Promise<number> {
    const sql = `
      SELECT COUNT(*)::int as count
      FROM analytics_events
      WHERE project = $1
        AND event_type = $2
        AND created_at >= $3
        AND created_at <= $4
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      eventType,
      from,
      to,
    ]);

    return rows[0]?.count ?? 0;
  }

  private async countUniqueVisitors(
    project: ProjectCode,
    from: Date,
    to: Date,
  ): Promise<number> {
    const sql = `
      SELECT COUNT(DISTINCT session_hash)::int as count
      FROM analytics_events
      WHERE project = $1
        AND session_hash IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      from,
      to,
    ]);

    return rows[0]?.count ?? 0;
  }

  private async getTopLanguage(
    project: ProjectCode,
    from: Date,
    to: Date,
  ): Promise<AnalyticsTopLanguageDto> {
    const sql = `
      SELECT language as code, COUNT(DISTINCT session_hash)::int as sessions
      FROM analytics_events
      WHERE project = $1
        AND language IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
      GROUP BY language
      ORDER BY sessions DESC
      LIMIT 1
    `;

    const rows = await this.analyticsEventRepository.manager.query(sql, [
      project,
      from,
      to,
    ]);

    const languageNames: Record<string, string> = {
      EN: 'English',
      KM: 'Khmer',
    };

    if (rows.length === 0) {
      return { code: 'EN', name: 'English', sharePercent: 0 };
    }

    const top = rows[0];
    const totalSql = `
      SELECT COUNT(DISTINCT session_hash)::int as total
      FROM analytics_events
      WHERE project = $1
        AND language IS NOT NULL
        AND created_at >= $2
        AND created_at <= $3
    `;

    const totalRows = await this.analyticsEventRepository.manager.query(
      totalSql,
      [project, from, to],
    );

    const total = totalRows[0]?.total ?? 0;
    const sharePercent =
      total > 0 ? Math.round((top.sessions / total) * 100) : 0;

    return {
      code: top.code,
      name: languageNames[top.code] || top.code,
      sharePercent,
    };
  }

  async exportAnalytics(query: {
    project: ProjectCode;
    dateRange: string;
    format?: 'csv' | 'json';
  }): Promise<{
    filename: string;
    contentType: string;
    data: Buffer | string;
  }> {
    const dateRange = query.dateRange as AnalyticsDateRange;
    getDateRangeBounds(dateRange);

    const dashboard = await this.getDashboard({
      project: query.project,
      dateRange,
    });

    const format = query.format ?? 'csv';

    if (format === 'json') {
      return {
        filename: `analytics-${query.project.toLowerCase()}-${dateRange}.json`,
        contentType: 'application/json',
        data: Buffer.from(JSON.stringify(dashboard, null, 2)),
      };
    }

    const csv = this.generateCsv(dashboard);
    return {
      filename: `analytics-${query.project.toLowerCase()}-${dateRange}.csv`,
      contentType: 'text/csv',
      data: Buffer.from(csv),
    };
  }

  private generateCsv(dashboard: AnalyticsDashboardResponseDto): string {
    const rows: string[] = [];

    const csvField = (value: string | number | undefined): string => {
      const raw = String(value ?? '');
      // Strip leading whitespace/control characters (tab, CR, LF, etc.) so a
      // formula marker hidden behind them is still detected and neutralized.
      // eslint-disable-next-line no-control-regex
      const text = raw.replace(/^[\s\x00-\x1f]+/, '');
      const safeText = /^[=+\-@]/.test(text) ? `'${raw}` : raw;
      return `"${safeText.replaceAll('"', '""')}"`;
    };
    const csvRow = (...values: Array<string | number | undefined>): string =>
      values.map(csvField).join(',');

    rows.push(csvRow('Section', 'Metric', 'Value', 'Details'));

    rows.push(
      csvRow(
        'Overview',
        'Page Views',
        dashboard.overview.pageViews.value,
        `Change: ${dashboard.overview.pageViews.changePercent}%`,
      ),
    );
    rows.push(
      csvRow(
        'Overview',
        'Visitors',
        dashboard.overview.visitors.value,
        `Change: ${dashboard.overview.visitors.changePercent}%`,
      ),
    );
    rows.push(
      csvRow(
        'Overview',
        'CTA Clicks',
        dashboard.overview.ctaClicks.value,
        `Change: ${dashboard.overview.ctaClicks.changePercent}%`,
      ),
    );
    rows.push(
      csvRow(
        'Overview',
        'Top Language',
        `${dashboard.overview.topLanguage.name} (${dashboard.overview.topLanguage.code})`,
        `Share: ${dashboard.overview.topLanguage.sharePercent}%`,
      ),
    );

    rows.push('');
    rows.push(csvRow('Traffic', 'Date', 'Views'));
    dashboard.traffic.points.forEach((p) => {
      rows.push(csvRow('Traffic', p.date, p.views));
    });

    rows.push('');
    rows.push(csvRow('Top Pages', 'Page', 'Views', 'Percentage'));
    dashboard.topPages.pages.forEach((p) => {
      rows.push(
        csvRow(
          'Top Pages',
          `${p.name} (${p.path})`,
          p.views,
          `${p.percentage}%`,
        ),
      );
    });

    rows.push('');
    rows.push(
      csvRow('Top Events', 'Event', 'Page', 'Count', 'Change %', 'Last Seen'),
    );
    dashboard.topEvents.events.forEach((e) => {
      rows.push(
        csvRow(
          'Top Events',
          e.eventLabel || e.event,
          e.page,
          e.count,
          `${e.changePercent}%`,
          e.lastSeenAt,
        ),
      );
    });

    rows.push('');
    rows.push(csvRow('Language Usage', 'Language', 'Share %'));
    dashboard.languageUsage.languages.forEach((l) => {
      rows.push(
        csvRow('Language Usage', `${l.name} (${l.code})`, `${l.sharePercent}%`),
      );
    });

    rows.push('');
    rows.push(csvRow('Health', 'Tracking Status', dashboard.health.status));
    if (dashboard.health.lastEventAt) {
      rows.push(csvRow('Health', 'Last Event', dashboard.health.lastEventAt));
    }

    return rows.join('\n');
  }
}
