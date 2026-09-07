import {
  Controller,
  Param,
  ParseEnumPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { ProjectCode } from '../../common/enums/project-code.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { HealthResponseDto } from '../integration-monitoring/dto/health-response.dto';
import { ConnectionTestService } from './services/connection-test.service';

@ApiTags('Admin SaatMenu Integration')
@ApiBearerAuth('access-token')
@Controller('admin/saatmenu-integration')
@UseGuards(JwtAuthGuard)
export class AdminSaatmenuIntegrationController {
  constructor(private readonly connectionTestService: ConnectionTestService) {}

  @Post(':project/test-connection')
  @ApiOperation({
    summary:
      'Run a real, project-scoped probe against the configured SaatMenu API',
  })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  @ApiOkResponse({ type: HealthResponseDto })
  testConnection(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
  ): Promise<HealthResponseDto> {
    return this.connectionTestService.testConnection(project);
  }
}
