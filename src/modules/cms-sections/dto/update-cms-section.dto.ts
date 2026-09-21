import { ApiPropertyOptional } from '@nestjs/swagger';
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
  ValidateIf,
} from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { normalizePageKey } from '../config/cms-section-registry';

export class UpdateCmsSectionDto {
  @ApiPropertyOptional({ enum: ProjectCode })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ProjectCode)
  project?: ProjectCode;

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizePageKey(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  pageKey?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sectionKey?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sectionType?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Media asset used as the primary image; pass null to clear it',
  })
  // Nullable: an explicit null clears the current primary media.
  @IsOptional()
  @IsUUID()
  primaryMediaId?: string | null;
}
