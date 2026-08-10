import { ProjectCode } from '../../../common/enums/project-code.enum';

export interface CreateAuditLogInput {
  actorUserId?: string | null;
  project?: ProjectCode | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}
