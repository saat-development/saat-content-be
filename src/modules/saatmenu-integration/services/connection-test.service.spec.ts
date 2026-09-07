import { ServiceUnavailableException } from '@nestjs/common';

import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { SaatmenuSettingsService } from '../../saatmenu-settings/saatmenu-settings.service';
import { MerchantConfig } from '../interfaces/saatmenu.interfaces';
import { ConnectionTestService } from './connection-test.service';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';

describe('ConnectionTestService', () => {
  let service: ConnectionTestService;
  let merchantResolver: { resolve: jest.Mock };
  let saatmenuClient: { testConnection: jest.Mock };
  let settings: { recordConnectionCheck: jest.Mock };

  const config: MerchantConfig = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  beforeEach(() => {
    merchantResolver = { resolve: jest.fn().mockResolvedValue(config) };
    saatmenuClient = {
      testConnection: jest.fn().mockResolvedValue({
        status: ConnectionStatus.CONNECTED,
        provider: 'SaatMenu',
        lastChecked: new Date('2026-09-01T00:00:00Z'),
        responseTimeMs: 42,
        message: 'Successfully connected to the configured SaatMenu API',
      }),
    };
    settings = {
      recordConnectionCheck: jest.fn().mockResolvedValue(undefined),
    };

    service = new ConnectionTestService(
      merchantResolver as unknown as MerchantResolverService,
      saatmenuClient as unknown as SaatmenuClientService,
      settings as unknown as SaatmenuSettingsService,
    );
  });

  it('probes the resolved merchant and persists the resulting status', async () => {
    const result = await service.testConnection(ProjectCode.WATER);

    expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WATER);
    expect(saatmenuClient.testConnection).toHaveBeenCalledWith(config);
    expect(settings.recordConnectionCheck).toHaveBeenCalledWith(
      ProjectCode.WATER,
      ConnectionStatus.CONNECTED,
      new Date('2026-09-01T00:00:00Z'),
    );
    expect(result.status).toBe(ConnectionStatus.CONNECTED);
  });

  it('returns a NOT_CONFIGURED result without throwing when the project has no settings', async () => {
    merchantResolver.resolve.mockRejectedValue(
      new ServiceUnavailableException({
        statusCode: 503,
        message: `SaatMenu integration is not configured for ${ProjectCode.WASH}`,
        code: 'SAATMENU_INTEGRATION_NOT_CONFIGURED',
      }),
    );

    const result = await service.testConnection(ProjectCode.WASH);

    expect(result.status).toBe(ConnectionStatus.NOT_CONFIGURED);
    expect(result.message).toContain('not configured');
    expect(saatmenuClient.testConnection).not.toHaveBeenCalled();
    expect(settings.recordConnectionCheck).not.toHaveBeenCalled();
  });

  it('returns a DISCONNECTED result without throwing when the integration is disabled', async () => {
    merchantResolver.resolve.mockRejectedValue(
      new ServiceUnavailableException({
        statusCode: 503,
        message: `SaatMenu integration is disabled for ${ProjectCode.WATER}`,
        code: 'SAATMENU_INTEGRATION_DISABLED',
      }),
    );

    const result = await service.testConnection(ProjectCode.WATER);

    expect(result.status).toBe(ConnectionStatus.DISCONNECTED);
    expect(result.message).toContain('disabled');
  });

  it('still returns the test result when persisting the status fails', async () => {
    settings.recordConnectionCheck.mockRejectedValue(new Error('db down'));

    const result = await service.testConnection(ProjectCode.WATER);

    expect(result.status).toBe(ConnectionStatus.CONNECTED);
  });
});
