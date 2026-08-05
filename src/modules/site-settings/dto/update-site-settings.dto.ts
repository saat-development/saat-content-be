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
import { LanguageCode } from 'src/common/enums/language-code.enum';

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
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  brandName?: string;

  @IsOptional()
  @IsUUID()
  logoMediaId?: string | null;

  @IsOptional()
  @IsUUID()
  faviconMediaId?: string | null;

  @IsOptional()
  @Transform(trimNullableText)
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string | null;

  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(100)
  contactPhone?: string | null;

  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  addressText?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  socialLinks?: Record<string, unknown>;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(LanguageCode)
  defaultLanguage?: LanguageCode;

  @IsOptional()
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  footerText?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  maintenanceMode?: boolean;
}
