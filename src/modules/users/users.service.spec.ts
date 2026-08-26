import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let userRepo: {
    findOne: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let managerUserRepo: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const profile = {
    id: 'user-1',
    email: 'admin@saatwater.com',
    fullName: 'Admin User',
    phone: null,
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(() => {
    managerUserRepo = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation(async (x) => x),
    };
    const manager = {
      getRepository: jest.fn().mockReturnValue(managerUserRepo),
    };

    userRepo = {
      findOne: jest.fn(),
      manager: { transaction: jest.fn((cb) => cb(manager)) },
    };
    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new UsersService(
      userRepo as unknown as Repository<User>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('getProfile', () => {
    it('returns the profile with selected fields', async () => {
      userRepo.findOne.mockResolvedValue(profile);

      const result = await service.getProfile('user-1');

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: expect.objectContaining({ email: true, fullName: true }),
      });
      expect(result).toEqual(profile);
    });

    it('throws NotFoundException when the user is missing', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.getProfile('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateProfile', () => {
    it('merges only provided fields and audits changed fields', async () => {
      managerUserRepo.findOne.mockResolvedValue({
        ...profile,
        passwordHash: 'secret',
      });
      userRepo.findOne.mockResolvedValue(profile);

      const dto: UpdateProfileDto = { fullName: 'New Name' };
      await service.updateProfile('user-1', dto);

      expect(managerUserRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'New Name',
          phone: profile.phone,
          passwordHash: 'secret',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'PROFILE_UPDATED',
          metadata: { changedFields: ['fullName'] },
        }),
        expect.anything(),
      );
    });

    it('keeps existing values when the dto fields are undefined', async () => {
      managerUserRepo.findOne.mockResolvedValue({ ...profile });
      userRepo.findOne.mockResolvedValue(profile);

      await service.updateProfile('user-1', {});

      expect(managerUserRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Admin User',
          phone: null,
        }),
      );
    });

    it('throws NotFoundException inside the transaction when missing', async () => {
      managerUserRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updateProfile('missing', { fullName: 'X' }),
      ).rejects.toThrow(NotFoundException);
      expect(managerUserRepo.save).not.toHaveBeenCalled();
    });

    it('returns the refreshed profile after updating', async () => {
      managerUserRepo.findOne.mockResolvedValue({ ...profile });
      userRepo.findOne.mockResolvedValue({ ...profile, fullName: 'Updated' });

      const result = await service.updateProfile('user-1', {
        fullName: 'Updated',
      });

      expect(result.fullName).toBe('Updated');
    });
  });
});
