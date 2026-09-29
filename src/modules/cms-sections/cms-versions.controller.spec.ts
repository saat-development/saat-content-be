import { GUARDS_METADATA } from '@nestjs/common/constants';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CmsVersionsController } from './cms-versions.controller';

describe('CmsVersionsController', () => {
  it('is guarded by JwtAuthGuard, matching every other admin controller', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, CmsVersionsController);

    expect(guards).toContain(JwtAuthGuard);
  });

  it('delegates findAll to the service with the section id and query', async () => {
    const paginated = {
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
    const service = { findAll: jest.fn().mockResolvedValue(paginated) };
    const controller = new CmsVersionsController(service as any);

    await expect(
      controller.findAll('section-1', { page: 1, limit: 20 }),
    ).resolves.toBe(paginated);
    expect(service.findAll).toHaveBeenCalledWith('section-1', {
      page: 1,
      limit: 20,
    });
  });

  it('delegates findOne to the service with the section id and version id', async () => {
    const version = { id: 'version-1', versionNumber: 1, snapshot: {} };
    const service = { findOne: jest.fn().mockResolvedValue(version) };
    const controller = new CmsVersionsController(service as any);

    await expect(controller.findOne('section-1', 'version-1')).resolves.toBe(
      version,
    );
    expect(service.findOne).toHaveBeenCalledWith('section-1', 'version-1');
  });

  it('delegates remove to the service with the section id, version id, and current user id', async () => {
    const service = { remove: jest.fn().mockResolvedValue(undefined) };
    const controller = new CmsVersionsController(service as any);

    await expect(
      controller.remove('section-1', 'version-1', { id: 'user-1' }),
    ).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith(
      'section-1',
      'version-1',
      'user-1',
    );
  });

  it('delegates rollback to the service with the section id, version id, dto, and current user id', async () => {
    const result = {
      rolledBack: true,
      preRollbackVersionNumber: 2,
      preRollbackVersionReused: false,
      warnings: [],
    };
    const service = { rollback: jest.fn().mockResolvedValue(result) };
    const controller = new CmsVersionsController(service as any);

    await expect(
      controller.rollback(
        'section-1',
        'version-1',
        { reason: 'typo' },
        { id: 'user-1' },
      ),
    ).resolves.toBe(result);
    expect(service.rollback).toHaveBeenCalledWith(
      'section-1',
      'version-1',
      { reason: 'typo' },
      'user-1',
    );
  });
});
