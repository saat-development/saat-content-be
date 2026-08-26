import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ProjectCode } from '../../../common/enums/project-code.enum';
import { WebhookPayloadDto } from '../dto/webhook-payload.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { WebhookHandlerService } from './webhook-handler.service';

describe('WebhookHandlerService', () => {
  let service: WebhookHandlerService;
  let merchantResolver: { resolve: jest.Mock };
  let client: { webhook: jest.Mock };
  let configValues: Record<string, string>;

  const config = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  function buildPayload(
    overrides: Partial<WebhookPayloadDto> = {},
  ): WebhookPayloadDto {
    return {
      project: ProjectCode.WATER,
      event: 'payment_success',
      data: { transactionId: 'TXN_001' },
      ...overrides,
    };
  }

  function buildService(): WebhookHandlerService {
    const configService = {
      get: jest.fn((key: string) => configValues[key]),
    };
    return new WebhookHandlerService(
      merchantResolver as unknown as MerchantResolverService,
      client as unknown as SaatmenuClientService,
      configService as unknown as ConfigService,
    );
  }

  beforeEach(() => {
    configValues = {
      WEBHOOK_SECRET: 'secret-123',
      SAATMENU_TEST_MODE: 'false',
    };

    merchantResolver = { resolve: jest.fn().mockResolvedValue(config) };
    client = {
      webhook: jest
        .fn()
        .mockResolvedValue({ success: true, received: true, event: 'x' }),
    };

    service = buildService();
  });

  describe('event validation', () => {
    it('rejects an unknown event type', async () => {
      await expect(
        service.handleWebhook(
          buildPayload({ event: 'unknown_event' }),
          'secret-123',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a payload without an event', async () => {
      await expect(
        service.handleWebhook(buildPayload({ event: undefined }), 'secret-123'),
      ).rejects.toThrow(BadRequestException);
    });

    it('validates events case-insensitively', async () => {
      await service.handleWebhook(
        buildPayload({ event: 'PAYMENT_SUCCESS' }),
        'secret-123',
      );

      expect(client.webhook).toHaveBeenCalledTimes(1);
    });
  });

  describe('signature validation', () => {
    it('rejects a missing signature header', async () => {
      await expect(service.handleWebhook(buildPayload())).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects a signature that does not match the secret', async () => {
      await expect(
        service.handleWebhook(buildPayload(), 'wrong-secret'),
      ).rejects.toThrow(new UnauthorizedException('Invalid signature'));
    });

    it('accepts a signature matching WEBHOOK_SECRET', async () => {
      const result = await service.handleWebhook(buildPayload(), 'secret-123');

      expect(result.success).toBe(true);
      expect(client.webhook).toHaveBeenCalledWith(config, buildPayload());
    });

    it('skips signature validation in test mode', async () => {
      configValues.SAATMENU_TEST_MODE = 'true';
      service = buildService();

      const result = await service.handleWebhook(buildPayload());

      expect(result).toEqual({
        success: true,
        received: true,
        event: 'x',
      });
    });

    it('still validates the signature when test mode is not exactly "true"', async () => {
      configValues.SAATMENU_TEST_MODE = '1';
      service = buildService();

      await expect(service.handleWebhook(buildPayload())).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('falls back to an empty secret and rejects every signature when unset', async () => {
      delete configValues.WEBHOOK_SECRET;
      service = buildService();

      await expect(
        service.handleWebhook(buildPayload(), 'secret-123'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('successful handling', () => {
    it('resolves the merchant and forwards the payload to the client', async () => {
      const payload = buildPayload({ project: ProjectCode.WASH });

      await service.handleWebhook(payload, 'secret-123');

      expect(merchantResolver.resolve).toHaveBeenCalledWith(ProjectCode.WASH);
      expect(client.webhook).toHaveBeenCalledWith(config, payload);
    });

    it('returns the received flag and event from the client response', async () => {
      client.webhook.mockResolvedValue({
        success: true,
        received: true,
        event: 'payment_success',
      });

      const result = await service.handleWebhook(buildPayload(), 'secret-123');

      expect(result).toEqual({
        success: true,
        received: true,
        event: 'payment_success',
      });
    });
  });
});
