import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RollbackCmsSectionDto } from './rollback-cms-section.dto';

describe('RollbackCmsSectionDto', () => {
  it('passes validation with no fields at all (reason is optional)', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, {});

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('accepts a valid reason', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, {
      reason: "Restoring the copy from before this morning's edit",
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });

  it('trims a reason with surrounding whitespace', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, {
      reason: '  Fixing a typo  ',
    });

    expect(dto.reason).toBe('Fixing a typo');
  });

  it('rejects an empty-string reason', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, { reason: '' });

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe('reason');
  });

  it('rejects a whitespace-only reason (trimmed down to empty)', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, { reason: '   ' });

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects a reason longer than 500 characters', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, {
      reason: 'a'.repeat(501),
    });

    const errors = await validate(dto);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('maxLength');
  });

  it('accepts exactly 500 characters', async () => {
    const dto = plainToInstance(RollbackCmsSectionDto, {
      reason: 'a'.repeat(500),
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
  });
});
