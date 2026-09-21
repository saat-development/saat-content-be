import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { normalizePageKey } from '../config/cms-section-registry';

export class CreateCmsSectionDto {
  @ApiProperty({ enum: ProjectCode })
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @ApiProperty({ maxLength: 100, example: 'Home' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizePageKey(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  pageKey: string;

  @ApiProperty({ maxLength: 100, example: 'hero-banner' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sectionKey: string;

  @ApiProperty({ maxLength: 100, example: 'hero' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sectionType: string;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Media asset used as the primary image',
  })
  @IsOptional()
  @IsUUID()
  primaryMediaId?: string;
}
