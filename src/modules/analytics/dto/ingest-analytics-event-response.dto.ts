import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class IngestAnalyticsEventResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiPropertyOptional({ example: 'Event recorded successfully' })
  message?: string;
}
