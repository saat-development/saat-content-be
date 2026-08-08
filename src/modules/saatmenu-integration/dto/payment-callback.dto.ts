import { IsEnum, IsNotEmpty, IsOptional } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { ApiPropertyOptional } from '@nestjs/swagger';
export class PaymentCallbackDto {
  @IsEnum(ProjectCode)
  @IsNotEmpty()
  project!: ProjectCode;

  @ApiPropertyOptional({
    example: {
      status: 'SUCCESS',
      referenceId: 'MOCK_REFERENCE_001',
      transactionId: 'MOCK_TRANSACTION_001',
    },
  })
  @IsOptional()
  data?: Record<string, unknown>;
}
