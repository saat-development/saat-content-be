import { Controller, Get, ParseEnumPipe, Query } from '@nestjs/common';
import { PublicSiteSettingsService } from './public-site-settings.service';
import { ProjectCode } from '../../common/enums/project-code.enum'; 

@Controller('public')
export class PublicSiteSettingsController {
    constructor(
        private readonly publicSiteSettingsService: PublicSiteSettingsService,
    ){}

    @Get('site-settings')
    getSiteSettings(
        @Query('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
    ) {
        return this.publicSiteSettingsService.getSiteSettings(project);
    }
}