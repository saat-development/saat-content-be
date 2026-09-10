import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Headers,
} from '@nestjs/common';
import { SaatmenuIntegrationService } from './saatmenu-integration.service';
import { CheckoutRequestDto } from './dto/checkout-request.dto';
import { OrderRequestDto } from './dto/order-request.dto';
import { PaymentCallbackDto } from './dto/payment-callback.dto';
import { CategoryListQueryDto } from './dto/category-list-query.dto';
import { ProductDetailQueryDto } from './dto/product-detail-query.dto';
import { ProductListQueryDto } from './dto/product-list-query.dto';
import { WebhookPayloadDto } from './dto/webhook-payload.dto';

@Controller('saatmenu-integration')
export class SaatmenuIntegrationController {
  constructor(
    private readonly saatmenuIntegrationService: SaatmenuIntegrationService,
  ) {}

  @Get('products')
  getProducts(@Query() query: ProductListQueryDto) {
    return this.saatmenuIntegrationService.getProducts(query);
  }

  @Get('categories')
  getCategories(@Query() query: CategoryListQueryDto) {
    return this.saatmenuIntegrationService.getCategories(query.project);
  }

  @Get('products/:id')
  getProductDetail(
    @Query() query: ProductDetailQueryDto,
    @Param('id') productId: string,
  ) {
    return this.saatmenuIntegrationService.getProductDetail(
      query.project,
      productId,
    );
  }

  @Post('checkout')
  checkout(@Body() requestDto: CheckoutRequestDto) {
    return this.saatmenuIntegrationService.checkout(requestDto);
  }

  @Post('orders')
  placeOrder(@Body() requestDto: OrderRequestDto) {
    return this.saatmenuIntegrationService.placeOrder(requestDto);
  }

  @Post('payment-result')
  paymentResult(@Body() callbackDto: PaymentCallbackDto) {
    return this.saatmenuIntegrationService.paymentCallback(callbackDto);
  }

  @Post('webhook')
  webhookHandler(
    @Headers('x-webhook-signature') signature: string,
    @Body() payload: WebhookPayloadDto,
  ) {
    return this.saatmenuIntegrationService.webhookHandler(payload, signature);
  }
}
