import {
  Injectable,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { MerchantConfig } from '../interfaces/saatmenu.interfaces';
import {
  SaatmenuSettingsService,
  InternalSaatMenuConfiguration,
} from '../../saatmenu-settings/saatmenu-settings.service';
import { IntegrationMonitoringService } from '../../integration-monitoring/integration-monitoring.service';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';

@Injectable()
export class MerchantResolverService {
  constructor(
    private readonly saatmenuSettingsService: SaatmenuSettingsService,
    private readonly integrationMonitoringService: IntegrationMonitoringService,
  ) {}

  async resolve(project: ProjectCode): Promise<MerchantConfig> {
    let settings: InternalSaatMenuConfiguration;

    try {
      settings =
        await this.saatmenuSettingsService.getInternalConfiguration(project);
    } catch (error) {
      if (error instanceof NotFoundException) {
        try {
          await this.integrationMonitoringService.createLog({
            project,
            operation: 'MERCHANT_RESOLVE',
            result: IntegrationResult.FAILURE,
            connectionStatus: ConnectionStatus.NOT_CONFIGURED,
            httpStatus: 503,
          });
        } catch {
          // Monitoring failure must not replace the intended response.
        }

        throw new ServiceUnavailableException({
          statusCode: 503,
          message: `SaatMenu integration is not configured for ${project}`,
          code: 'SAATMENU_INTEGRATION_NOT_CONFIGURED',
        });
      }

      throw error;
    }

    if (!settings.isEnabled) {
      try {
        await this.integrationMonitoringService.createLog({
          project,
          operation: 'MERCHANT_RESOLVE',
          result: IntegrationResult.FAILURE,
          connectionStatus: ConnectionStatus.DISCONNECTED,
          httpStatus: 503,
        });
      } catch {
        // Monitoring failure must not replace the disabled response
      }

      throw new ServiceUnavailableException({
        statusCode: 503,
        message: `SaatMenu integration is disabled for ${project}`,
        code: 'SAATMENU_INTEGRATION_DISABLED',
      });
    }

    return {
      project: settings.project,
      merchantId: settings.merchantId,
      apiKey: settings.apiKey,
      baseUrl: settings.apiBaseUrl,
      webhookUrl: settings.webhookUrl ?? undefined,
      returnUrl: settings.checkoutReturnUrl ?? undefined,
    };
  }
}
