import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { AnalyticsEventType } from '../../../common/enums/analytics-event-type.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

export class IngestAnalyticsEventDto {
  @ApiProperty({ enum: ProjectCode, example: ProjectCode.WATER })
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @ApiProperty({
    enum: AnalyticsEventType,
    example: AnalyticsEventType.PAGE_VIEW,
  })
  @IsEnum(AnalyticsEventType)
  eventType: AnalyticsEventType;

  @ApiPropertyOptional({ example: '/products' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  pagePath?: string;

  @ApiPropertyOptional({ enum: LanguageCode, example: LanguageCode.EN })
  @IsOptional()
  @IsEnum(LanguageCode)
  language?: LanguageCode;

  @ApiPropertyOptional({ example: 'a1b2c3d4e5f6...' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionHash?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  metadata?: Record<string, unknown>;
}
