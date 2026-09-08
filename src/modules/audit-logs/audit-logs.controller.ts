import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuditLogsService } from './audit-logs.service';
import { GetAuditLogsQueryDto } from './dto/get-audit-logs-query.dto';
import { ExportAuditLogsQueryDto } from './dto/export-audit-logs-query.dto';
import { PaginatedAuditLogsResponseDto } from './dto/audit-log-response.dto';

@ApiTags('Admin Audit Logs')
@ApiBearerAuth('access-token')
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard)
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @ApiOperation({ summary: 'Search and filter admin activity logs' })
  @ApiOkResponse({ type: PaginatedAuditLogsResponseDto })
  findAll(@Query() query: GetAuditLogsQueryDto) {
    return this.auditLogsService.findAll(query);
  }

  @Get('export')
  @ApiOperation({ summary: 'Export filtered admin activity logs as CSV' })
  async exportLogs(
    @Query() query: ExportAuditLogsQueryDto,
    @Res() response: Response,
  ): Promise<void> {
    const { filename, contentType, data } =
      await this.auditLogsService.exportCsv(query);

    response.setHeader('Content-Type', contentType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    response.send(data);
  }
}
