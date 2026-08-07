import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SaatMenuSettingsResponseDto } from './dto/saatmenu-settings-response.dto';
import { UpdateSaatMenuSettingsDto } from './dto/update-saatmenu-settings.dto';
import { SaatmenuSettingsService } from './saatmenu-settings.service';

type AuthenticatedUser = {
  id: string;
};

@ApiTags('Admin SaatMenu Settings')
@ApiBearerAuth('access-token')
@Controller('admin/saatmenu-settings')
@UseGuards(JwtAuthGuard)
export class SaatmenuSettingsController {
  constructor(
    private readonly saatmenuSettingsService: SaatmenuSettingsService,
  ) {}

  @Get(':project')
  @ApiOperation({ summary: 'Get masked SaatMenu settings for one project' })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  @ApiOkResponse({ type: SaatMenuSettingsResponseDto })
  findOne(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
  ): Promise<SaatMenuSettingsResponseDto> {
    return this.saatmenuSettingsService.findOne(project);
  }

  @Patch(':project')
  @ApiOperation({ summary: 'Create or partially update SaatMenu settings' })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  @ApiOkResponse({ type: SaatMenuSettingsResponseDto })
  update(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
    @Body() dto: UpdateSaatMenuSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SaatMenuSettingsResponseDto> {
    return this.saatmenuSettingsService.update(project, dto, user.id);
  }
}
