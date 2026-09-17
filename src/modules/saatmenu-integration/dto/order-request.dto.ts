import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class OrderRequestDto {
  @IsEnum(ProjectCode)
  @IsNotEmpty()
  project!: ProjectCode;

  @IsString()
  @IsNotEmpty()
  productId!: string;

  /** Selected variant, from ProductDetailsDto.variants[].id. Optional: omitted callers get the legacy cheapest-active-variant auto-selection. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  productVariantId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @IsString()
  @IsNotEmpty()
  customerName!: string;

  @IsString()
  @IsNotEmpty()
  customerPhone!: string;

  /**
   * Caller-supplied, stable per logical order attempt — the caller must
   * generate this once and resend the SAME value on every retry (timeout,
   * lost response, etc.) of that same order so SaatMenu's own idempotency
   * on this key prevents a retry from committing a duplicate order.
   */
  @IsUUID('4')
  idempotencyKey!: string;
}
