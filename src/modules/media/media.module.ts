import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { MediaAsset } from './entities/media-asset.entity';
import { MediaController } from './media.controller';
import { MediaStorageService } from './media-storage.service';
import { MediaService } from './media.service';
import { MinioModule } from '../minio/minio.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([MediaAsset, CmsSection, SiteSetting, SeoSetting]),
    AuditLogsModule,
    MinioModule,
  ],
  controllers: [MediaController],
  providers: [MediaService, MediaStorageService],
  exports: [MediaStorageService],
})
export class MediaModule {}
