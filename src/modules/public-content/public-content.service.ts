import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { ContentStatus } from '../../common/enums/content-status.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicContentDto } from './dto/public-content.dto';

@Injectable()
export class PublicContentService {
  constructor(
    @InjectRepository(CmsSection)
    private readonly cmsSectionRepository: Repository<CmsSection>,
  ) {}

  async getAllContent(
    project: ProjectCode,
  ): Promise<PublicContentDto[]> {

    const now = new Date();

    const sections = await this.cmsSectionRepository
      .createQueryBuilder('section')

      .leftJoinAndSelect(
        'section.translations',
        'translations',
      )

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
      .andWhere(
        '(section.publishAt IS NULL OR section.publishAt <= :now)',
        {
          now,
        },
      )

      // unpublish schedule
      .andWhere(
        '(section.unpublishAt IS NULL OR section.unpublishAt > :now)',
        {
          now,
        },
      )

      .orderBy(
        'section.displayOrder',
        'ASC',
      )

      .addOrderBy(
        'translations.language',
        'ASC',
      )

      .getMany();


    return sections.map((section) => ({
      id: section.id,

      project: section.project,

      pageKey: section.pageKey,

      sectionKey: section.sectionKey,

      sectionType: section.sectionType,

      displayOrder: section.displayOrder,

      primaryMediaId: section.primaryMediaId,

      publishAt: section.publishAt,

      unpublishAt: section.unpublishAt,


      translations: (section.translations ?? []).map(
        (translation) => ({
          language: translation.language,
          title: translation.title,
          subtitle: translation.subtitle,
          description: translation.description,
          contentJson: translation.contentJson,
          buttonText: translation.buttonText,
          buttonUrl: translation.buttonUrl,
        }),
      ),
    }));
  }
}