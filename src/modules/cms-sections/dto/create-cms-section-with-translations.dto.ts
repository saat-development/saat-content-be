import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, ValidateNested } from 'class-validator';
import { CreateCmsSectionDto } from './create-cms-section.dto';
import { UpsertCmsTranslationDto } from './upsert-cms-translation.dto';

export class CmsTranslationsPayloadDto {
  @ApiPropertyOptional({ type: UpsertCmsTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertCmsTranslationDto)
  EN?: UpsertCmsTranslationDto;

  @ApiPropertyOptional({ type: UpsertCmsTranslationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertCmsTranslationDto)
  KM?: UpsertCmsTranslationDto;
}

export class CreateCmsSectionWithTranslationsDto extends CreateCmsSectionDto {
  @ApiPropertyOptional({ type: CmsTranslationsPayloadDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CmsTranslationsPayloadDto)
  translations?: CmsTranslationsPayloadDto;
}
