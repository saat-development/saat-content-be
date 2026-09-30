import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { LanguageCode } from '../../../common/enums/language-code.enum';

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}
function trimNullableText({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmedValue = value.trim();
  return trimmedValue === '' ? null : trimmedValue;
}
export class UpdateSiteSettingDto {
  @ApiPropertyOptional({ maxLength: 255 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  brandName?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  logoMediaId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  faviconMediaId?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(100)
  contactPhone?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  addressText?: string | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  socialLinks?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: LanguageCode })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(LanguageCode)
  defaultLanguage?: LanguageCode;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  footerTextEn?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  footerTextKm?: string | null;

  /**
   * @deprecated Use `footerTextEn` instead. Accepted so admin clients built
   * before the EN/KM split still work; the service maps it onto
   * `footerTextEn` and rejects the request if `footerTextEn` is also
   * supplied with a different value, since the two would conflict.
   */
  @ApiPropertyOptional({ maxLength: 2000, nullable: true, deprecated: true })
  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  footerText?: string | null;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  maintenanceMode?: boolean;
}
