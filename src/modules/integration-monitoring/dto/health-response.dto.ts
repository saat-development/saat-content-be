import { ApiProperty } from '@nestjs/swagger';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';

export class HealthResponseDto {
  @ApiProperty({
    description: 'Current integration connection status',
    enum: ConnectionStatus,
    example: ConnectionStatus.CONNECTED,
  })
  status: ConnectionStatus;

  @ApiProperty({
    description: 'External service provider name',
    example: 'SaatMenu Integration',
  })
  provider: string;

  @ApiProperty({
    description: 'Time when health check was performed',
    example: '2026-08-05T09:30:00Z',
  })
  lastChecked: Date;

  @ApiProperty({
    description: 'Response time in milliseconds',
    example: 120,
    required: false,
  })
  responseTimeMs?: number;

  @ApiProperty({
    description: 'Additional health message',
    example: 'SaatMenu integration is available',
    required: false,
  })
  message?: string;
}
