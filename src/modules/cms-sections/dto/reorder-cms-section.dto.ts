import { Type } from 'class-transformer';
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

export class ReorderCmsSectionItemDto {
  @IsUUID()
  id: string;

  @IsInt()
  @Min(0)
  displayOrder: number;
}

export class ReorderCmsSectionsDto {
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @IsString()
  @MaxLength(100)
  pageKey: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReorderCmsSectionItemDto)
  items: ReorderCmsSectionItemDto[];
}
