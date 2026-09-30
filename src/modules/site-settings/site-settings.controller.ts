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
import { SiteSetting } from './entities/site-setting.entity';
import { SiteSettingsService } from './site-settings.service';

type AuthenicateUser = {
  id: string;
};

/**
 * Adds a `footerText` field (mapped from `footerTextEn`) to the admin
 * GET/PATCH response, so admin clients built before the EN/KM split keep
 * reading a value into their existing footer field during the deprecation
 * window. That field itself is deprecated — new clients should read
 * `footerTextEn`/`footerTextKm` instead.
 */
function withLegacyFooterText(
  setting: SiteSetting,
): SiteSetting & { footerText: string | null } {
  return { ...setting, footerText: setting.footerTextEn };
}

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
  async findOne(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
  ) {
    return withLegacyFooterText(await this.siteSettingService.findOne(project));
  }

  @Patch(':project')
  @ApiOperation({ summary: 'Create or partially update site settings' })
  @ApiParam({
    name: 'project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  async update(
    @Param('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
    @Body() dto: UpdateSiteSettingDto,
    @CurrentUser()
    user: AuthenicateUser,
  ) {
    return withLegacyFooterText(
      await this.siteSettingService.update(project, dto, user.id),
    );
  }
}
