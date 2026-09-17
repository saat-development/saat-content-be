import { Injectable } from '@nestjs/common';
import { OrderRequestDto } from '../dto/order-request.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { MapperService } from './mapper.service';
import { SaatMenuOrderRequest } from '../interfaces/saatmenu.interfaces';

@Injectable()
export class OrderService {
  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly mapperService: MapperService,
  ) {}

  async placeOrder(requestDto: OrderRequestDto) {
    const merchantConfig = await this.merchantResolverService.resolve(
      requestDto.project,
    );
    const orderRequest: SaatMenuOrderRequest = {
      project: requestDto.project,
      productId: requestDto.productId,
      productVariantId: requestDto.productVariantId,
      quantity: requestDto.quantity,
      customerName: requestDto.customerName,
      customerPhone: requestDto.customerPhone,
      idempotencyKey: requestDto.idempotencyKey,
    };
    const invoice = await this.saatmenuClientService.placeOrder(
      merchantConfig,
      orderRequest,
    );
    return this.mapperService.mapInvoice(invoice);
  }
}
