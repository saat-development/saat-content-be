import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import {
  SaatMenuProduct,
  SaatMenuCheckoutRequest,
  SaatMenuCheckoutResponse,
  SaatMenuPaymentResult,
  SaatMenuWebhookEvent,
  MerchantConfig,
} from '../interfaces/saatmenu.interfaces';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';

@Injectable()
export class SaatmenuClientService {
  constructor(
    private readonly integrationMonitoringService: IntegrationMonitoringService,
  ) {}

  private readonly logger = new Logger(SaatmenuClientService.name);

  private readonly mockCatalogs: Record<ProjectCode, SaatMenuProduct[]> = {
    [ProjectCode.WATER]: [
      {
        id: 'PRODUCT_001',
        name: 'SAAT Household Water Filter',
        description: 'High-quality water filter for household use.',
        category: 'Filter',
        price: 120,
        currency: 'USD',
      },
      {
        id: 'PRODUCT_002',
        name: 'Replacement Filter',
        description: 'Replacement filter for the SAAT Household Water Filter.',
        category: 'Replacement Part',
        price: 30,
        currency: 'USD',
      },
    ],
    [ProjectCode.WASH]: [
      {
        id: 'PRODUCT_101',
        name: 'SAAT Wash Commercial Machine',
        description: 'High-performance washing machine for commercial use.',
        category: 'Machine',
        price: 950,
        currency: 'USD',
      },
      {
        id: 'PRODUCT_102',
        name: 'Wash Detergent Pack',
        description: 'Premium detergent pack for wash machines.',
        category: 'Supply',
        price: 25,
        currency: 'USD',
      },
    ],
  };

  private async writeLog(
    data: Parameters<IntegrationMonitoringService['createLog']>[0],
  ): Promise<void> {
    try {
      await this.integrationMonitoringService.createLog(data);
    } catch (error) {
      this.logger.error('Failed to write integration log', error);
    }
  }

  private getCatalog(config: MerchantConfig): SaatMenuProduct[] {
    const catalog = this.mockCatalogs[config.project];

    if (!catalog) {
      throw new NotFoundException(
        `No catalog found for project: ${config.project}`,
      );
    }

    return catalog;
  }

  async getProducts(
    config: MerchantConfig,
    filters?: { search?: string; category?: string },
  ): Promise<SaatMenuProduct[]> {
    const startTime = Date.now();

    try {
      this.logger.log(`Fetching products for merchant: ${config.merchantId}`);
      let products = [...this.getCatalog(config)];

      if (filters?.category) {
        products = products.filter(
          (product) => product.category === filters.category,
        );
      }

      if (filters?.search) {
        const search = filters.search.toLowerCase();

        products = products.filter(
          (product) =>
            product.name.toLowerCase().includes(search) ||
            (product.description ?? '').toLowerCase().includes(search),
        );
      }

      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCTS',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: 'Products retrieved successfully',
      });

      return products;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCTS',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 500,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  async getProductDetails(
    config: MerchantConfig,
    productId: string,
  ): Promise<SaatMenuProduct> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Getting details for product ${productId} for merchant: ${config.merchantId}`,
      );

      const product = this.getCatalog(config).find(
        (item) => item.id === productId,
      );

      if (!product) {
        throw new NotFoundException(
          `Product ${productId} not found for merchant: ${config.merchantId}`,
        );
      }

      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCT_DETAIL',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: `Retrieved product ${productId}`,
      });

      return product;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'GET_PRODUCT_DETAIL',
        result: IntegrationResult.FAILURE,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 500,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  async checkout(
    config: MerchantConfig,
    request: SaatMenuCheckoutRequest,
  ): Promise<SaatMenuCheckoutResponse> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Initiating checkout for product ${request.productId} for merchant: ${config.merchantId}`,
      );

      const product = this.getCatalog(config).find(
        (item) => item.id === request.productId,
      );

      if (!product) {
        throw new NotFoundException(
          `Product ${request.productId} not found for merchant: ${config.merchantId}`,
        );
      }

      const response: SaatMenuCheckoutResponse = {
        checkoutUrl: `https://saatmenu.com/checkout/${request.productId}`,
        sessionId: 'MOCK_SESSION_001',
        status: 'PENDING',
      };

      await this.writeLog({
        project: config.project,
        operation: 'CHECKOUT',
        result: IntegrationResult.SUCCESS,
        connectionStatus: ConnectionStatus.CONNECTED,
        httpStatus: 200,
        responseTimeMs: Date.now() - startTime,
        message: 'Checkout session created',
      });

      return response;
    } catch (error) {
      await this.writeLog({
        project: config.project,
        operation: 'CHECKOUT',
        result: IntegrationResult.FAILURE,
        connectionStatus:
          error instanceof NotFoundException
            ? ConnectionStatus.CONNECTED
            : ConnectionStatus.DISCONNECTED,
        httpStatus: error instanceof NotFoundException ? 404 : 500,
        responseTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      });

      throw error;
    }
  }

  async paymentResult(
    config: MerchantConfig,
    data: Record<string, unknown>,
  ): Promise<SaatMenuPaymentResult> {
    if (!data || Object.keys(data).length === 0) {
      this.logger.log('No payment data provided');
    }

    await this.writeLog({
      project: config.project,
      operation: 'PAYMENT_RESULT',
      result: IntegrationResult.SUCCESS,
      connectionStatus: ConnectionStatus.CONNECTED,
      httpStatus: 200,
      message: 'Payment result received',
    });

    return {
      status: 'SUCCESS',
      referenceId: 'MOCK_REFERENCE_001',
      transactionId: 'MOCK_TRANSACTION_001',
      message: 'Payment processed successfully.',
    };
  }

  async webhook(
    config: MerchantConfig,
    payload: SaatMenuWebhookEvent,
  ): Promise<{ success: boolean; received: boolean; event: string }> {
    this.logger.log(`Processing webhook for merchant: ${config.merchantId}`);

    await this.writeLog({
      project: config.project,
      operation: 'WEBHOOK',
      result: IntegrationResult.SUCCESS,
      connectionStatus: ConnectionStatus.CONNECTED,
      httpStatus: 200,
      message: `Webhook event: ${payload.event}`,
    });

    return {
      success: true,
      received: true,
      event: payload.event,
    };
  }
}
