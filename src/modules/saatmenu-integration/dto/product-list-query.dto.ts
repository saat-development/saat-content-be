import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class ProductListQueryDto {
  @IsEnum(ProjectCode)
  project!: ProjectCode;

  @IsOptional()
  @IsString()
  search?: string;

  /** Category id (see GET /categories), not the display name — two categories may share a name. */
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
