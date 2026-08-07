import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class SaatMenuSettingsResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: ProjectCode })
  project: ProjectCode;

  @ApiProperty()
  merchantId: string;

  @ApiProperty({
    example: '********',
    description:
      'Masked value. The real and encrypted API key are never returned.',
  })
  apiKeyMasked: string;

  @ApiProperty()
  hasApiKey: boolean;

  @ApiProperty()
  apiBaseUrl: string;

  @ApiPropertyOptional({ nullable: true })
  webhookUrl: string | null;

  @ApiPropertyOptional({ nullable: true })
  checkoutReturnUrl: string | null;

  @ApiProperty()
  isEnabled: boolean;

  @ApiProperty({ enum: ConnectionStatus })
  latestConnectionStatus: ConnectionStatus;

  @ApiPropertyOptional({ nullable: true })
  lastCheckedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  updatedBy: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
