import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class AuditLogActorDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty()
  email: string;
}

export class AuditLogResponseDto {
  @ApiProperty()
  id: string;

  @ApiPropertyOptional({ nullable: true })
  actorUserId: string | null;

  @ApiPropertyOptional({ type: AuditLogActorDto, nullable: true })
  actor: AuditLogActorDto | null;

  @ApiPropertyOptional({ enum: ProjectCode, nullable: true })
  project: ProjectCode | null;

  @ApiProperty({ example: 'SECTION_UPDATED' })
  action: string;

  @ApiProperty({ example: 'CMS_SECTION' })
  entityType: string;

  @ApiPropertyOptional({ nullable: true })
  entityId: string | null;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  metadata: Record<string, unknown> | null;

  @ApiPropertyOptional({ nullable: true })
  ipAddress: string | null;

  @ApiPropertyOptional({ nullable: true })
  userAgent: string | null;

  @ApiProperty()
  createdAt: Date;
}

export class AuditLogPaginationMetaDto {
  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  total: number;

  @ApiProperty()
  totalPages: number;
}

export class PaginatedAuditLogsResponseDto {
  @ApiProperty({ type: [AuditLogResponseDto] })
  data: AuditLogResponseDto[];

  @ApiProperty({ type: AuditLogPaginationMetaDto })
  meta: AuditLogPaginationMetaDto;
}
