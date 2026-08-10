import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuditLogsService } from './audit-logs.service';
import { GetAuditLogsQueryDto } from './dto/get-audit-logs-query.dto';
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
}
