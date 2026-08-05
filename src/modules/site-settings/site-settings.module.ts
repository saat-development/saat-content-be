import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SiteSettingsController } from './site-settings.controller';
import { SiteSettingsService } from './site-settings.service';
import { SiteSetting } from './entities/site-setting.entity';
import { SeoSetting } from './entities/seo-setting.entity';
import { MediaAsset } from '../media/entities/media-asset.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SiteSetting, SeoSetting, MediaAsset])],
  controllers: [SiteSettingsController],
  providers: [SiteSettingsService],
  exports: [SiteSettingsService],
})
export class SiteSettingsModule {}
