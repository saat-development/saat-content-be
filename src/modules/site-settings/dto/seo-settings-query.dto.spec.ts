import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SeoSettingsQueryDto } from './seo-settings-query.dto';

describe('SeoSettingsQueryDto', () => {
  it('accepts a valid LanguageCode', async () => {
    const dto = plainToInstance(SeoSettingsQueryDto, { language: 'EN' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('rejects a missing language', async () => {
    const dto = plainToInstance(SeoSettingsQueryDto, {});

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'language')).toBe(true);
  });

  it('rejects an invalid language code', async () => {
    const dto = plainToInstance(SeoSettingsQueryDto, { language: 'FR' });

    const errors = await validate(dto);

    expect(errors.some((e) => e.property === 'language')).toBe(true);
  });
});
