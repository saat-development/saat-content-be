import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MediaAsset } from '../media/entities/media-asset.entity';
import { PublicMediaController } from  './public-media.controller';
import { PublicMediaService } from './public-media.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            MediaAsset,
        ]),
    ],
    controllers: [
        PublicMediaController,
    ],
    providers: [
        PublicMediaService,
    ],
})
export class PublicMediaModule {}