import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ThumbnailQueryDto } from './thumbnail-query.dto';

describe('ThumbnailQueryDto', () => {
  it('does not crash and passes validation with no query params at all', async () => {
    const dto = plainToInstance(ThumbnailQueryDto, {});

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('passes validation for dimensions within the pixel limit', async () => {
    const dto = plainToInstance(ThumbnailQueryDto, { w: '300', h: '300' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('rejects dimensions that exceed the maximum allowed pixels', async () => {
    const dto = plainToInstance(ThumbnailQueryDto, { w: '2048', h: '2048' });

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });
});
