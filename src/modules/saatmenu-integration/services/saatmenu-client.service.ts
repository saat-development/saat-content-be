import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import {
  SaatMenuProduct,
  SaatMenuCheckoutRequest,
  SaatMenuCheckoutResponse,
  SaatMenuPaymentResult,
  SaatMenuWebhookEvent,
  MerchantConfig,
} from '../interfaces/saatmenu.interfaces';

@Injectable()
export class SaatmenuClientService {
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
    this.logger.log(`Fetching products for merchant: ${config.merchantId}`);
    let products = [...this.getCatalog(config)];

    if (filters?.category) {
      products = products.filter(
        (product) => product.category === filters.category,
      );
    }

    if (filters?.search) {
      const searchTerm = filters.search.toLowerCase();
      products = products.filter(
        (product) =>
          product.name.toLowerCase().includes(searchTerm) ||
          (product.description ?? '').toLowerCase().includes(searchTerm),
      );
    }

    return Promise.resolve(products);
  }

  async getProductDetails(
    config: MerchantConfig,
    productId: string,
  ): Promise<SaatMenuProduct> {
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
    return Promise.resolve(product);
  }

  async checkout(
    config: MerchantConfig,
    request: SaatMenuCheckoutRequest,
  ): Promise<SaatMenuCheckoutResponse> {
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
    return Promise.resolve({
      checkoutUrl: `https://saatmenu.com/checkout/${request.productId}`,
      sessionId: 'MOCK_SESSION_001',
      status: 'PENDING',
    });
  }

  paymentResult(
    config: MerchantConfig,
    data: unknown,
  ): Promise<SaatMenuPaymentResult> {
    this.logger.log(
      `Processing payment result for merchant: ${config.merchantId}`,
      data,
    );
    return Promise.resolve({
      status: 'SUCCESS',
      transactionId: 'MOCK_TRANSACTION_001',
      message: 'Payment processed successfully.',
    });
  }

  webhook(
    config: MerchantConfig,
    payload: SaatMenuWebhookEvent,
  ): Promise<{ success: boolean; received: boolean; event: string }> {
    this.logger.log(`Processing webhook for merchant: ${config.merchantId}`);
    return Promise.resolve({
      success: true,
      received: true,
      event: payload.event,
    });
  }
}
