import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ContentStatus } from '../../../common/enums/content-status.enum';

const ALLOWED_STATUSES = [
  ContentStatus.DRAFT,
  ContentStatus.PUBLISHED,
  ContentStatus.HIDDEN,
  ContentStatus.ARCHIVED,
];

export class UpdateCmsSectionStatusDto {
  @ApiProperty({ enum: ALLOWED_STATUSES })
  @IsIn(ALLOWED_STATUSES, {
    message: 'status must be DRAFT, PUBLISHED, HIDDEN, or ARCHIVED',
  })
  status: ContentStatus;
}
