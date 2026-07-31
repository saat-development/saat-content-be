import {
    Injectable,
    NotFoundException,
}from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { PublicSeoDto } from './dto/public-seo.dto';

@Injectable()
export class PublicSeoService {
    constructor(
        @InjectRepository(SeoSetting)
        private readonly seoRepository: Repository<SeoSetting>,
    ){}

    async getSeo(
        project: ProjectCode,
        path: string,
        lang: LanguageCode,
    ): Promise<PublicSeoDto> {

        const seo = await this.seoRepository.findOne({
            where: {
                project,
                pagePath: path,
                language: lang,
            },
            relations: {
                openGraphImage: true,
            },
        });

        if (!seo) {
            throw new NotFoundException(
                'SEO metadata not found',
            );
        }

        return {
            project: seo.project,
            pagePath: seo.pagePath,
            language: seo.language,
            slug: seo.slug,
            metaTitle: seo.metaTitle,
            metaDescription: seo.metaDescription,
            openGraphTitle: seo.openGraphTitle,
            openGraphDescription: seo.openGraphDescription,
            openGraphImageUrl: seo.openGraphImage?.publicUrl ?? null,
            canonicalUrl: seo.canonicalUrl,
            robotsIndex: seo.robotsIndex,
            robotsFollow: seo.robotsFollow,
            includeInSitemap: seo.includeInSitemap,
        };
        
    }
}
