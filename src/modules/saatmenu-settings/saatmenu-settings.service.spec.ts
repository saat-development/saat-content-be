import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { ConnectionStatus } from '../../common/enums/connection-status.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  InternalSaatMenuConfiguration,
  SaatmenuSettingsService,
} from './saatmenu-settings.service';
import { SaatMenuEncryptionService } from './saatmenu-encryption.service';

type ManagerRepo = Record<string, jest.Mock>;

describe('SaatmenuSettingsService', () => {
  let service: SaatmenuSettingsService;
  let managerRepo: ManagerRepo;
  let settingRepo: Record<string, jest.Mock>;
  let encrypt: jest.Mock;
  let decrypt: jest.Mock;
  let auditRecord: jest.Mock;

  const baseSetting = {
    id: 'setting-1',
    project: ProjectCode.WATER,
    merchantId: 'merchant-1',
    apiKeyEncrypted: 'v1:iv:tag:data',
    apiBaseUrl: 'https://api.example.com',
    webhookUrl: null,
    checkoutReturnUrl: null,
    isEnabled: false,
    latestConnectionStatus: ConnectionStatus.CONNECTED,
    lastCheckedAt: new Date('2026-08-20T00:00:00Z'),
    updatedBy: 'user-1',
    createdAt: new Date('2026-08-01T00:00:00Z'),
    updatedAt: new Date('2026-08-02T00:00:00Z'),
  };

  beforeEach(() => {
    managerRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (setting) => setting),
      create: jest
        .fn()
        .mockImplementation((data) => ({ ...baseSetting, ...data })),
      query: jest.fn().mockResolvedValue(undefined),
    };

    settingRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    encrypt = jest.fn((value: string) => `enc(${value})`);
    decrypt = jest.fn((value: string) =>
      value.replace(/^enc\(/, '').replace(/\)$/, ''),
    );
    auditRecord = jest.fn().mockResolvedValue(undefined);

    service = new SaatmenuSettingsService(
      settingRepo as unknown as Repository<never>,
      {
        transaction: jest.fn((cb) =>
          cb({
            query: managerRepo.query,
            getRepository: jest.fn().mockReturnValue(managerRepo),
          }),
        ),
      } as never,
      { encrypt, decrypt } as unknown as SaatMenuEncryptionService,
      { record: auditRecord } as unknown as AuditLogsService,
    );
  });

  describe('findOne', () => {
    it('returns a masked response without exposing the raw key', async () => {
      settingRepo.findOne.mockResolvedValue({ ...baseSetting });

      const result = await service.findOne(ProjectCode.WATER);

      expect(settingRepo.findOne).toHaveBeenCalledWith({
        where: { project: ProjectCode.WATER },
      });
      expect(result).toMatchObject({
        id: 'setting-1',
        project: ProjectCode.WATER,
        merchantId: 'merchant-1',
        apiKeyMasked: '********',
        hasApiKey: true,
        latestConnectionStatus: ConnectionStatus.CONNECTED,
      });
      expect(JSON.stringify(result)).not.toContain('apiKeyEncrypted');
      expect(JSON.stringify(result)).not.toContain(baseSetting.apiKeyEncrypted);
    });

    it('throws NotFoundException when settings do not exist', async () => {
      settingRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne(ProjectCode.WASH)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('rejects an empty payload', async () => {
      await expect(
        service.update(ProjectCode.WATER, {}, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates settings with an encrypted key when none exist', async () => {
      managerRepo.save.mockImplementation(async (setting) => ({
        ...baseSetting,
        ...setting,
        id: 'new-1',
      }));

      const result = await service.update(
        ProjectCode.WATER,
        {
          merchantId: 'merchant-2',
          apiKey: 'sk-live-key',
          apiBaseUrl: 'https://api.saatwash.com',
        },
        'user-1',
      );

      expect(encrypt).toHaveBeenCalledWith('sk-live-key');
      expect(managerRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          merchantId: 'merchant-2',
          apiKeyEncrypted: 'enc(sk-live-key)',
          apiBaseUrl: 'https://api.saatwash.com',
          webhookUrl: null,
          checkoutReturnUrl: null,
          isEnabled: false,
          latestConnectionStatus: ConnectionStatus.NOT_CONFIGURED,
          lastCheckedAt: null,
          updatedBy: 'user-1',
        }),
      );
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SAATMENU_SETTINGS_CREATED',
          entityType: 'SAATMENU_SETTING',
          metadata: {
            changedFields: ['merchantId', 'apiKey', 'apiBaseUrl'],
            apiKeyChanged: true,
          },
        }),
        expect.anything(),
      );
      expect(result.apiKeyMasked).toBe('********');
    });

    it('requires merchantId, apiKey and apiBaseUrl when creating', async () => {
      await expect(
        service.update(ProjectCode.WATER, { isEnabled: true }, 'user-1'),
      ).rejects.toThrow(/merchantId, apiKey, apiBaseUrl are required/);
    });

    it('updates provided fields without touching the key when apiKey is blank', async () => {
      const existing = { ...baseSetting };
      managerRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { merchantId: 'merchant-3', isEnabled: true },
        'user-1',
      );

      expect(result.merchantId).toBe('merchant-3');
      expect(result.isEnabled).toBe(true);
      expect(encrypt).not.toHaveBeenCalled();
      expect(existing.apiKeyEncrypted).toBe(baseSetting.apiKeyEncrypted);
      expect(auditRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SAATMENU_SETTINGS_UPDATED',
          metadata: {
            changedFields: ['merchantId', 'isEnabled'],
            apiKeyChanged: false,
          },
        }),
        expect.anything(),
      );
    });

    it('rotates the encrypted key when a new apiKey is supplied', async () => {
      const existing = { ...baseSetting };
      managerRepo.findOne.mockResolvedValue(existing);

      await service.update(ProjectCode.WATER, { apiKey: 'new-key' }, 'user-1');

      expect(encrypt).toHaveBeenCalledWith('new-key');
      expect(existing.apiKeyEncrypted).toBe('enc(new-key)');
    });

    it('updates webhook and checkout return urls including nulls', async () => {
      const existing = {
        ...baseSetting,
        webhookUrl: 'https://hooks.example.com/old',
        checkoutReturnUrl: 'https://shop.example.com/old',
      };
      managerRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { webhookUrl: null, checkoutReturnUrl: 'https://shop.example.com/new' },
        'user-1',
      );

      expect(result.webhookUrl).toBeNull();
      expect(result.checkoutReturnUrl).toBe('https://shop.example.com/new');
    });

    it('resets connection status when connection configuration changes', async () => {
      const existing = {
        ...baseSetting,
        latestConnectionStatus: ConnectionStatus.CONNECTED,
        lastCheckedAt: baseSetting.lastCheckedAt,
      };
      managerRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { apiBaseUrl: 'https://api.changed.com' },
        'user-1',
      );

      expect(result.latestConnectionStatus).toBe(
        ConnectionStatus.NOT_CONFIGURED,
      );
      expect(existing.lastCheckedAt).toBeNull();
    });

    it('keeps connection status when only isEnabled changes', async () => {
      const existing = {
        ...baseSetting,
        latestConnectionStatus: ConnectionStatus.CONNECTED,
        lastCheckedAt: baseSetting.lastCheckedAt,
      };
      managerRepo.findOne.mockResolvedValue(existing);

      const result = await service.update(
        ProjectCode.WATER,
        { isEnabled: true },
        'user-1',
      );

      expect(result.latestConnectionStatus).toBe(ConnectionStatus.CONNECTED);
      expect(existing.lastCheckedAt).toEqual(baseSetting.lastCheckedAt);
    });

    it('takes the pessimistic lock through the advisory lock query', async () => {
      managerRepo.findOne.mockResolvedValue({ ...baseSetting });

      await service.update(ProjectCode.WASH, { isEnabled: false }, 'user-1');

      expect(managerRepo.query).toHaveBeenCalledWith(
        expect.stringContaining('pg_advisory_xact_lock'),
        ['saatmenu_settings', ProjectCode.WASH],
      );
      expect(managerRepo.findOne).toHaveBeenCalledWith({
        where: { project: ProjectCode.WASH },
        lock: { mode: 'pessimistic_write' },
      });
    });
  });

  describe('getInternalConfiguration', () => {
    it('returns the decrypted key for internal use', async () => {
      settingRepo.createQueryBuilder.mockReturnValue({
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({ ...baseSetting }),
      });

      const result: InternalSaatMenuConfiguration =
        await service.getInternalConfiguration(ProjectCode.WATER);

      expect(result).toEqual({
        project: ProjectCode.WATER,
        merchantId: 'merchant-1',
        apiKey: 'v1:iv:tag:data',
        apiBaseUrl: 'https://api.example.com',
        webhookUrl: null,
        checkoutReturnUrl: null,
        isEnabled: false,
      });
      expect(decrypt).toHaveBeenCalledWith('v1:iv:tag:data');
    });

    it('throws NotFoundException when settings do not exist', async () => {
      settingRepo.createQueryBuilder.mockReturnValue({
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.getInternalConfiguration(ProjectCode.WATER),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('recordConnectionCheck', () => {
    it('updates the latest connection status and last checked time for the project', async () => {
      const checkedAt = new Date('2026-09-01T00:00:00Z');

      await service.recordConnectionCheck(
        ProjectCode.WATER,
        ConnectionStatus.CONNECTED,
        checkedAt,
      );

      expect(settingRepo.update).toHaveBeenCalledWith(
        { project: ProjectCode.WATER },
        {
          latestConnectionStatus: ConnectionStatus.CONNECTED,
          lastCheckedAt: checkedAt,
        },
      );
    });

    it('does not throw when no settings row exists for the project', async () => {
      settingRepo.update.mockResolvedValue({ affected: 0 });

      await expect(
        service.recordConnectionCheck(
          ProjectCode.WASH,
          ConnectionStatus.DISCONNECTED,
          new Date(),
        ),
      ).resolves.toBeUndefined();
    });
  });
});
