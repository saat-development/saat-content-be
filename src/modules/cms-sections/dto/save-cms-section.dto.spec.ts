import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SaveCmsSectionDto } from './save-cms-section.dto';

describe('SaveCmsSectionDto', () => {
  it('requires the section payload', async () => {
    const errors = await validate(
      plainToInstance(SaveCmsSectionDto, {
        translations: { EN: { title: 'Updated' } },
      }),
    );

    expect(errors.some((error) => error.property === 'section')).toBe(true);
  });

  it('rejects a null section payload', async () => {
    const errors = await validate(
      plainToInstance(SaveCmsSectionDto, { section: null }),
    );

    expect(errors.some((error) => error.property === 'section')).toBe(true);
  });

  it('accepts a valid section payload with optional translations', async () => {
    const errors = await validate(
      plainToInstance(SaveCmsSectionDto, {
        section: { displayOrder: 2 },
        translations: { EN: { title: 'Updated' } },
      }),
    );

    expect(errors).toHaveLength(0);
  });
});
