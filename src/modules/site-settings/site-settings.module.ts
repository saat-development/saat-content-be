import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { SeoSetting } from './entities/seo-setting.entity';
import { SiteSetting } from './entities/site-setting.entity';
import { SeoSettingsController } from './seo-settings.controller';
import { SeoSettingsService } from './seo-settings.service';
import { SiteSettingsController } from './site-settings.controller';
import { SiteSettingsService } from './site-settings.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SiteSetting, SeoSetting, MediaAsset]),
    AuditLogsModule,
  ],
  controllers: [SiteSettingsController, SeoSettingsController],
  providers: [SiteSettingsService, SeoSettingsService],
  exports: [SiteSettingsService, SeoSettingsService],
})
export class SiteSettingsModule {}
