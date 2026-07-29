import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { PublicMediaService } from './public-media.service';

@Controller('public/media')
export class PublicMediaController {
    constructor(
        private readonly publicMediaService: PublicMediaService,
    ) {}

    @Get()
    getAllMedia() {
        return this.publicMediaService.getAllMedia();
    }

    @Get(':id')
    getMediaById(@Param('id', ParseUUIDPipe) id: string) {
        return this.publicMediaService.getMediaById(id);
    }
}