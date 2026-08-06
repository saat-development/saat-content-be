import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';

export class IntegrationLogQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by project',
    enum: ProjectCode,
    example: ProjectCode.WATER,
  })
  @IsOptional()
  @IsEnum(ProjectCode)
  project?: ProjectCode;

  @ApiPropertyOptional({
    description: 'Filter by integration result',
    enum: IntegrationResult,
    example: IntegrationResult.SUCCESS,
  })
  @IsOptional()
  @IsEnum(IntegrationResult)
  result?: IntegrationResult;

  @ApiPropertyOptional({
    description: 'Filter by connection status',
    enum: ConnectionStatus,
    example: ConnectionStatus.CONNECTED,
  })
  @IsOptional()
  @IsEnum(ConnectionStatus)
  connectionStatus?: ConnectionStatus;

  @ApiPropertyOptional({
    description: 'Filter by operation name',
    example: 'GET_PRODUCTS',
  })
  @IsOptional()
  @IsString()
  operation?: string;

  @ApiPropertyOptional({
    description: 'Filter by HTTP status code',
    example: 200,
    minimum: 100,
    maximum: 599,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(599)
  httpStatus?: number;

  @ApiPropertyOptional({
    description: 'Page number',
    example: 1,
    default: 1,
    minimum: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of records per page',
    example: 20,
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 20;
}
