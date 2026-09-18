import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import { AvatarStorageService } from './avatar-storage.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User } from './entities/user.entity';
import { UploadedAvatarFile } from './interfaces/uploaded-avatar-file.interface';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let userRepo: {
    findOne: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let managerUserRepo: Record<string, jest.Mock>;
  let avatarStorage: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const profile = {
    id: 'user-1',
    email: 'admin@saatwater.com',
    fullName: 'Admin User',
    phone: null,
    role: 'ADMIN',
    status: 'ACTIVE',
    lastLoginAt: null,
    avatarStorageKey: null,
    avatarMimeType: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  const expectedProfileResponse = {
    id: 'user-1',
    email: 'admin@saatwater.com',
    fullName: 'Admin User',
    phone: null,
    role: 'ADMIN',
    status: 'ACTIVE',
    lastLoginAt: null,
    createdAt: profile.createdAt,
    hasAvatar: false,
  };

  function makeAvatarFile(
    overrides: Partial<UploadedAvatarFile> = {},
  ): UploadedAvatarFile {
    return {
      originalname: 'avatar.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('fake-image-bytes'),
      ...overrides,
    };
  }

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
    avatarStorage = {
      store: jest
        .fn()
        .mockResolvedValue({ storageKey: 'avatars/user-1/new.png' }),
      open: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
      deleteBestEffort: jest.fn().mockResolvedValue(undefined),
    };
    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new UsersService(
      userRepo as unknown as Repository<User>,
      avatarStorage as unknown as AvatarStorageService,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('getProfile', () => {
    it('returns the profile with selected fields, mapped to hasAvatar', async () => {
      userRepo.findOne.mockResolvedValue(profile);

      const result = await service.getProfile('user-1');

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: expect.objectContaining({
          email: true,
          fullName: true,
          lastLoginAt: true,
          avatarStorageKey: true,
        }),
      });
      expect(result).toEqual(expectedProfileResponse);
    });

    it('reports hasAvatar true when an avatar is set, without leaking the storage key', async () => {
      userRepo.findOne.mockResolvedValue({
        ...profile,
        avatarStorageKey: 'avatars/user-1/pic.png',
      });

      const result = await service.getProfile('user-1');

      expect(result.hasAvatar).toBe(true);
      expect(result).not.toHaveProperty('avatarStorageKey');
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

  describe('uploadAvatar', () => {
    it('rejects when no file is provided', async () => {
      await expect(service.uploadAvatar('user-1', undefined)).rejects.toThrow(
        BadRequestException,
      );
      expect(avatarStorage.store).not.toHaveBeenCalled();
    });

    it('rejects an unsupported file type', async () => {
      await expect(
        service.uploadAvatar(
          'user-1',
          makeAvatarFile({ mimetype: 'application/pdf' }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(avatarStorage.store).not.toHaveBeenCalled();
    });

    it('rejects a file over the size limit', async () => {
      await expect(
        service.uploadAvatar(
          'user-1',
          makeAvatarFile({ size: 6 * 1024 * 1024 }),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(avatarStorage.store).not.toHaveBeenCalled();
    });

    it('stores the file, updates the user, and audits AVATAR_UPDATED', async () => {
      managerUserRepo.findOne.mockResolvedValue({
        ...profile,
        avatarStorageKey: null,
      });
      userRepo.findOne.mockResolvedValue({
        ...profile,
        avatarStorageKey: 'avatars/user-1/new.png',
      });

      const result = await service.uploadAvatar('user-1', makeAvatarFile());

      expect(avatarStorage.store).toHaveBeenCalledWith(
        expect.any(Buffer),
        'user-1',
        'avatar.png',
        'image/png',
      );
      expect(managerUserRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ avatarStorageKey: 'avatars/user-1/new.png' }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'AVATAR_UPDATED',
          entityType: 'USER',
        }),
        expect.anything(),
      );
      expect(result.hasAvatar).toBe(true);
    });

    it('deletes the previous avatar file after a successful replace', async () => {
      managerUserRepo.findOne.mockResolvedValue({
        ...profile,
        avatarStorageKey: 'avatars/user-1/old.png',
      });
      userRepo.findOne.mockResolvedValue(profile);

      await service.uploadAvatar('user-1', makeAvatarFile());

      expect(avatarStorage.deleteBestEffort).toHaveBeenCalledWith(
        'avatars/user-1/old.png',
      );
    });

    it('cleans up the newly stored file if the user record update fails', async () => {
      managerUserRepo.findOne.mockResolvedValue(null);

      await expect(
        service.uploadAvatar('user-1', makeAvatarFile()),
      ).rejects.toThrow(NotFoundException);
      expect(avatarStorage.deleteBestEffort).toHaveBeenCalledWith(
        'avatars/user-1/new.png',
      );
    });
  });

  describe('removeAvatar', () => {
    it('clears the avatar columns and deletes the stored file', async () => {
      managerUserRepo.findOne.mockResolvedValue({
        ...profile,
        avatarStorageKey: 'avatars/user-1/old.png',
        avatarMimeType: 'image/png',
      });
      userRepo.findOne.mockResolvedValue(profile);

      const result = await service.removeAvatar('user-1');

      expect(managerUserRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          avatarStorageKey: null,
          avatarMimeType: null,
          avatarFileSizeBytes: null,
        }),
      );
      expect(avatarStorage.deleteBestEffort).toHaveBeenCalledWith(
        'avatars/user-1/old.png',
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AVATAR_REMOVED' }),
        expect.anything(),
      );
      expect(result.hasAvatar).toBe(false);
    });

    it('throws NotFoundException when the user is missing', async () => {
      managerUserRepo.findOne.mockResolvedValue(null);

      await expect(service.removeAvatar('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getAvatarFile', () => {
    it('opens the stored file when an avatar is set', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        avatarStorageKey: 'avatars/user-1/pic.png',
        avatarMimeType: 'image/png',
      });
      const openedFile = { stream: {}, size: 2048 };
      avatarStorage.open.mockResolvedValue(openedFile);

      const result = await service.getAvatarFile('user-1');

      expect(avatarStorage.open).toHaveBeenCalledWith('avatars/user-1/pic.png');
      expect(result).toEqual({ file: openedFile, mimeType: 'image/png' });
    });

    it('throws NotFoundException when no avatar is set', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        avatarStorageKey: null,
        avatarMimeType: null,
      });

      await expect(service.getAvatarFile('user-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(avatarStorage.open).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.getAvatarFile('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('translates a MinioObjectNotFoundError from the storage layer into the existing avatar-not-found behavior', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        avatarStorageKey: 'avatars/user-1/pic.png',
        avatarMimeType: 'image/png',
      });
      avatarStorage.open.mockRejectedValue(
        new MinioObjectNotFoundError('avatars/user-1/pic.png'),
      );

      await expect(service.getAvatarFile('user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('does not hide an infrastructure failure from the storage layer', async () => {
      userRepo.findOne.mockResolvedValue({
        id: 'user-1',
        avatarStorageKey: 'avatars/user-1/pic.png',
        avatarMimeType: 'image/png',
      });
      avatarStorage.open.mockRejectedValue(new Error('connection reset'));

      await expect(service.getAvatarFile('user-1')).rejects.toThrow(
        'connection reset',
      );
    });
  });
});
