import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { MediaProject } from '../../../common/enums/media-project.enum';

function trimOptionalText({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmedValue = value.trim();

  return trimmedValue || undefined;
}

export class CreateMediaDto {
  @ApiPropertyOptional({ enum: MediaProject })
  @IsOptional()
  @IsEnum(MediaProject)
  project?: MediaProject;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimOptionalText)
  @IsString()
  @MaxLength(500)
  altText?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trimOptionalText)
  @IsString()
  @MaxLength(2000)
  caption?: string;
}
