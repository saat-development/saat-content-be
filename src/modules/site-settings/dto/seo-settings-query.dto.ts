import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { LanguageCode } from '../../../common/enums/language-code.enum';

export class SeoSettingsQueryDto {
  @ApiProperty({ enum: LanguageCode })
  @IsEnum(LanguageCode)
  language: LanguageCode;
}
