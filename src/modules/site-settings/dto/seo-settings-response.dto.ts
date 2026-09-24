import { ProjectCode } from '../../../common/enums/project-code.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

export class SeoSettingsResponseDto {
  /** null when no row has been saved yet for this project/pagePath/language. */
  id!: string | null;
  project!: ProjectCode;
  pagePath!: string;
  language!: LanguageCode;
  slug!: string | null;
  metaTitle!: string | null;
  metaDescription!: string | null;
  openGraphTitle!: string | null;
  openGraphDescription!: string | null;
  openGraphImageId!: string | null;
  openGraphImageUrl!: string | null;
  canonicalUrl!: string | null;
  robotsIndex!: boolean;
  robotsFollow!: boolean;
  includeInSitemap!: boolean;
  updatedBy!: string | null;
  createdAt!: Date | null;
  updatedAt!: Date | null;
}
