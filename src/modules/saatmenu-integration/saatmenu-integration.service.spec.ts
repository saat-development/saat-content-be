import { ProjectCode } from '../../common/enums/project-code.enum';
import { SaatmenuIntegrationService } from './saatmenu-integration.service';
import { ProductService } from './services/product.service';
import { CheckoutService } from './services/checkout.service';
import { OrderService } from './services/order.service';
import { PaymentCallbackService } from './services/payment-callback.service';
import { WebhookHandlerService } from './services/webhook-handler.service';

describe('SaatmenuIntegrationService', () => {
  let service: SaatmenuIntegrationService;
  let productService: {
    getProducts: jest.Mock;
    getCategories: jest.Mock;
    getProductDetail: jest.Mock;
  };
  let checkoutService: { checkout: jest.Mock };
  let orderService: { placeOrder: jest.Mock };
  let paymentCallbackService: { handlePaymentCallback: jest.Mock };
  let webhookHandlerService: { handleWebhook: jest.Mock };

  beforeEach(() => {
    productService = {
      getProducts: jest
        .fn()
        .mockResolvedValue({ data: [], page: 1, limit: 20 }),
      getCategories: jest.fn().mockResolvedValue(['Filter']),
      getProductDetail: jest.fn().mockResolvedValue({ id: 'PRODUCT_001' }),
    };
    checkoutService = {
      checkout: jest.fn().mockResolvedValue({ status: 'PENDING' }),
    };
    orderService = {
      placeOrder: jest.fn().mockResolvedValue({ orderId: 'ORDER_001' }),
    };
    paymentCallbackService = {
      handlePaymentCallback: jest.fn().mockResolvedValue({ status: 'SUCCESS' }),
    };
    webhookHandlerService = {
      handleWebhook: jest.fn().mockResolvedValue({ received: true }),
    };

    service = new SaatmenuIntegrationService(
      productService as unknown as ProductService,
      checkoutService as unknown as CheckoutService,
      orderService as unknown as OrderService,
      paymentCallbackService as unknown as PaymentCallbackService,
      webhookHandlerService as unknown as WebhookHandlerService,
    );
  });

  it('delegates getProducts to ProductService', async () => {
    const query = { project: ProjectCode.WATER, page: 1, limit: 20 } as any;

    const result = await service.getProducts(query);

    expect(productService.getProducts).toHaveBeenCalledWith(query);
    expect(result).toEqual({ data: [], page: 1, limit: 20 });
  });

  it('delegates getCategories to ProductService', async () => {
    const result = await service.getCategories(ProjectCode.WASH);

    expect(productService.getCategories).toHaveBeenCalledWith(ProjectCode.WASH);
    expect(result).toEqual(['Filter']);
  });

  it('delegates getProductDetail to ProductService', async () => {
    const result = await service.getProductDetail(
      ProjectCode.WATER,
      'PRODUCT_001',
    );

    expect(productService.getProductDetail).toHaveBeenCalledWith(
      ProjectCode.WATER,
      'PRODUCT_001',
    );
    expect(result).toEqual({ id: 'PRODUCT_001' });
  });

  it('delegates checkout to CheckoutService', async () => {
    const requestDto = {
      project: ProjectCode.WATER,
      productId: 'PRODUCT_001',
      quantity: 1,
    } as any;

    const result = await service.checkout(requestDto);

    expect(checkoutService.checkout).toHaveBeenCalledWith(requestDto);
    expect(result).toEqual({ status: 'PENDING' });
  });

  it('delegates paymentCallback to PaymentCallbackService', async () => {
    const callbackDto = { transactionId: 'TXN_1' } as any;

    const result = await service.paymentCallback(callbackDto);

    expect(paymentCallbackService.handlePaymentCallback).toHaveBeenCalledWith(
      callbackDto,
    );
    expect(result).toEqual({ status: 'SUCCESS' });
  });

  it('delegates webhookHandler to WebhookHandlerService, forwarding the signature', async () => {
    const payload = { event: 'payment_success' } as any;

    const result = await service.webhookHandler(payload, 'sig-123');

    expect(webhookHandlerService.handleWebhook).toHaveBeenCalledWith(
      payload,
      'sig-123',
    );
    expect(result).toEqual({ received: true });
  });
});
