import type { Response } from 'express';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ThrottlerGuard } from '@nestjs/throttler';

import { ProjectCode } from '../../common/enums/project-code.enum';
import { AnalyticsDateRange } from './dto/get-analytics-dashboard-query.dto';
import {
  AnalyticsController,
  PublicAnalyticsController,
} from './analytics.controller';

describe('AnalyticsController', () => {
  it('delegates dashboard requests', async () => {
    const dashboard = { project: ProjectCode.WATER } as any;
    const service = {
      getDashboard: jest.fn().mockResolvedValue(dashboard),
    } as any;
    const controller = new AnalyticsController(service);

    await expect(
      controller.getDashboard({ project: ProjectCode.WATER }),
    ).resolves.toBe(dashboard);
    expect(service.getDashboard).toHaveBeenCalledWith({
      project: ProjectCode.WATER,
    });
  });

  it('sets download headers and sends exported data', async () => {
    const service = {
      exportAnalytics: jest.fn().mockResolvedValue({
        filename: 'analytics-water-30d.csv',
        contentType: 'text/csv',
        data: Buffer.from('report'),
      }),
    };
    const setHeader = jest.fn();
    const send = jest.fn();
    const response = { setHeader, send } as unknown as Response;

    await new AnalyticsController(service as any).exportAnalytics(
      {
        project: ProjectCode.WATER,
        dateRange: AnalyticsDateRange.LAST_30_DAYS,
      },
      response,
    );

    expect(setHeader).toHaveBeenNthCalledWith(1, 'Content-Type', 'text/csv');
    expect(setHeader).toHaveBeenNthCalledWith(
      2,
      'Content-Disposition',
      'attachment; filename="analytics-water-30d.csv"',
    );
    expect(send).toHaveBeenCalledWith(Buffer.from('report'));
  });
});

describe('PublicAnalyticsController', () => {
  it('returns health and delegates event ingestion', async () => {
    const service = {
      ingestEvent: jest.fn().mockResolvedValue({ success: true }),
    };
    const controller = new PublicAnalyticsController(service as any);

    expect(controller.healthCheck()).toEqual({
      status: 'ok',
      service: 'analytics',
    });
    await expect(controller.ingestEvent({} as any)).resolves.toEqual({
      success: true,
    });
    expect(service.ingestEvent).toHaveBeenCalledWith({});
  });

  it('rate-limits public event ingestion', () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { ingestEvent } = PublicAnalyticsController.prototype;
    const guards = Reflect.getMetadata(GUARDS_METADATA, ingestEvent);

    expect(guards).toContain(ThrottlerGuard);
  });
});
