import { IsIn } from 'class-validator';
import { ContentStatus } from '../../../common/enums/content-status.enum';

const ALLOWED_STATUSES = [
  ContentStatus.DRAFT,
  ContentStatus.HIDDEN,
  ContentStatus.ARCHIVED,
];

export class UpdateCmsSectionStatusDto {
  @IsIn(ALLOWED_STATUSES, {
    message: 'status must be DRAFT, HIDDEN, or ARCHIVED',
  })
  status: ContentStatus;
}
