import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { SeoSettingsParamsDto } from './seo-settings-params.dto';

describe('SeoSettingsParamsDto', () => {
  it('accepts a valid project and page key', async () => {
    const dto = plainToInstance(SeoSettingsParamsDto, {
      project: ProjectCode.WATER,
      pageKey: 'home',
    });

    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects a page key longer than the database column', async () => {
    const dto = plainToInstance(SeoSettingsParamsDto, {
      project: ProjectCode.WATER,
      pageKey: 'x'.repeat(256),
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'pageKey')).toBe(true);
  });
});
