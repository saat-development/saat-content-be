import { Injectable } from '@nestjs/common';
import { CheckoutRequestDto } from '../dto/checkout-request.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { MapperService } from './mapper.service';
import { SaatMenuCheckoutRequest } from '../interfaces/saatmenu.interfaces';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly mapperService: MapperService,
  ) {}

  async checkout(requestDto: CheckoutRequestDto) {
    const merchantResolver = await this.merchantResolverService.resolve(
      requestDto.project,
    );
    const checkoutRequest: SaatMenuCheckoutRequest = {
      project: requestDto.project,
      productId: requestDto.productId,
      quantity: requestDto.quantity ?? 1,
      customerEmail: requestDto.customerEmail,
    };
    const checkoutResponse = await this.saatmenuClientService.checkout(
      merchantResolver,
      checkoutRequest,
    );
    return this.mapperService.mapCheckoutResponse(checkoutResponse);
  }
}
