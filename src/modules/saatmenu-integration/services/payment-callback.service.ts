import { Injectable } from '@nestjs/common';
import { PaymentResultDto } from '../dto/payment-result.dto';
import { PaymentCallbackDto } from '../dto/payment-callback.dto';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';
import { MapperService } from './mapper.service';

@Injectable()
export class PaymentCallbackService {
  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly mapperService: MapperService,
  ) {}

  async handlePaymentCallback(
    callbackDto: PaymentCallbackDto,
  ): Promise<PaymentResultDto> {
    const merchantConfig = await this.merchantResolverService.resolve(
      callbackDto.project,
    );
    const paymentResult = await this.saatmenuClientService.paymentResult(
      merchantConfig,
      callbackDto.data ?? {},
    );
    return this.mapperService.mapPaymentResult(paymentResult);
  }
}
