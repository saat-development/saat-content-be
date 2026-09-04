import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';
import {
  InternalSaatMenuConfiguration,
  SaatmenuSettingsService,
} from '../../saatmenu-settings/saatmenu-settings.service';
import { MerchantResolverService } from './merchant-resolver.service';

describe('MerchantResolverService', () => {
  let service: MerchantResolverService;
  let settings: { getInternalConfiguration: jest.Mock };
  let monitoring: { createLog: jest.Mock };

  const enabledConfig: InternalSaatMenuConfiguration = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'api-key',
    apiBaseUrl: 'https://api.saatmenu.com',
    webhookUrl: 'https://saatwash.example.com/webhooks/saatmenu',
    checkoutReturnUrl: null,
    isEnabled: true,
  };

  beforeEach(() => {
    settings = {
      getInternalConfiguration: jest.fn().mockResolvedValue(enabledConfig),
    };
    monitoring = { createLog: jest.fn().mockResolvedValue(undefined) };

    service = new MerchantResolverService(
      settings as unknown as SaatmenuSettingsService,
      monitoring as unknown as IntegrationMonitoringService,
    );
  });

  it('returns the merchant config mapped from the stored settings', async () => {
    const result = await service.resolve(ProjectCode.WATER);

    expect(settings.getInternalConfiguration).toHaveBeenCalledWith(
      ProjectCode.WATER,
    );
    expect(result).toEqual({
      project: ProjectCode.WATER,
      merchantId: 'MERCHANT_001',
      apiKey: 'api-key',
      baseUrl: 'https://api.saatmenu.com',
      webhookUrl: 'https://saatwash.example.com/webhooks/saatmenu',
      returnUrl: undefined,
    });
  });

  it('maps a null webhookUrl and return url to undefined', async () => {
    settings.getInternalConfiguration.mockResolvedValue({
      ...enabledConfig,
      webhookUrl: null,
      checkoutReturnUrl: null,
    });

    const result = await service.resolve(ProjectCode.WATER);

    expect(result.webhookUrl).toBeUndefined();
    expect(result.returnUrl).toBeUndefined();
  });

  it('throws ServiceUnavailableException with the not-configured code when settings are missing', async () => {
    settings.getInternalConfiguration.mockRejectedValue(
      new NotFoundException('not found'),
    );

    await expect(service.resolve(ProjectCode.WASH)).rejects.toThrow(
      new ServiceUnavailableException({
        statusCode: 503,
        message: `SaatMenu integration is not configured for ${ProjectCode.WASH}`,
        code: 'SAATMENU_INTEGRATION_NOT_CONFIGURED',
      }),
    );
  });

  it('writes a NOT_CONFIGURED failure log when settings are missing', async () => {
    settings.getInternalConfiguration.mockRejectedValue(
      new NotFoundException('not found'),
    );

    await service.resolve(ProjectCode.WASH).catch(() => undefined);

    expect(monitoring.createLog).toHaveBeenCalledWith(
      expect.objectContaining({
        project: ProjectCode.WASH,
        operation: 'MERCHANT_RESOLVE',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.NOT_CONFIGURED,
        httpStatus: 503,
      }),
    );
  });

  it('still throws the not-configured error when the failure log write fails', async () => {
    settings.getInternalConfiguration.mockRejectedValue(
      new NotFoundException('not found'),
    );
    monitoring.createLog.mockRejectedValue(new Error('db down'));

    await expect(service.resolve(ProjectCode.WASH)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  describe('env fallback', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it('does not fall back when SAAT_ALLOW_ENV_FALLBACK is unset', async () => {
      settings.getInternalConfiguration.mockRejectedValue(
        new NotFoundException('not found'),
      );
      process.env.SAAT_API_URL = 'https://api.saatmenu.com';
      process.env.SAAT_API_KEY = 'env-key';
      delete process.env.SAAT_ALLOW_ENV_FALLBACK;
      delete process.env.NODE_ENV;

      await expect(service.resolve(ProjectCode.WASH)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('does not fall back in production even when explicitly enabled', async () => {
      settings.getInternalConfiguration.mockRejectedValue(
        new NotFoundException('not found'),
      );
      process.env.SAAT_API_URL = 'https://api.saatmenu.com';
      process.env.SAAT_API_KEY = 'env-key';
      process.env.SAAT_ALLOW_ENV_FALLBACK = 'true';
      process.env.NODE_ENV = 'production';

      await expect(service.resolve(ProjectCode.WASH)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('falls back to generic env credentials when explicitly enabled outside production', async () => {
      settings.getInternalConfiguration.mockRejectedValue(
        new NotFoundException('not found'),
      );
      process.env.SAAT_API_URL = 'https://api.saatmenu.com';
      process.env.SAAT_API_KEY = 'env-key';
      process.env.SAAT_BRAND = 'shared-brand';
      process.env.SAAT_ALLOW_ENV_FALLBACK = 'true';
      delete process.env.NODE_ENV;

      const result = await service.resolve(ProjectCode.WASH);

      expect(result).toEqual({
        project: ProjectCode.WASH,
        merchantId: 'shared-brand',
        apiKey: 'env-key',
        baseUrl: 'https://api.saatmenu.com',
        brand: 'shared-brand',
      });
    });

    it('prefers per-project env overrides over the generic credentials', async () => {
      settings.getInternalConfiguration.mockRejectedValue(
        new NotFoundException('not found'),
      );
      process.env.SAAT_API_URL = 'https://generic.saatmenu.com';
      process.env.SAAT_API_KEY = 'generic-key';
      process.env.SAAT_API_URL_WASH = 'https://wash.saatmenu.com';
      process.env.SAAT_API_KEY_WASH = 'wash-key';
      process.env.SAAT_BRAND_WASH = 'wash-brand';
      process.env.SAAT_ALLOW_ENV_FALLBACK = 'true';
      delete process.env.NODE_ENV;

      const result = await service.resolve(ProjectCode.WASH);

      expect(result).toEqual({
        project: ProjectCode.WASH,
        merchantId: 'wash-brand',
        apiKey: 'wash-key',
        baseUrl: 'https://wash.saatmenu.com',
        brand: 'wash-brand',
      });
    });
  });

  it('rethrows unrelated errors from the settings service', async () => {
    settings.getInternalConfiguration.mockRejectedValue(new Error('boom'));

    await expect(service.resolve(ProjectCode.WATER)).rejects.toThrow('boom');
    expect(monitoring.createLog).not.toHaveBeenCalled();
  });

  it('throws ServiceUnavailableException with the disabled code when integration is disabled', async () => {
    settings.getInternalConfiguration.mockResolvedValue({
      ...enabledConfig,
      isEnabled: false,
    });

    await expect(service.resolve(ProjectCode.WATER)).rejects.toThrow(
      new ServiceUnavailableException({
        statusCode: 503,
        message: `SaatMenu integration is disabled for ${ProjectCode.WATER}`,
        code: 'SAATMENU_INTEGRATION_DISABLED',
      }),
    );
  });

  it('writes a DISCONNECTED failure log when the integration is disabled', async () => {
    settings.getInternalConfiguration.mockResolvedValue({
      ...enabledConfig,
      isEnabled: false,
    });

    await service.resolve(ProjectCode.WATER).catch(() => undefined);

    expect(monitoring.createLog).toHaveBeenCalledWith(
      expect.objectContaining({
        project: ProjectCode.WATER,
        operation: 'MERCHANT_RESOLVE',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.DISCONNECTED,
        httpStatus: 503,
      }),
    );
  });

  it('still throws the disabled error when the log write fails', async () => {
    settings.getInternalConfiguration.mockResolvedValue({
      ...enabledConfig,
      isEnabled: false,
    });
    monitoring.createLog.mockRejectedValue(new Error('db down'));

    await expect(service.resolve(ProjectCode.WATER)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
