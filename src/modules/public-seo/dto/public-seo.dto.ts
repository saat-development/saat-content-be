import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

export class PublicSeoDto {
    @IsEnum(ProjectCode)
    project!: ProjectCode;

    @IsString()
    @IsNotEmpty()
    pagePath!: string;

    @IsEnum(LanguageCode)
    language!: LanguageCode;

    slug!: string | null;
    metaTitle!: string | null;
    metaDescription!: string | null;
    openGraphTitle!: string |null;
    openGraphDescription!: string | null;
    openGraphImageUrl!: string | null;
    canonicalUrl!: string | null;
    robotsIndex!: boolean;
    robotsFollow!: boolean;
    includeInSitemap!: boolean;
}