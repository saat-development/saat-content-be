import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

export class PublicSeoQueryDto {
    @IsEnum(ProjectCode)
    project: ProjectCode;

    @IsString()
    @IsNotEmpty()
    path: string;

    @IsEnum(LanguageCode)
    lang: LanguageCode;
}