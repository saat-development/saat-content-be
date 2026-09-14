import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthResponseDto } from './dto/health-response.dto';
import { IntegrationMonitoringService } from './integration-monitoring.service';
import { IntegrationLogQueryDto } from './dto/integration-log-query.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('Integration Monitoring')
@Controller('integration-monitoring')
export class IntegrationMonitoringController {
  constructor(
    private readonly integrationMonitoringService: IntegrationMonitoringService,
  ) {}

  @Get('health')
  @ApiOperation({
    summary: 'Public health check for SaatMenu integration status',
  })
  @ApiResponse({
    status: 200,
    type: HealthResponseDto,
  })
  getHealth(): HealthResponseDto {
    return this.integrationMonitoringService.getHealth();
  }

  @ApiBearerAuth('access-token')
  @UseGuards(JwtAuthGuard)
  @Get('logs')
  @ApiOperation({
    summary: 'Query SaatMenu integration logs, filterable by project',
  })
  @ApiResponse({
    status: 200,
  })
  getLogs(@Query() query: IntegrationLogQueryDto) {
    return this.integrationMonitoringService.getLogs(query);
  }
}
