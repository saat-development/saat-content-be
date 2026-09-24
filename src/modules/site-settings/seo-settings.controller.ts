import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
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
import { SeoSettingsParamsDto } from './dto/seo-settings-params.dto';
import { SeoSettingsQueryDto } from './dto/seo-settings-query.dto';
import { UpdateSeoSettingsDto } from './dto/update-seo-settings.dto';
import { SeoSettingsService } from './seo-settings.service';

type AuthenicateUser = {
  id: string;
};

@ApiTags('Admin SEO Settings')
@ApiBearerAuth('access-token')
@Controller('admin/seo-settings')
@UseGuards(JwtAuthGuard)
export class SeoSettingsController {
  constructor(private readonly seoSettingsService: SeoSettingsService) {}

  @Get(':project/:pageKey')
  @ApiOperation({
    summary:
      'Get SEO settings for one project/page/language, to prefill the admin form',
  })
  @ApiParam({ name: 'project', enum: ProjectCode, example: ProjectCode.WATER })
  @ApiParam({ name: 'pageKey', example: 'home' })
  findOne(
    @Param() params: SeoSettingsParamsDto,
    @Query() query: SeoSettingsQueryDto,
  ) {
    return this.seoSettingsService.findOne(
      params.project,
      params.pageKey,
      query.language,
    );
  }

  @Patch(':project/:pageKey')
  @ApiOperation({
    summary:
      'Create or partially update SEO settings for one project/page/language',
  })
  @ApiParam({ name: 'project', enum: ProjectCode, example: ProjectCode.WATER })
  @ApiParam({ name: 'pageKey', example: 'home' })
  update(
    @Param() params: SeoSettingsParamsDto,
    @Query() query: SeoSettingsQueryDto,
    @Body() dto: UpdateSeoSettingsDto,
    @CurrentUser() user: AuthenicateUser,
  ) {
    return this.seoSettingsService.upsert(
      params.project,
      params.pageKey,
      query.language,
      dto,
      user.id,
    );
  }
}
