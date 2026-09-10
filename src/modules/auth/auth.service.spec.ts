import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';

import { UserStatus } from '../../common/enums/user-status.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'admin@saatwater.com',
    passwordHash: 'hashed-password',
    fullName: 'Admin User',
    role: 'ADMIN' as User['role'],
    status: UserStatus.ACTIVE,
    mustChangePassword: false,
    ...overrides,
  } as User;
}

function makeStoredToken(overrides: Partial<RefreshToken> = {}): RefreshToken {
  return {
    id: 'token-1',
    tokenHash: 'hash-1',
    userId: 'user-1',
    family: 'family-1',
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    ...overrides,
  } as unknown as RefreshToken;
}

describe('AuthService', () => {
  let service: AuthService;
  let jwtSign: jest.Mock;
  let transaction: jest.Mock;
  let userRepo: { findOne: jest.Mock };
  let refreshRepo: { findOne: jest.Mock };
  let managerRefreshRepo: Record<string, jest.Mock>;
  let managerUserRepo: Record<string, jest.Mock>;
  let auditRecord: jest.Mock;

  const activeUser = makeUser();

  function buildManager() {
    return {
      getRepository: jest.fn((entity) =>
        entity === User ? managerUserRepo : managerRefreshRepo,
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      save: jest.fn().mockImplementation(async (x) => x),
    };
  }
  let manager: ReturnType<typeof buildManager>;

  beforeEach(() => {
    jest.clearAllMocks();
    (bcrypt.compare as jest.Mock).mockReset();
    (bcrypt.hash as jest.Mock).mockReset();

    jwtSign = jest.fn().mockReturnValue('access-token');
    managerRefreshRepo = {
      save: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    managerUserRepo = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation(async (x) => x),
      update: jest.fn().mockResolvedValue({}),
    };
    manager = buildManager();
    transaction = jest.fn((cb) => cb(manager));

    userRepo = { findOne: jest.fn() };
    refreshRepo = { findOne: jest.fn() };
    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new AuthService(
      { sign: jwtSign } as unknown as JwtService,
      { transaction } as unknown as DataSource,
      userRepo as unknown as Repository<User>,
      refreshRepo as unknown as Repository<RefreshToken>,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('login', () => {
    it('returns tokens and user info on valid credentials', async () => {
      userRepo.findOne.mockResolvedValue(activeUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login({
        email: 'admin@saatwater.com',
        password: 'secret',
      });

      expect(result.user).toEqual({
        id: 'user-1',
        email: 'admin@saatwater.com',
        role: 'ADMIN',
        mustChangePassword: false,
      });
      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(jwtSign).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 'user-1', email: activeUser.email }),
      );
      expect(managerRefreshRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          tokenHash: expect.any(String),
          userId: 'user-1',
          revokedAt: null,
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOGIN', entityType: 'USER' }),
        expect.anything(),
      );
      expect(managerUserRepo.update).toHaveBeenCalledWith('user-1', {
        lastLoginAt: expect.any(Date),
      });
    });

    it('rejects when the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@x.com', password: 'pw' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('rejects when the account is disabled without comparing passwords', async () => {
      userRepo.findOne.mockResolvedValue(
        makeUser({ status: UserStatus.DISABLED }),
      );

      await expect(
        service.login({ email: 'admin@saatwater.com', password: 'pw' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a wrong password', async () => {
      userRepo.findOne.mockResolvedValue(activeUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ email: 'admin@saatwater.com', password: 'bad' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refresh', () => {
    it('rotates tokens within the same family', async () => {
      refreshRepo.findOne.mockResolvedValue(makeStoredToken());
      managerUserRepo.findOne.mockResolvedValue(activeUser);

      const result = await service.refresh('raw-refresh-token');

      expect(managerRefreshRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'token-1', revokedAt: IsNull() }),
        expect.objectContaining({ revokedAt: expect.any(Date) }),
      );
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: expect.any(String),
      });
      expect(auditRecord).not.toHaveBeenCalled();
    });

    it('throws for an unknown token', async () => {
      refreshRepo.findOne.mockResolvedValue(null);

      await expect(service.refresh('bogus')).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('detects reuse and revokes the whole family', async () => {
      refreshRepo.findOne.mockResolvedValue(makeStoredToken());
      managerRefreshRepo.update
        .mockResolvedValueOnce({ affected: 0 })
        .mockResolvedValueOnce({ affected: 2 });

      await expect(service.refresh('reused-token')).rejects.toThrow(
        'Refresh token reuse detected',
      );
      expect(managerRefreshRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ family: 'family-1', revokedAt: IsNull() }),
        expect.anything(),
      );
    });

    it('throws when the stored token is expired but not revoked', async () => {
      refreshRepo.findOne.mockResolvedValue(
        makeStoredToken({ expiresAt: new Date(Date.now() - 1000) }),
      );

      await expect(service.refresh('expired')).rejects.toThrow(
        'Refresh token expired',
      );
    });

    it('throws when the user no longer exists', async () => {
      refreshRepo.findOne.mockResolvedValue(makeStoredToken());
      managerUserRepo.findOne.mockResolvedValue(null);

      await expect(service.refresh('valid')).rejects.toThrow('User not found');
    });

    it('throws when the user account is disabled', async () => {
      refreshRepo.findOne.mockResolvedValue(makeStoredToken());
      managerUserRepo.findOne.mockResolvedValue(
        makeUser({ status: UserStatus.DISABLED }),
      );

      await expect(service.refresh('valid')).rejects.toThrow(
        'Account disabled',
      );
    });
  });

  describe('logout', () => {
    it('revokes the entire family and audits LOGOUT', async () => {
      refreshRepo.findOne.mockResolvedValue(makeStoredToken());

      const result = await service.logout('raw-refresh');

      expect(managerRefreshRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ family: 'family-1', revokedAt: IsNull() }),
        expect.anything(),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOGOUT' }),
        expect.anything(),
      );
      expect(result).toEqual({ message: 'Logout successful' });
    });

    it('rejects an empty refresh token', async () => {
      await expect(service.logout('')).rejects.toThrow(
        'Refresh token is required',
      );
    });

    it('rejects an unknown token', async () => {
      refreshRepo.findOne.mockResolvedValue(null);

      await expect(service.logout('unknown')).rejects.toThrow(
        'Invalid refresh token',
      );
    });
  });

  describe('changePassword', () => {
    const dto = { oldPassword: 'old-pass', newPassword: 'new-pass' };

    beforeEach(() => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('new-hash');
    });

    it('updates the hash, clears forced change, revokes sessions', async () => {
      userRepo.findOne.mockResolvedValue(
        makeUser({ mustChangePassword: true }),
      );
      (bcrypt.compare as jest.Mock)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      const result = await service.changePassword('user-1', dto);

      expect(bcrypt.hash).toHaveBeenCalledWith('new-pass', 10);
      expect(managerUserRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          passwordHash: 'new-hash',
          mustChangePassword: false,
        }),
      );
      expect(managerRefreshRepo.update).toHaveBeenCalled();
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PASSWORD_CHANGED' }),
        expect.anything(),
      );
      expect(result).toEqual({ message: 'Password changed successfully' });
    });

    it('rejects when the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.changePassword('missing', dto)).rejects.toThrow(
        'User not found',
      );
    });

    it('rejects a wrong old password', async () => {
      userRepo.findOne.mockResolvedValue(activeUser);
      (bcrypt.compare as jest.Mock).mockResolvedValueOnce(false);

      await expect(service.changePassword('user-1', dto)).rejects.toThrow(
        'Old password incorrect',
      );
      expect(bcrypt.hash).not.toHaveBeenCalled();
    });

    it('rejects reuse of the current password', async () => {
      userRepo.findOne.mockResolvedValue(activeUser);
      (bcrypt.compare as jest.Mock)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true);

      await expect(service.changePassword('user-1', dto)).rejects.toThrow(
        'New password must be different from current password',
      );
    });
  });
});
