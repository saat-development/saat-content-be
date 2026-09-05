import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { IngestAnalyticsEventDto } from './dto/ingest-analytics-event.dto';
import { AnalyticsExportQueryDto } from './dto/analytics-export.dto';
import { GetAnalyticsDashboardQueryDto } from './dto/get-analytics-dashboard-query.dto';
import { AnalyticsDashboardResponseDto } from './dto/analytics-dashboard-response.dto';
import { IngestAnalyticsEventResponseDto } from './dto/ingest-analytics-event-response.dto';
import { AnalyticsService } from './analytics.service';

@ApiTags('Admin Analytics')
@ApiBearerAuth('access-token')
@Controller('admin/analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Get analytics dashboard overview' })
  getDashboard(
    @Query() query: GetAnalyticsDashboardQueryDto,
  ): Promise<AnalyticsDashboardResponseDto> {
    return this.analyticsService.getDashboard(query);
  }

  @Get('export')
  @ApiOperation({ summary: 'Export analytics data' })
  async exportAnalytics(
    @Query() query: AnalyticsExportQueryDto,
    @Res() response: Response,
  ): Promise<void> {
    const { filename, contentType, data } =
      await this.analyticsService.exportAnalytics(query);

    response.setHeader('Content-Type', contentType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    response.send(data);
  }
}

@ApiTags('Public Analytics')
@Controller('public/analytics')
export class PublicAnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('health')
  @ApiOperation({
    summary: 'Health check for public analytics ingestion service',
  })
  healthCheck(): { status: string; service: string } {
    return { status: 'ok', service: 'analytics' };
  }

  @Post('events')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ingest analytics event from public website' })
  async ingestEvent(
    @Body() dto: IngestAnalyticsEventDto,
  ): Promise<IngestAnalyticsEventResponseDto> {
    return this.analyticsService.ingestEvent(dto);
  }
}
