import { Repository } from 'typeorm';

import { ContentStatus } from '../../common/enums/content-status.enum';
import { LanguageCode } from '../../common/enums/language-code.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicContentService } from './public-content.service';
import { CmsSection } from '../cms-sections/entities/cms-section.entity';
import { WATER_SECTION_KEY_ALIASES } from '../cms-sections/config/cms-section-registry';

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

  describe('legacy WATER sectionKey resolution (regression: Codex finding — persisted rows must remain publicly resolvable after the key rename)', () => {
    it('resolves every one of the 30 renamed WATER sectionKeys to its new canonical key in the public response, when the row is on its own intended page', async () => {
      for (const [oldKey, { pageKey, newKey }] of Object.entries(
        WATER_SECTION_KEY_ALIASES,
      )) {
        const legacySection = {
          ...baseSection,
          pageKey,
          sectionKey: oldKey,
        } as CmsSection;
        sectionRepo.createQueryBuilder.mockReturnValue(
          buildQueryBuilder([legacySection]),
        );

        const result = await service.getAllContent(ProjectCode.WATER);

        expect(result[0].sectionKey).toBe(newKey);
      }
    });

    it('resolves the exact keys Codex flagged (HERO, BENEFITS, PARTNERS_LOGOS) end to end, including translations and media', async () => {
      const heroSection = {
        ...baseSection,
        pageKey: 'Home',
        sectionKey: 'HERO',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([heroSection]),
      );

      const heroResult = await service.getAllContent(ProjectCode.WATER);
      expect(heroResult[0].sectionKey).toBe('home-hero');
      expect(heroResult[0].translations[0].title).toBe('Hero title');
      expect(heroResult[0].primaryMediaId).toBe('media-1');

      const benefitsSection = {
        ...baseSection,
        pageKey: 'Home',
        sectionKey: 'BENEFITS',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([benefitsSection]),
      );
      const benefitsResult = await service.getAllContent(ProjectCode.WATER);
      expect(benefitsResult[0].sectionKey).toBe('home-benefits');

      const partnersSection = {
        ...baseSection,
        pageKey: 'Home',
        sectionKey: 'PARTNERS_LOGOS',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([partnersSection]),
      );
      const partnersResult = await service.getAllContent(ProjectCode.WATER);
      expect(partnersResult[0].sectionKey).toBe('home-partners');
    });

    it('leaves an unrecognized sectionKey untouched (no alias exists for it)', async () => {
      const section = {
        ...baseSection,
        sectionKey: 'SOME_UNRELATED_KEY',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([section]),
      );

      const result = await service.getAllContent(ProjectCode.WATER);

      expect(result[0].sectionKey).toBe('SOME_UNRELATED_KEY');
    });

    it('never resolves a WATER alias for a section on an uncurated page, even when its sectionKey happens to match an alias string (regression: Codex finding — a "Products" section keyed "FAQ" must not be rewritten into the Home FAQ slot)', async () => {
      const productsFaqSection = {
        ...baseSection,
        pageKey: 'Products',
        sectionKey: 'FAQ',
        sectionType: 'FAQ',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([productsFaqSection]),
      );

      const result = await service.getAllContent(ProjectCode.WATER);

      expect(result[0].sectionKey).toBe('FAQ');
      expect(result[0].pageKey).toBe('Products');
    });

    it('never resolves a WATER alias for a WASH row, even if one somehow had the exact same alias key string (regression: Codex finding — WASH must never accept/resolve WATER-legacy keys)', async () => {
      const section = {
        ...baseSection,
        project: ProjectCode.WASH,
        sectionKey: 'HERO',
      } as CmsSection;
      sectionRepo.createQueryBuilder.mockReturnValue(
        buildQueryBuilder([section]),
      );

      const result = await service.getAllContent(ProjectCode.WASH);

      expect(result[0].sectionKey).toBe('HERO');
    });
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
