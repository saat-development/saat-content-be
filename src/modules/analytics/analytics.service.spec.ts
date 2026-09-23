import { Repository } from 'typeorm';

import { AnalyticsEventType } from '../../common/enums/analytics-event-type.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AnalyticsDateRange } from './dto/get-analytics-dashboard-query.dto';
import { AnalyticsEvent } from './entities/analytics-event.entity';
import { AnalyticsService } from './analytics.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let create: jest.Mock;
  let save: jest.Mock;
  let query: jest.Mock;
  let emitAnalyticsUpdated: jest.Mock;

  beforeEach(() => {
    create = jest.fn((event) => event);
    save = jest.fn().mockResolvedValue(undefined);
    query = jest.fn((sql: string) => {
      if (sql.includes('DATE_TRUNC'))
        return Promise.resolve([{ date: '2026-01-05', views: 4 }]);
      if (sql.includes('TO_CHAR(created_at'))
        return Promise.resolve([{ date: '2026-01-01', views: 10 }]);
      if (sql.includes('COUNT(*)::int as total'))
        return Promise.resolve([{ total: 15 }]);
      if (sql.includes('page_path as path'))
        return Promise.resolve([
          { path: '/', views: 10 },
          { path: '/about-us', views: 5 },
        ]);
      if (sql.includes('event_type as event')) {
        return Promise.resolve([
          {
            event: 'CTA_CLICK',
            page: '/',
            count: 4,
            last_seen_at: new Date('2026-01-01T00:00:00Z'),
          },
        ]);
      }
      if (sql.includes('language as code, COUNT(DISTINCT session_hash)')) {
        return Promise.resolve([{ code: 'EN', sessions: 8 }]);
      }
      if (sql.includes('language as code'))
        return Promise.resolve([{ code: 'EN', sessions: 8, events: 8 }]);
      if (sql.includes('MAX(created_at)'))
        return Promise.resolve([{ last_event_at: new Date() }]);
      if (sql.includes('COUNT(DISTINCT session_hash)'))
        return Promise.resolve([{ count: 8 }]);
      return Promise.resolve([{ count: 10 }]);
    });

    emitAnalyticsUpdated = jest.fn();

    service = new AnalyticsService(
      {
        create,
        save,
        manager: { query },
      } as unknown as Repository<AnalyticsEvent>,
      { emitAnalyticsUpdated } as unknown as RealtimeGateway,
    );
  });

  it('ingests an event with optional values and returns success', async () => {
    const result = await service.ingestEvent({
      project: ProjectCode.WATER,
      eventType: AnalyticsEventType.PAGE_VIEW,
    });

    expect(create).toHaveBeenCalledWith({
      project: ProjectCode.WATER,
      eventType: AnalyticsEventType.PAGE_VIEW,
      pagePath: null,
      language: null,
      sessionHash: null,
      metadata: null,
    });
    expect(save).toHaveBeenCalledWith({
      project: ProjectCode.WATER,
      eventType: AnalyticsEventType.PAGE_VIEW,
      pagePath: null,
      language: null,
      sessionHash: null,
      metadata: null,
    });
    expect(result).toEqual({
      success: true,
      message: 'Event recorded successfully',
    });
  });

  it('builds a 7-day dashboard with aggregated metrics', async () => {
    const result = await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_7_DAYS,
    });

    expect(result.project).toBe(ProjectCode.WATER);
    expect(result.dateRange).toBe(AnalyticsDateRange.LAST_7_DAYS);
    expect(result.overview.pageViews).toMatchObject({
      value: 10,
      previousValue: 10,
      trend: 'neutral',
    });
    expect(result.traffic).toEqual({
      points: [{ date: '2026-01-01', views: 10 }],
      total: 10,
    });
    expect(result.topPages.pages).toEqual([
      { path: '/', name: 'Home', views: 10, percentage: 67 },
      { path: '/about-us', name: 'About Us', views: 5, percentage: 33 },
    ]);
    expect(result.topEvents.events[0]).toMatchObject({
      eventLabel: 'CTA Click',
      page: '/',
      count: 4,
      changePercent: 0,
    });
    expect(result.languageUsage.languages[0]).toMatchObject({
      code: 'EN',
      name: 'English',
      sharePercent: 100,
    });
    expect(result.health.status).toBe('active');
  });

  it('uses weekly traffic buckets for 90-day dashboards', async () => {
    const result = await service.getDashboard({
      project: ProjectCode.WASH,
      dateRange: AnalyticsDateRange.LAST_90_DAYS,
    });

    expect(result.project).toBe(ProjectCode.WASH);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("DATE_TRUNC('week'"),
      expect.any(Array),
    );
  });

  it.each([
    ['unavailable', undefined],
    ['active', new Date()],
    ['delayed', new Date(Date.now() - 30 * 60 * 1000)],
    ['inactive', new Date(Date.now() - 120 * 60 * 1000)],
    ['unavailable', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)],
  ] as const)('calculates %s health status', async (status, lastEventAt) => {
    query.mockImplementationOnce(() =>
      Promise.resolve([{ last_event_at: lastEventAt }]),
    );

    const result = await (service as any).getHealth(ProjectCode.WATER);

    expect(result.status).toBe(status);
  });

  it('reports health independently of the dashboard report window', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('last_event_at')) {
        expect(sql).not.toContain('created_at >=');
        return Promise.resolve([{ last_event_at: new Date() }]);
      }
      if (
        sql.includes('page_path as path') ||
        sql.includes('event_type as event') ||
        sql.includes('DATE_TRUNC') ||
        sql.includes('TO_CHAR(created_at')
      )
        return Promise.resolve([]);
      return Promise.resolve([{ count: 0 }]);
    });

    const result = await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_7_DAYS,
      fromDate: '2020-01-01T00:00:00Z',
      toDate: '2020-01-02T00:00:00Z',
    });

    expect(result.health.status).toBe('active');
  });

  it('rejects a one-sided custom date range', async () => {
    await expect(
      service.getDashboard({
        project: ProjectCode.WATER,
        fromDate: '2026-01-01T00:00:00Z',
      }),
    ).rejects.toThrow('fromDate and toDate must be provided together');
  });

  it('rejects an inverted custom date range', async () => {
    await expect(
      service.getDashboard({
        project: ProjectCode.WATER,
        fromDate: '2026-01-10T00:00:00Z',
        toDate: '2026-01-01T00:00:00Z',
      }),
    ).rejects.toThrow('fromDate must be before or equal to toDate');
  });

  it('computes top-page percentages against all page views, not just the returned rows', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('COUNT(*)::int as total'))
        return Promise.resolve([{ total: 110 }]);
      if (sql.includes('page_path as path'))
        return Promise.resolve([{ path: '/', views: 10 }]);
      if (
        sql.includes('event_type as event') ||
        sql.includes('DATE_TRUNC') ||
        sql.includes('TO_CHAR(created_at')
      )
        return Promise.resolve([]);
      if (sql.includes('language as code, COUNT(DISTINCT session_hash)'))
        return Promise.resolve([]);
      if (sql.includes('language as code')) return Promise.resolve([]);
      if (sql.includes('MAX(created_at)'))
        return Promise.resolve([{ last_event_at: undefined }]);
      return Promise.resolve([{ count: 0 }]);
    });

    const result = await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_7_DAYS,
    });

    expect(result.topPages.pages).toEqual([
      { path: '/', name: 'Home', views: 10, percentage: 9 },
    ]);
  });

  it('bounds the previous-period top-events query to the current top keys', async () => {
    await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_7_DAYS,
    });

    const previousCall = query.mock.calls.find(
      ([sql]: [string]) =>
        sql.includes('event_type as event') && !sql.includes('MAX(created_at)'),
    );

    expect(previousCall).toBeDefined();
    const [previousSql, previousParams] = previousCall as [string, unknown[]];
    expect(previousSql).toContain('IS NOT DISTINCT FROM');
    expect(previousParams).toEqual([
      ProjectCode.WATER,
      expect.any(Date),
      expect.any(Date),
      'CTA_CLICK',
      '/',
    ]);
  });

  it('exports dashboard data as JSON and CSV', async () => {
    const json = await service.exportAnalytics({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_30_DAYS,
      format: 'json',
    });
    const csv = await service.exportAnalytics({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_30_DAYS,
    });

    expect(json.filename).toBe('analytics-water-30d.json');
    expect(json.contentType).toBe('application/json');
    expect(Buffer.isBuffer(json.data)).toBe(true);
    expect(csv.filename).toBe('analytics-water-30d.csv');
    expect(csv.contentType).toBe('text/csv');
    expect((csv.data as Buffer).toString()).toContain(
      '"Section","Metric","Value","Details"',
    );
  });

  it('returns zero language share when language events have no sessions', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('language as code, COUNT(DISTINCT session_hash)'))
        return Promise.resolve([{ code: 'EN', sessions: 0 }]);
      if (sql.includes('language as code'))
        return Promise.resolve([{ code: 'EN', sessions: 0, events: 1 }]);
      if (
        sql.includes('page_path as path') ||
        sql.includes('event_type as event') ||
        sql.includes('DATE_TRUNC') ||
        sql.includes('TO_CHAR(created_at') ||
        sql.includes('COUNT(*)::int as total')
      )
        return Promise.resolve([]);
      if (sql.includes('MAX(created_at)'))
        return Promise.resolve([{ last_event_at: undefined }]);
      if (sql.includes('COUNT(DISTINCT session_hash)'))
        return Promise.resolve([{ count: 0 }]);
      return Promise.resolve([{ count: 0 }]);
    });

    const result = await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_30_DAYS,
    });

    expect(result.overview.topLanguage.sharePercent).toBe(0);
    expect(result.languageUsage.languages[0].sharePercent).toBe(0);
  });

  it('quotes and neutralizes hostile page paths in CSV output', () => {
    const csv = (service as any).generateCsv({
      overview: {
        pageViews: { value: 0, changePercent: 0 },
        visitors: { value: 0, changePercent: 0 },
        ctaClicks: { value: 0, changePercent: 0 },
        topLanguage: { code: 'EN', name: 'English', sharePercent: 0 },
      },
      traffic: { points: [] },
      topPages: { pages: [] },
      topEvents: {
        events: [
          {
            event: 'CTA_CLICK',
            eventLabel: 'CTA Click',
            page: '=1+1,"quoted"\nnext',
            count: 1,
            changePercent: 0,
            lastSeenAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      languageUsage: { languages: [] },
      health: { status: 'active' },
    });

    expect(csv).toContain('\'=1+1,""quoted""\nnext');
    expect(csv).toContain('"\'=1+1,""quoted""\nnext"');
  });

  it('neutralizes formula markers hidden behind a leading tab or carriage return', () => {
    const csv = (service as any).generateCsv({
      overview: {
        pageViews: { value: 0, changePercent: 0 },
        visitors: { value: 0, changePercent: 0 },
        ctaClicks: { value: 0, changePercent: 0 },
        topLanguage: { code: 'EN', name: 'English', sharePercent: 0 },
      },
      traffic: { points: [] },
      topPages: { pages: [] },
      topEvents: {
        events: [
          {
            event: 'CTA_CLICK',
            eventLabel: 'CTA Click',
            page: '\t=HYPERLINK("https://evil.example")',
            count: 1,
            changePercent: 0,
            lastSeenAt: '2026-01-01T00:00:00.000Z',
          },
          {
            event: 'CTA_CLICK',
            eventLabel: 'CTA Click',
            page: '\r+cmd|"/c calc"!A1',
            count: 1,
            changePercent: 0,
            lastSeenAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      languageUsage: { languages: [] },
      health: { status: 'active' },
    });

    expect(csv).toContain('"\'\t=HYPERLINK(""https://evil.example"")"');
    expect(csv).toContain('"\'\r+cmd|""/c calc""!A1"');
  });

  it('supports explicit dashboard date bounds and an empty top language result', async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes('language as code, COUNT(DISTINCT session_hash)'))
        return Promise.resolve([]);
      if (sql.includes('language as code')) return Promise.resolve([]);
      if (
        sql.includes('page_path as path') ||
        sql.includes('event_type as event') ||
        sql.includes('COUNT(*)::int as total')
      )
        return Promise.resolve([]);
      if (sql.includes('DATE_TRUNC') || sql.includes('TO_CHAR(created_at'))
        return Promise.resolve([]);
      if (sql.includes('MAX(created_at)'))
        return Promise.resolve([{ last_event_at: undefined }]);
      return Promise.resolve([{ count: 0 }]);
    });

    const result = await service.getDashboard({
      project: ProjectCode.WATER,
      dateRange: AnalyticsDateRange.LAST_30_DAYS,
      fromDate: '2026-01-01T00:00:00Z',
      toDate: '2026-01-10T00:00:00Z',
    });

    expect(result.overview.topLanguage).toEqual({
      code: 'EN',
      name: 'English',
      sharePercent: 0,
    });
    expect(result.health.status).toBe('unavailable');
  });
});
