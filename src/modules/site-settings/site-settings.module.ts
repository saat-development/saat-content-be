import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SiteSettingsController } from './site-settings.controller';
import { SiteSettingsService } from './site-settings.service';
import { SiteSetting } from './entities/site-setting.entity';
import { SeoSetting } from './entities/seo-setting.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SiteSetting, SeoSetting])],
  controllers: [SiteSettingsController],
  providers: [SiteSettingsService],
})
export class SiteSettingsModule {}
