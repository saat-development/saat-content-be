import { NotFoundException } from '@nestjs/common';

import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';
import { MerchantConfig } from '../interfaces/saatmenu.interfaces';
import { SaatmenuClientService } from './saatmenu-client.service';

describe('SaatmenuClientService', () => {
  let service: SaatmenuClientService;
  let monitoring: { createLog: jest.Mock };

  const waterConfig: MerchantConfig = {
    project: ProjectCode.WATER,
    merchantId: 'MERCHANT_001',
    apiKey: 'key',
    baseUrl: 'https://api.saatmenu.com',
  };

  beforeEach(() => {
    monitoring = { createLog: jest.fn().mockResolvedValue(undefined) };
    service = new SaatmenuClientService(
      monitoring as unknown as IntegrationMonitoringService,
    );
  });

  describe('getProducts', () => {
    it('returns the full catalog for a configured project', async () => {
      const products = await service.getProducts(waterConfig);

      expect(products.map((p) => p.id)).toEqual(['PRODUCT_001', 'PRODUCT_002']);
    });

    it('filters by exact category match', async () => {
      const products = await service.getProducts(waterConfig, {
        category: 'Filter',
      });

      expect(products.map((p) => p.id)).toEqual(['PRODUCT_001']);
    });

    it('returns no products for an unmatched category', async () => {
      const products = await service.getProducts(waterConfig, {
        category: 'Nonexistent',
      });

      expect(products).toEqual([]);
    });

    it.each([
      ['FILTER', ['PRODUCT_001', 'PRODUCT_002']],
      ['REPLACEMENT', ['PRODUCT_002']],
      ['household', ['PRODUCT_001', 'PRODUCT_002']],
    ])(
      'matches search %s case-insensitively against name or description',
      async (search, expected) => {
        const products = await service.getProducts(waterConfig, { search });

        expect(products.map((p) => p.id)).toEqual(expected);
      },
    );

    it('does not mutate the internal catalog between calls', async () => {
      await service.getProducts(waterConfig, { category: 'Filter' });
      const all = await service.getProducts(waterConfig);

      expect(all).toHaveLength(2);
    });

    it('writes a SUCCESS log on completion', async () => {
      await service.getProducts(waterConfig);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          project: ProjectCode.WATER,
          operation: 'GET_PRODUCTS',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException and writes a 404 FAILURE log for an unconfigured project', async () => {
      const unknown = {
        ...waterConfig,
        project: 'UNKNOWN',
      } as unknown as MerchantConfig;

      await expect(service.getProducts(unknown)).rejects.toThrow(
        NotFoundException,
      );
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 404,
        }),
      );
    });

    it('swallows monitoring failures and still returns products', async () => {
      monitoring.createLog.mockRejectedValue(new Error('db down'));

      const products = await service.getProducts(waterConfig);

      expect(products).toHaveLength(2);
    });
  });

  describe('getProductDetails', () => {
    it('returns the matching product', async () => {
      const product = await service.getProductDetails(
        waterConfig,
        'PRODUCT_002',
      );

      expect(product.name).toBe('Replacement Filter');
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'GET_PRODUCT_DETAIL',
          result: IntegrationResult.SUCCESS,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException and writes a 404 FAILURE log for an unknown product id', async () => {
      await expect(
        service.getProductDetails(waterConfig, 'MISSING'),
      ).rejects.toThrow(/MISSING/);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'GET_PRODUCT_DETAIL',
          result: IntegrationResult.FAILURE,
          httpStatus: 404,
        }),
      );
    });
  });

  describe('checkout', () => {
    const request = {
      project: ProjectCode.WATER,
      productId: 'PRODUCT_001',
      quantity: 1,
    };

    it('creates a pending checkout session for an existing product', async () => {
      const response = await service.checkout(waterConfig, request);

      expect(response).toEqual({
        checkoutUrl: 'https://saatmenu.com/checkout/PRODUCT_001',
        sessionId: expect.any(String),
        status: 'PENDING',
      });
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });

    it('throws NotFoundException with a CONNECTED 404 log for an unknown product', async () => {
      await expect(
        service.checkout(waterConfig, { ...request, productId: 'MISSING' }),
      ).rejects.toThrow(NotFoundException);

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 404,
        }),
      );
    });

    it('writes a FAILURE log when the project has no catalog', async () => {
      const unknown = {
        ...waterConfig,
        project: 'UNKNOWN',
      } as unknown as MerchantConfig;

      await expect(service.checkout(unknown, request)).rejects.toThrow(
        NotFoundException,
      );
      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'CHECKOUT',
          result: IntegrationResult.FAILURE,
          httpStatus: 404,
        }),
      );
    });
  });

  describe('paymentResult', () => {
    it('returns the mocked successful payment result regardless of payload', async () => {
      const result = await service.paymentResult(waterConfig, {});

      expect(result.status).toBe('SUCCESS');
      expect(result.referenceId).toBe('MOCK_REFERENCE_001');
      expect(result.transactionId).toBe('MOCK_TRANSACTION_001');
    });

    it('logs the PAYMENT_RESULT operation as successful', async () => {
      await service.paymentResult(waterConfig, { transactionId: 'TXN_1' });

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'PAYMENT_RESULT',
          result: IntegrationResult.SUCCESS,
          connectionStatus: ConnectionStatus.CONNECTED,
          httpStatus: 200,
        }),
      );
    });
  });

  describe('webhook', () => {
    it('echoes the received event', async () => {
      const response = await service.webhook(waterConfig, {
        event: 'payment_success',
      });

      expect(response).toEqual({
        success: true,
        received: true,
        event: 'payment_success',
      });
    });

    it('logs the WEBHOOK operation including the event name', async () => {
      await service.webhook(waterConfig, { event: 'payment_failure' });

      expect(monitoring.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'WEBHOOK',
          result: IntegrationResult.SUCCESS,
          message: 'Webhook event: payment_failure',
        }),
      );
    });
  });
});
