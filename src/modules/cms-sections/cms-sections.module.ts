import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CmsSectionsController } from './cms-sections.controller';
import { CmsService } from './cms-sections.service';
import { CmsTranslationsService } from './cms-translations.service';
import { CmsSection } from './entities/cms-section.entity';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';
import { CmsSectionVersion } from './entities/cms-section-version.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CmsSection,
      CmsSectionTranslation,
      CmsSectionVersion,
    ]),
  ],
  controllers: [CmsSectionsController],
  providers: [CmsService, CmsTranslationsService],
  exports: [CmsService],
})
export class CmsModule {}
