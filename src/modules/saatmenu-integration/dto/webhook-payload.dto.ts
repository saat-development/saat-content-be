import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsObject, IsString } from 'class-validator';

import { ProjectCode } from '../../../common/enums/project-code.enum';

export class WebhookPayloadDto {
  @ApiProperty({
    enum: ProjectCode,
    example: 'WATER',
  })
  @IsEnum(ProjectCode)
  project!: ProjectCode;

  @ApiProperty({
    example: 'PAYMENT_SUCCESS',
  })
  @IsString()
  event!: string;

  @ApiProperty({
    example: {
      transactionId: 'MOCK_TRANSACTION_001',
      productId: 'PRODUCT_001',
      status: 'SUCCESS',
    },
  })
  @IsObject()
  data!: Record<string, unknown>;
}
