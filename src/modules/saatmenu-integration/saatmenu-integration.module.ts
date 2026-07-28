import { Module } from '@nestjs/common';
import { SaatmenuIntegrationController } from './saatmenu-integration.controller';
import { SaatmenuIntegrationService } from './saatmenu-integration.service';
import { SaatmenuSettingsModule } from '../saatmenu-settings/saatmenu-settings.module';
import { IntegrationMonitoringModule } from '../integration-monitoring/integration-monitoring.module';

@Module({
  imports: [SaatmenuSettingsModule, IntegrationMonitoringModule],
  controllers: [SaatmenuIntegrationController],
  providers: [SaatmenuIntegrationService],
  exports: [SaatmenuIntegrationService],
})
export class SaatmenuIntegrationModule {}