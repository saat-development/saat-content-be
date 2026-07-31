import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { PublicSeoController } from './public-seo.controller';
import { PublicSeoService } from './public-seo.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([SeoSetting,]),
    ],

    controllers: [
        PublicSeoController,
    ],

    providers: [
        PublicSeoService,
    ],

    exports: [
        PublicSeoService,
    ],
})
export class PublicSeoModule {}