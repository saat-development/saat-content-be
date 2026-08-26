import { Repository } from 'typeorm';

import { ContentStatus } from '../../common/enums/content-status.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicContentService } from './public-content.service';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';

type SectionRepoMock = {
  createQueryBuilder: jest.Mock;
};

function buildQueryBuilder(result: CmsSection[]) {
  return {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue(result),
  };
}

describe('PublicContentService', () => {
  let service: PublicContentService;
  let sectionRepo: SectionRepoMock;

  const baseSection: Partial<CmsSection> = {
    id: 'section-1',
    project: ProjectCode.WATER,
    pageKey: 'home',
    sectionKey: 'hero-main',
    sectionType: 'Hero',
    status: ContentStatus.PUBLISHED,
    displayOrder: 2,
    primaryMediaId: 'media-1',
    translations: [
      {
        language: LanguageCode.EN,
        title: 'Hero title',
        subtitle: 'Hero subtitle',
        description: 'Hero description',
        contentJson: { items: [] },
        buttonText: 'Learn more',
        buttonUrl: '/about',
      },
    ],
  } as unknown as Partial<CmsSection>;

  beforeEach(() => {
    sectionRepo = {
      createQueryBuilder: jest.fn(),
    };

    service = new PublicContentService(
      sectionRepo as unknown as Repository<CmsSection>,
    );
  });

  it('filters by project, published status, publish windows and orders results', async () => {
    const queryBuilder = buildQueryBuilder([]);
    sectionRepo.createQueryBuilder.mockReturnValue(queryBuilder);

    await service.getAllContent(ProjectCode.WATER);

    expect(queryBuilder.where).toHaveBeenCalledWith(
      'section.project = :project',
      { project: ProjectCode.WATER },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'section.status = :status',
      { status: ContentStatus.PUBLISHED },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      '(section.publishAt IS NULL OR section.publishAt <= :now)',
      { now: expect.any(Date) },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      '(section.unpublishAt IS NULL OR section.unpublishAt > :now)',
      { now: expect.any(Date) },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'section.displayOrder',
      'ASC',
    );
    expect(queryBuilder.addOrderBy).toHaveBeenCalledWith(
      'translations.language',
      'ASC',
    );
    expect(queryBuilder.getMany).toHaveBeenCalledTimes(1);
  });

  it.each([
    [ContentStatus.DRAFT],
    [ContentStatus.HIDDEN],
    [ContentStatus.ARCHIVED],
  ])('never accepts %s content as visible', async (status) => {
    const queryBuilder = buildQueryBuilder([]);
    sectionRepo.createQueryBuilder.mockReturnValue(queryBuilder);

    await service.getAllContent(ProjectCode.WATER);

    const statusCalls = queryBuilder.andWhere.mock.calls.filter(
      ([sql]) => typeof sql === 'string' && sql.includes('status'),
    );
    expect(statusCalls).toHaveLength(1);
    expect(statusCalls[0][1]).toEqual({ status: ContentStatus.PUBLISHED });
    expect(statusCalls[0][1].status).not.toBe(status);
  });

  it('maps sections with translations to the public dto', async () => {
    const queryBuilder = buildQueryBuilder([{ ...baseSection } as CmsSection]);
    sectionRepo.createQueryBuilder.mockReturnValue(queryBuilder);

    const result = await service.getAllContent(ProjectCode.WATER);

    expect(result).toEqual([
      {
        id: 'section-1',
        project: ProjectCode.WATER,
        pageKey: 'home',
        sectionKey: 'hero-main',
        sectionType: 'Hero',
        displayOrder: 2,
        primaryMediaId: 'media-1',
        publishAt: undefined,
        unpublishAt: undefined,
        translations: [
          {
            language: LanguageCode.EN,
            title: 'Hero title',
            subtitle: 'Hero subtitle',
            description: 'Hero description',
            contentJson: { items: [] },
            buttonText: 'Learn more',
            buttonUrl: '/about',
          },
        ],
      },
    ]);
  });

  it('returns translations as an empty array when a section has none', async () => {
    const section = {
      ...baseSection,
      primaryMediaId: null,
      translations: null,
    } as unknown as CmsSection;
    sectionRepo.createQueryBuilder.mockReturnValue(
      buildQueryBuilder([section]),
    );

    const result = await service.getAllContent(ProjectCode.WASH);

    expect(result[0].translations).toEqual([]);
    expect(result[0].primaryMediaId).toBeNull();
  });
});
