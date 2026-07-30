import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { PublicSiteSettingsController } from './public-site-settings.controller';
import { PublicSiteSettingsService } from './public-site-settings.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([SiteSetting]),
    ],
    controllers: [PublicSiteSettingsController],
    providers: [PublicSiteSettingsService],
    exports: [PublicSiteSettingsService],
})
export class PublicSiteSettingsModule {}