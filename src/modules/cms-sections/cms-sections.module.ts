import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { RealtimeModule } from '../realtime/realtime.module';
import { CmsSectionsController } from './cms-sections.controller';
import { CmsTranslationsController } from './cms-translations.controller';
import { CmsVersionsController } from './cms-versions.controller';
import { CmsService } from './cms-sections.service';
import { CmsTranslationsService } from './cms-translations.service';
import { CmsVersionsService } from './cms-versions.service';
import { CmsSection } from './entities/cms-section.entity';
import { CmsSectionTranslation } from './entities/cms-section-translation.entity';
import { CmsSectionVersion } from './entities/cms-section-version.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CmsSection,
      CmsSectionTranslation,
      CmsSectionVersion,
      MediaAsset,
    ]),
    AuditLogsModule,
    RealtimeModule,
  ],
  controllers: [
    CmsSectionsController,
    CmsTranslationsController,
    CmsVersionsController,
  ],
  providers: [CmsService, CmsTranslationsService, CmsVersionsService],
  exports: [CmsService, CmsTranslationsService, CmsVersionsService],
})
export class CmsModule {}
