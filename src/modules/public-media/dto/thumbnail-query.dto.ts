import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
  Validate,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

const MAX_THUMBNAIL_PIXELS = 4_000_000;

@ValidatorConstraint({ name: 'thumbnailDimension', async: false })
class ThumbnailDimensionValidator implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as { w?: number; h?: number };
    const w = dto.w ?? 300;
    const h = dto.h ?? 300;
    return w * h <= MAX_THUMBNAIL_PIXELS;
  }

  defaultMessage(): string {
    return `Requested dimensions exceed maximum allowed pixels (${MAX_THUMBNAIL_PIXELS})`;
  }
}

export enum ThumbnailFit {
  COVER = 'cover',
  CONTAIN = 'contain',
  FILL = 'fill',
  INSIDE = 'inside',
}

export const THUMBNAIL_MAX_DIMENSION = 2048;

export class ThumbnailQueryDto {
  @ApiPropertyOptional({
    description: 'Thumbnail width in pixels',
    minimum: 1,
    maximum: THUMBNAIL_MAX_DIMENSION,
    example: 300,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(THUMBNAIL_MAX_DIMENSION)
  w?: number;

  @ApiPropertyOptional({
    description: 'Thumbnail height in pixels',
    minimum: 1,
    maximum: THUMBNAIL_MAX_DIMENSION,
    example: 300,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(THUMBNAIL_MAX_DIMENSION)
  h?: number;

  @ApiPropertyOptional({
    description: 'Resize fit mode',
    enum: ThumbnailFit,
    example: ThumbnailFit.INSIDE,
  })
  @IsOptional()
  @IsEnum(ThumbnailFit)
  fit?: ThumbnailFit;

  @Validate(ThumbnailDimensionValidator)
  private readonly _dimensionValidation?: { w?: number; h?: number };
}
