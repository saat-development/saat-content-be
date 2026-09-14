import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';

function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function trimNullableText({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmedValue = value.trim();
  return trimmedValue === '' ? null : trimmedValue;
}

export class UpdateSaatMenuSettingsDto {
  @ApiPropertyOptional({ maxLength: 255 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  merchantId?: string;

  @ApiPropertyOptional({
    maxLength: 4096,
    description: 'Raw API key; masked in all responses and encrypted at rest',
  })
  // https-only: this URL receives the merchant's Bearer API key on every
  // catalog/checkout request, so http here would send it in the clear.
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  apiKey?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'HTTPS-only SaatMenu API base URL',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimText)
  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(1000)
  apiBaseUrl?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(1000)
  webhookUrl?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(1000)
  checkoutReturnUrl?: string | null;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isEnabled?: boolean;
}
