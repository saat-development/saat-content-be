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
        const envConfig = this.resolveFromEnv(project);

        if (envConfig) {
          return envConfig;
        }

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

  /**
   * Local/dev fallback: when no admin-configured settings row exists for a
   * project, allow SAAT_API_URL/SAAT_API_KEY from .env to serve it. Disabled
   * unless explicitly opted into via SAAT_ALLOW_ENV_FALLBACK, and never used
   * in production, so a missing production settings row still returns the
   * proper not-configured error instead of silently routing traffic to a
   * shared test merchant. Per-project overrides (SAAT_API_KEY_<PROJECT> etc.)
   * take precedence over the generic vars so each project can use distinct
   * credentials instead of sharing one identity.
   */
  private resolveFromEnv(project: ProjectCode): MerchantConfig | null {
    if (process.env.NODE_ENV === 'production') {
      return null;
    }

    if (process.env.SAAT_ALLOW_ENV_FALLBACK !== 'true') {
      return null;
    }

    const apiUrl =
      process.env[`SAAT_API_URL_${project}`] ?? process.env.SAAT_API_URL;
    const apiKey =
      process.env[`SAAT_API_KEY_${project}`] ?? process.env.SAAT_API_KEY;
    const brand =
      process.env[`SAAT_BRAND_${project}`] ?? process.env.SAAT_BRAND;

    if (!apiUrl || !apiKey) {
      return null;
    }

    return {
      project,
      merchantId: brand || project,
      apiKey,
      baseUrl: apiUrl,
      brand: brand || undefined,
    };
  }
}
