import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { normalizePageKey } from '../config/cms-section-registry';

export class ReorderCmsSectionItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder: number;
}

export class ReorderCmsSectionsDto {
  @ApiProperty({ enum: ProjectCode })
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @ApiProperty({ maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizePageKey(value) : value,
  )
  @IsString()
  @MaxLength(100)
  pageKey: string;

  @ApiProperty({ type: [ReorderCmsSectionItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReorderCmsSectionItemDto)
  items: ReorderCmsSectionItemDto[];
}
