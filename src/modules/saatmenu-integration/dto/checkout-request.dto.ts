import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class CheckoutRequestDto {
  @IsEnum(ProjectCode)
  @IsNotEmpty()
  project!: ProjectCode;

  @IsString()
  @IsNotEmpty()
  productId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsEmail()
  customerEmail?: string;
}
