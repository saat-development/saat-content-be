import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CmsTranslationsService } from './cms-translations.service';
import { UpsertCmsTranslationDto } from './dto/upsert-cms-translation.dto';

type AuthenticatedUser = {
  id: string;
};

@ApiTags('Admin CMS Translations')
@ApiBearerAuth('access-token')
@Controller('admin/cms-sections/:sectionId/translations')
@UseGuards(JwtAuthGuard)
export class CmsTranslationsController {
  constructor(
    private readonly cmsTranslationsService: CmsTranslationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all language translations for a section' })
  findAll(@Param('sectionId', ParseUUIDPipe) sectionId: string) {
    return this.cmsTranslationsService.findAll(sectionId);
  }

  @Get(':language')
  @ApiOperation({ summary: 'Get a single language translation for a section' })
  findOne(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Param('language', new ParseEnumPipe(LanguageCode))
    language: LanguageCode,
  ) {
    return this.cmsTranslationsService.findOne(sectionId, language);
  }

  @Put(':language')
  @ApiOperation({
    summary: 'Create or update a language translation for a section',
  })
  upsert(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Param('language', new ParseEnumPipe(LanguageCode))
    language: LanguageCode,
    @Body() dto: UpsertCmsTranslationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsTranslationsService.upsert(
      sectionId,
      language,
      dto,
      user.id,
    );
  }

  @Delete(':language')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a language translation for a section' })
  remove(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Param('language', new ParseEnumPipe(LanguageCode))
    language: LanguageCode,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cmsTranslationsService.remove(sectionId, language, user.id);
  }
}
