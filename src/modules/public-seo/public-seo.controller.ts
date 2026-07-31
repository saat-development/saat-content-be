import {
    Controller,
    Get,
    Query,
} from '@nestjs/common';
import { PublicSeoService } from './public-seo.service';
import { PublicSeoQueryDto } from './dto/public-seo-query.dto';

@Controller('public/seo')
export class PublicSeoController {
    constructor(
        private readonly publicSeoService: PublicSeoService,
    ) {}

    @Get()
    getSeo(
        @Query() query: PublicSeoQueryDto,
    ) {
        return this.publicSeoService.getSeo(
            query.project,
            query.path,
            query.lang,
        );
    }
}