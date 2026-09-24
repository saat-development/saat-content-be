import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { resolveCanonicalSectionKey } from '../cms-sections/config/cms-section-registry';
import { ContentStatus } from '../../common/enums/content-status.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicContentDto } from './dto/public-content.dto';

@Injectable()
export class PublicContentService {
  constructor(
    @InjectRepository(CmsSection)
    private readonly cmsSectionRepository: Repository<CmsSection>,
  ) {}

  async getAllContent(project: ProjectCode): Promise<PublicContentDto[]> {
    const now = new Date();

    const sections = await this.cmsSectionRepository
      .createQueryBuilder('section')

      .leftJoinAndSelect('section.translations', 'translations')

      .select([
        'section.id',
        'section.project',
        'section.pageKey',
        'section.sectionKey',
        'section.sectionType',
        'section.displayOrder',
        'section.primaryMediaId',
        'section.publishAt',
        'section.unpublishAt',

        'translations.language',
        'translations.title',
        'translations.subtitle',
        'translations.description',
        'translations.contentJson',
        'translations.buttonText',
        'translations.buttonUrl',
      ])

      // only get selected project
      .where('section.project = :project', {
        project,
      })

      // only published content
      .andWhere('section.status = :status', {
        status: ContentStatus.PUBLISHED,
      })

      // publish schedule
      .andWhere('(section.publishAt IS NULL OR section.publishAt <= :now)', {
        now,
      })

      // unpublish schedule
      .andWhere('(section.unpublishAt IS NULL OR section.unpublishAt > :now)', {
        now,
      })

      .orderBy('section.displayOrder', 'ASC')

      .addOrderBy('translations.language', 'ASC')

      .getMany();

    return sections.map((section) => ({
      id: section.id,

      project: section.project,

      pageKey: section.pageKey,

      // A WATER row saved under an old (pre-rename) sectionKey is a
      // recognized alias of its new-key counterpart — resolve it here so
      // saatwater-fe's key-based lookup (which only knows the new keys)
      // still finds it, even before a given environment's data migration
      // has run (RenameWaterHomeSectionKeys / RenameRemainingWaterSectionKeys).
      // Scoped to WATER only, AND to the alias's own intended pageKey
      // (resolveCanonicalSectionKey no-ops otherwise) — an uncurated-page
      // section that happens to share the same raw key string (e.g. a
      // "Products" section keyed "FAQ") must never be rewritten into the
      // curated page's slot. This is a read-only compatibility shim and
      // must never affect what gets persisted on writes.
      sectionKey: resolveCanonicalSectionKey(
        section.sectionKey,
        project,
        section.pageKey,
      ),

      sectionType: section.sectionType,

      displayOrder: section.displayOrder,

      primaryMediaId: section.primaryMediaId,

      publishAt: section.publishAt,

      unpublishAt: section.unpublishAt,

      translations: (section.translations ?? []).map((translation) => ({
        language: translation.language,
        title: translation.title,
        subtitle: translation.subtitle,
        description: translation.description,
        contentJson: translation.contentJson,
        buttonText: translation.buttonText,
        buttonUrl: translation.buttonUrl,
      })),
    }));
  }
}
