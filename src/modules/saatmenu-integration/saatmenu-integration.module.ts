import { Module } from '@nestjs/common';
import { SaatmenuIntegrationService } from './saatmenu-integration.service';
import { SaatmenuIntegrationController } from './saatmenu-integration.controller';
import { AdminSaatmenuIntegrationController } from './admin-saatmenu-integration.controller';
import { ProductService } from './services/product.service';
import { CheckoutService } from './services/checkout.service';
import { OrderService } from './services/order.service';
import { MapperService } from './services/mapper.service';
import { MerchantResolverService } from './services/merchant-resolver.service';
import { SaatmenuClientService } from './services/saatmenu-client.service';
import { ConnectionTestService } from './services/connection-test.service';
import { PaymentCallbackService } from './services/payment-callback.service';
import { WebhookHandlerService } from './services/webhook-handler.service';
import { IntegrationMonitoringModule } from '../integration-monitoring/integration-monitoring.module';
import { SaatmenuSettingsModule } from '../saatmenu-settings/saatmenu-settings.module';

@Module({
  imports: [IntegrationMonitoringModule, SaatmenuSettingsModule],
  controllers: [
    SaatmenuIntegrationController,
    AdminSaatmenuIntegrationController,
  ],
  providers: [
    SaatmenuIntegrationService,
    ProductService,
    CheckoutService,
    OrderService,
    MapperService,
    MerchantResolverService,
    SaatmenuClientService,
    ConnectionTestService,
    PaymentCallbackService,
    WebhookHandlerService,
  ],
  exports: [SaatmenuIntegrationService],
})
export class SaatmenuIntegrationModule {}
