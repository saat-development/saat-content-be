import { ContentStatus } from '../../../common/enums/content-status.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';
import type { MediaAsset } from '../../media/entities/media-asset.entity';

export interface CmsSectionSnapshotTranslation {
  language: LanguageCode;
  title: string | null;
  subtitle: string | null;
  description: string | null;
  contentJson: Record<string, unknown>;
  buttonText: string | null;
  buttonUrl: string | null;
}

export interface CmsSectionSnapshot {
  section: {
    /** Optional for snapshots written before historical section identity was stored. */
    sectionKey?: string;
    sectionType: string;
    displayOrder: number;
    status: ContentStatus;
    primaryMediaId: string | null;
  };
  translations: CmsSectionSnapshotTranslation[];
}

export interface CmsSectionSnapshotWithResolvedMedia extends Omit<
  CmsSectionSnapshot,
  'section'
> {
  section: CmsSectionSnapshot['section'] & {
    primaryMedia: MediaAsset | null;
  };
}
