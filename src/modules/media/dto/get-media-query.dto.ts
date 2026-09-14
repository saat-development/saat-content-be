import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MediaProject } from '../../../common/enums/media-project.enum';
import { MediaType } from '../../../common/enums/media-type.enum';

export enum MediaUsageFilter {
  ALL = 'all',
  IN_USE = 'inUse',
  UNUSED = 'unused',
}

function trimOptionalSearch({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmedValue = value.trim();

  return trimmedValue || undefined;
}

export class GetMediaQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({ enum: MediaProject })
  @IsOptional()
  @IsEnum(MediaProject)
  project?: MediaProject;

  @ApiPropertyOptional({ enum: MediaType })
  @IsOptional()
  @IsEnum(MediaType)
  mediaType?: MediaType;

  @ApiPropertyOptional({ enum: MediaUsageFilter })
  @IsOptional()
  @IsEnum(MediaUsageFilter)
  usage?: MediaUsageFilter;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @Transform(trimOptionalSearch)
  @IsString()
  @MaxLength(255)
  search?: string;
}

export type MediaUsageFilterValue = 'all' | 'inUse' | 'unused';
