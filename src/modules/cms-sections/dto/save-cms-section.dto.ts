import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { CmsTranslationsPayloadDto } from './create-cms-section-with-translations.dto';
import { UpdateCmsSectionDto } from './update-cms-section.dto';

export class SaveCmsSectionDto {
  @ApiProperty({ type: UpdateCmsSectionDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateCmsSectionDto)
  section: UpdateCmsSectionDto;

  @ApiPropertyOptional({ type: CmsTranslationsPayloadDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CmsTranslationsPayloadDto)
  translations?: CmsTranslationsPayloadDto;
}
