import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { MediaAsset } from './entities/media-asset.entity';
import { MediaController } from './media.controller';
import { MediaStorageService } from './media-storage.service';
import { MediaService } from './media.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([MediaAsset, CmsSection, SiteSetting, SeoSetting]),
  ],

  controllers: [MediaController],
  providers: [MediaService, MediaStorageService],
  exports: [MediaStorageService],
})
export class MediaModule {}
