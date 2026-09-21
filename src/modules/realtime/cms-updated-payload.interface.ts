import { ProjectCode } from '../../common/enums/project-code.enum';
import { CmsUpdateAction } from './cms-update-action.enum';

export interface CmsUpdatedPayload {
  project: ProjectCode;
  /** Omitted for events that affect more than one section (e.g. reorder). */
  sectionId?: string;
  action: CmsUpdateAction;
}
