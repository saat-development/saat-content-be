import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CmsService } from './cms-sections.service';
import { CreateCmsSectionWithTranslationsDto } from './dto/create-cms-section-with-translations.dto';
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { SaveCmsSectionDto } from './dto/save-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

type AuthenticatedUser = {
  id: string;
};

@ApiTags('Admin CMS Sections')
@ApiBearerAuth('access-token')
@Controller('admin/cms-sections')
@UseGuards(JwtAuthGuard)
export class CmsSectionsController {
  constructor(private readonly cmsService: CmsService) {}

  @Get()
  @ApiOperation({
    summary: 'List and filter CMS sections by project, status, and page key',
  })
  findAll(@Query() query: GetCmsSectionsQueryDto) {
    return this.cmsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single CMS section with its translations' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cmsService.findOne(id);
  }

  @Post('with-translations')
  @ApiOperation({
    summary: 'Create a CMS section with translations in one save',
  })
  createWithTranslations(
    @Body() dto: CreateCmsSectionWithTranslationsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.createWithTranslations(dto, user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new CMS section in DRAFT status' })
  create(
    @Body() dto: CreateCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.create(dto, user.id);
  }

  // Keep this static route above PATCH :id.
  @Patch('reorder')
  @ApiOperation({
    summary: 'Reorder CMS sections within the same project and page',
  })
  reorder(
    @Body() dto: ReorderCmsSectionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.reorder(dto, user.id);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Change a section status (e.g. publish, hide, archive)',
  })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCmsSectionStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.updateStatus(id, dto, user.id);
  }

  @Patch(':id/save')
  @ApiOperation({ summary: 'Save a CMS section and translations atomically' })
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.save(id, dto, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update fields on an existing CMS section' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.update(id, dto, user.id);
  }
}
