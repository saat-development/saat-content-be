import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsObject,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpsertCmsTranslationDto {
  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string | null;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  subtitle?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  description?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'Structured section content, shape depends on sectionType',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  contentJson?: Record<string, unknown>;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  buttonText?: string | null;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  buttonUrl?: string | null;
}
