import{
    Injectable,
    NotFoundException,
} from '@nestjs/common';
 
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SiteSetting } from '../site-settings/entities/site-setting.entity';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicSiteSettingsDto } from './dto/public-site-settings.dto';

@Injectable()
export class PublicSiteSettingsService {
    constructor(
        @InjectRepository(SiteSetting)
        private readonly siteSettingRepository: Repository<SiteSetting>,
    ) {}

    async getSiteSettings(project: ProjectCode): Promise<PublicSiteSettingsDto> {
        const setting = await this.siteSettingRepository.findOne({
            where: {
                project,
            },
            relations: {
                logoMedia: true,
                faviconMedia: true,
            },
        });
        if (!setting) {
            throw new NotFoundException('Site settings not found');
        }

        return new PublicSiteSettingsDto(setting);
    }
}