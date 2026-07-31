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
import { CreateCmsSectionDto } from './dto/create-cms-section.dto';
import { GetCmsSectionsQueryDto } from './dto/get-cms-sections-query.dto';
import { ReorderCmsSectionsDto } from './dto/reorder-cms-section.dto';
import { UpdateCmsSectionStatusDto } from './dto/update-cms-section-status.dto';
import { UpdateCmsSectionDto } from './dto/update-cms-section.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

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
  findAll(@Query() query: GetCmsSectionsQueryDto) {
    return this.cmsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.cmsService.findOne(id);
  }

  @Post()
  create(
    @Body() dto: CreateCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.create(dto, user.id);
  }

  // Keep this static route above PATCH :id.
  @Patch('reorder')
  reorder(
    @Body() dto: ReorderCmsSectionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.reorder(dto, user.id);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCmsSectionStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.updateStatus(id, dto, user.id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCmsSectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsService.update(id, dto, user.id);
  }
}
