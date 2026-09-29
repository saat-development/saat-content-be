import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CmsVersionsService } from './cms-versions.service';
import { GetCmsSectionVersionsQueryDto } from './dto/get-cms-section-versions-query.dto';
import { RollbackCmsSectionDto } from './dto/rollback-cms-section.dto';

type AuthenticatedUser = {
  id: string;
};

@ApiTags('Admin CMS Section Versions')
@ApiBearerAuth('access-token')
@Controller('admin/cms-sections/:id/versions')
@UseGuards(JwtAuthGuard)
export class CmsVersionsController {
  constructor(private readonly cmsVersionsService: CmsVersionsService) {}

  @Get()
  @ApiOperation({
    summary: "List a CMS section's version history, newest first",
  })
  findAll(
    @Param('id', ParseUUIDPipe) sectionId: string,
    @Query() query: GetCmsSectionVersionsQueryDto,
  ) {
    return this.cmsVersionsService.findAll(sectionId, query);
  }

  @Get(':versionId')
  @ApiOperation({
    summary: 'Get one version of a CMS section, including its full snapshot',
  })
  findOne(
    @Param('id', ParseUUIDPipe) sectionId: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    return this.cmsVersionsService.findOne(sectionId, versionId);
  }

  @Delete(':versionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Permanently delete a CMS section version' })
  remove(
    @Param('id', ParseUUIDPipe) sectionId: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsVersionsService.remove(sectionId, versionId, user.id);
  }

  @Post(':versionId/rollback')
  @ApiOperation({
    summary: 'Restore a CMS section (and its translations) to a prior version',
  })
  rollback(
    @Param('id', ParseUUIDPipe) sectionId: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: RollbackCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsVersionsService.rollback(sectionId, versionId, dto, user.id);
  }
}
