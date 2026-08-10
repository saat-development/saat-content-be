import { Module } from '@nestjs/common';
import { SaatmenuIntegrationService } from './saatmenu-integration.service';
import { SaatmenuIntegrationController } from './saatmenu-integration.controller';
import { ProductService } from './services/product.service';
import { CheckoutService } from './services/checkout.service';
import { MapperService } from './services/mapper.service';
import { MerchantResolverService } from './services/merchant-resolver.service';
import { SaatmenuClientService } from './services/saatmenu-client.service';
import { PaymentCallbackService } from './services/payment-callback.service';
import { WebhookHandlerService } from './services/webhook-handler.service';
import { IntegrationMonitoringModule } from '../integration-monitoring/integration-monitoring.module';
import { SaatmenuSettingsModule } from '../saatmenu-settings/saatmenu-settings.module';

@Module({
  imports: [IntegrationMonitoringModule, SaatmenuSettingsModule],
  controllers: [SaatmenuIntegrationController],
  providers: [
    SaatmenuIntegrationService,
    ProductService,
    CheckoutService,
    MapperService,
    MerchantResolverService,
    SaatmenuClientService,
    PaymentCallbackService,
    WebhookHandlerService,
  ],
  exports: [SaatmenuIntegrationService],
})
export class SaatmenuIntegrationModule {}
