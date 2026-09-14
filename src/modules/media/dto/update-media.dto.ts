import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, MaxLength, ValidateIf } from 'class-validator';
import { MediaProject } from '../../../common/enums/media-project.enum';

function trimNullableText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateMediaDto {
  @ApiPropertyOptional({ enum: MediaProject })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(MediaProject)
  project?: MediaProject;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(500)
  altText?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  caption?: string | null;
}
