import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateSeoSettingsDto } from './update-seo-settings.dto';

describe('UpdateSeoSettingsDto', () => {
  it('passes validation with no fields at all', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {});

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('accepts a fully valid payload', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      slug: 'home',
      metaTitle: 'Clean Water, Every Home',
      metaDescription: 'Smart water solutions for every household.',
      openGraphTitle: 'SAAT Water',
      openGraphDescription: 'Clean water technology.',
      openGraphImageId: '11111111-1111-4111-8111-111111111111',
      canonicalUrl: 'https://saatwater.com/',
      robotsIndex: true,
      robotsFollow: false,
      includeInSitemap: true,
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('accepts explicit nulls for every nullable text/uuid field', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      slug: null,
      metaTitle: null,
      metaDescription: null,
      openGraphTitle: null,
      openGraphDescription: null,
      openGraphImageId: null,
      canonicalUrl: null,
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('rejects a non-UUID openGraphImageId', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      openGraphImageId: 'not-a-uuid',
    });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'openGraphImageId')).toBe(true);
  });

  it('rejects a non-boolean robotsIndex', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      robotsIndex: 'yes' as unknown as boolean,
    });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'robotsIndex')).toBe(true);
  });

  it('rejects a metaTitle over 255 characters', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      metaTitle: 'a'.repeat(256),
    });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'metaTitle')).toBe(true);
  });

  it('rejects a metaDescription over 500 characters', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      metaDescription: 'a'.repeat(501),
    });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'metaDescription')).toBe(true);
  });

  it('rejects a canonicalUrl over 1000 characters', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, {
      canonicalUrl: 'https://example.com/'.padEnd(1001, 'a'),
    });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'canonicalUrl')).toBe(true);
  });

  it('normalizes an empty-string nullable field to null instead of failing validation', async () => {
    const dto = plainToInstance(UpdateSeoSettingsDto, { metaTitle: '  ' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.metaTitle).toBeNull();
  });
});
