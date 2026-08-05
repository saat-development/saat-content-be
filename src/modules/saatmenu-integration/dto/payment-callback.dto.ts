import { IsEnum, IsNotEmpty, IsOptional } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class PaymentCallbackDto {
  @IsEnum(ProjectCode)
  @IsNotEmpty()
  project!: ProjectCode;

  @IsOptional()
  data?: unknown;
}
