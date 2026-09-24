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
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { UpdateSiteSettingDto } from './dto/update-site-settings.dto';
import { SiteSettingsService } from './site-settings.service';

type AuthenicateUser = {
  id: string;
};

@ApiTags('Admin Site Setting')
@ApiBearerAuth('access-token')
@Controller('admin/site-settings')
@UseGuards(JwtAuthGuard)
export class SiteSettingsController {
  constructor(private readonly siteSettingService: SiteSettingsService) {}

  @Get(':project')
  @ApiOperation({ summary: 'Get site setting for one project' })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  findOne(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
  ) {
    return this.siteSettingService.findOne(project);
  }

  @Patch(':project')
  @ApiOperation({ summary: 'Create or partially update site settings' })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  update(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
    @Body() dto: UpdateSiteSettingDto,
    @CurrentUser()
    user: AuthenicateUser,
  ) {
    return this.siteSettingService.update(project, dto, user.id);
  }
}
