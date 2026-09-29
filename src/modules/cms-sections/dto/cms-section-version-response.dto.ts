import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditLogActorDto } from '../../audit-logs/dto/audit-log-response.dto';
import type { CmsSectionSnapshotWithResolvedMedia } from '../interfaces/cms-section-snapshot.interface';

export class CmsSectionVersionListItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  versionNumber: number;

  @ApiPropertyOptional({ type: AuditLogActorDto, nullable: true })
  creator: AuditLogActorDto | null;

  @ApiProperty()
  createdAt: Date;
}

export class CmsSectionVersionDetailDto extends CmsSectionVersionListItemDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Full restorable state of the section at this version — section fields (excluding identity) plus every language translation. section.primaryMedia is the resolved media asset for section.primaryMediaId (same shape the live section detail endpoint embeds), or null when there is nothing to resolve or the media row is gone entirely — resolved with withDeleted so a soft-deleted asset still renders here for historical accuracy.',
  })
  snapshot: CmsSectionSnapshotWithResolvedMedia;
}

export class CmsSectionVersionsPaginationMetaDto {
  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  total: number;

  @ApiProperty()
  totalPages: number;
}

export class PaginatedCmsSectionVersionsResponseDto {
  @ApiProperty({ type: [CmsSectionVersionListItemDto] })
  data: CmsSectionVersionListItemDto[];

  @ApiProperty({ type: CmsSectionVersionsPaginationMetaDto })
  meta: CmsSectionVersionsPaginationMetaDto;
}

export class RollbackCmsSectionResponseDto {
  @ApiProperty({
    description:
      "False on the no-op path (the target version is identical to the section's current content) — nothing was written.",
  })
  rolledBack: boolean;

  @ApiPropertyOptional({
    description: 'Present only on the no-op path.',
    example: 'no-change',
  })
  reason?: 'no-change';

  @ApiPropertyOptional({
    description:
      'The version number now holding the section\'s pre-rollback state ("undo the undo"). This is either a freshly created version, or an existing version whose content already matched and was reused instead of writing a duplicate — see preRollbackVersionReused. Absent on the no-op path.',
  })
  preRollbackVersionNumber?: number;

  @ApiPropertyOptional({
    description:
      'True when preRollbackVersionNumber refers to an existing version that already held this exact content (no new version was written); false when a new version was created. Absent on the no-op path.',
  })
  preRollbackVersionReused?: boolean;

  @ApiProperty({
    type: [String],
    description:
      'Non-blocking issues found while applying the rollback (e.g. a referenced media asset no longer being active). Populated on both the no-op and actual-change paths.',
  })
  warnings: string[];
}
