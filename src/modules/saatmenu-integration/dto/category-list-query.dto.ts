import { IsEnum } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class CategoryListQueryDto {
  @IsEnum(ProjectCode)
  project!: ProjectCode;
}
