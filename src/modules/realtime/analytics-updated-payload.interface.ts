import { ProjectCode } from '../../common/enums/project-code.enum';
import { AnalyticsEventType } from '../../common/enums/analytics-event-type.enum';

export interface AnalyticsUpdatedPayload {
  project: ProjectCode;
  eventType: AnalyticsEventType;
  pagePath: string | null;
  createdAt: string;
}
