import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { LanguageCode } from '../../common/enums/language-code.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { PublicSeoService } from './public-seo.service';
import { SeoSetting } from '../site-settings/entities/seo-setting.entity';

type SeoRepoMock = {
  findOne: jest.Mock;
};

describe('PublicSeoService', () => {
  let service: PublicSeoService;
  let seoRepo: SeoRepoMock;

  const baseSeo: Partial<SeoSetting> = {
    project: ProjectCode.WATER,
    pagePath: '/about',
    language: LanguageCode.EN,
    slug: null,
    metaTitle: 'About | SaatWater',
    metaDescription: 'About the company',
    openGraphTitle: 'About',
    openGraphDescription: 'About OG description',
    canonicalUrl: 'https://saatwater.com/about',
    robotsIndex: true,
    robotsFollow: true,
    includeInSitemap: true,
  };

  beforeEach(() => {
    seoRepo = {
      findOne: jest.fn(),
    };

    service = new PublicSeoService(
      seoRepo as unknown as Repository<SeoSetting>,
    );
  });

  it('looks up SEO settings by project, path and language with the OG image relation', async () => {
    seoRepo.findOne.mockResolvedValue({ ...baseSeo, openGraphImage: null });

    await service.getSeo(ProjectCode.WATER, '/about', LanguageCode.EN);

    expect(seoRepo.findOne).toHaveBeenCalledWith({
      where: {
        project: ProjectCode.WATER,
        pagePath: '/about',
        language: LanguageCode.EN,
      },
      relations: { openGraphImage: true },
    });
  });

  it('maps the found record to the public dto', async () => {
    seoRepo.findOne.mockResolvedValue({
      ...baseSeo,
      openGraphImage: { publicUrl: 'https://cdn.example.com/og.png' },
    });

    const result = await service.getSeo(
      ProjectCode.WATER,
      '/about',
      LanguageCode.EN,
    );

    expect(result).toEqual({
      project: ProjectCode.WATER,
      pagePath: '/about',
      language: LanguageCode.EN,
      slug: null,
      metaTitle: 'About | SaatWater',
      metaDescription: 'About the company',
      openGraphTitle: 'About',
      openGraphDescription: 'About OG description',
      openGraphImageUrl: 'https://cdn.example.com/og.png',
      canonicalUrl: 'https://saatwater.com/about',
      robotsIndex: true,
      robotsFollow: true,
      includeInSitemap: true,
    });
  });

  it('returns a null openGraphImageUrl when no OG image is linked', async () => {
    seoRepo.findOne.mockResolvedValue({
      ...baseSeo,
      openGraphImage: undefined,
    });

    const result = await service.getSeo(ProjectCode.WASH, '/', LanguageCode.KM);

    expect(result.openGraphImageUrl).toBeNull();
  });

  it('throws NotFoundException when no SEO record matches', async () => {
    seoRepo.findOne.mockResolvedValue(null);

    await expect(
      service.getSeo(ProjectCode.WASH, '/missing', LanguageCode.KM),
    ).rejects.toThrow(new NotFoundException('SEO metadata not found'));
  });
});
