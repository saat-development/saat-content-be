import { Injectable } from '@nestjs/common';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { CheckoutRequestDto } from './dto/checkout-request.dto';
import { OrderRequestDto } from './dto/order-request.dto';
import { PaymentCallbackDto } from './dto/payment-callback.dto';
import { ProductListQueryDto } from './dto/product-list-query.dto';
import { WebhookPayloadDto } from './dto/webhook-payload.dto';
import { ProductService } from './services/product.service';
import { CheckoutService } from './services/checkout.service';
import { OrderService } from './services/order.service';
import { PaymentCallbackService } from './services/payment-callback.service';
import { WebhookHandlerService } from './services/webhook-handler.service';

@Injectable()
export class SaatmenuIntegrationService {
  constructor(
    private readonly productService: ProductService,
    private readonly checkoutService: CheckoutService,
    private readonly orderService: OrderService,
    private readonly paymentCallbackService: PaymentCallbackService,
    private readonly webhookHandlerService: WebhookHandlerService,
  ) {}

  getProducts(query: ProductListQueryDto) {
    return this.productService.getProducts(query);
  }

  getCategories(project: ProjectCode) {
    return this.productService.getCategories(project);
  }

  getProductDetail(project: ProjectCode, productId: string) {
    return this.productService.getProductDetail(project, productId);
  }

  checkout(requestDto: CheckoutRequestDto) {
    return this.checkoutService.checkout(requestDto);
  }

  placeOrder(requestDto: OrderRequestDto) {
    return this.orderService.placeOrder(requestDto);
  }

  paymentCallback(callbackDto: PaymentCallbackDto) {
    return this.paymentCallbackService.handlePaymentCallback(callbackDto);
  }

  webhookHandler(payload: WebhookPayloadDto, signature?: string) {
    return this.webhookHandlerService.handleWebhook(payload, signature);
  }
}
