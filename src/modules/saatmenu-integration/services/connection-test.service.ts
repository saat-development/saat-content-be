import { HttpException, Injectable } from '@nestjs/common';

import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { HealthResponseDto } from '../../integration-monitoring/dto/health-response.dto';
import { SaatmenuSettingsService } from '../../saatmenu-settings/saatmenu-settings.service';
import { MerchantResolverService } from './merchant-resolver.service';
import { SaatmenuClientService } from './saatmenu-client.service';

const DISABLED_CODE = 'SAATMENU_INTEGRATION_DISABLED';

@Injectable()
export class ConnectionTestService {
  constructor(
    private readonly merchantResolverService: MerchantResolverService,
    private readonly saatmenuClientService: SaatmenuClientService,
    private readonly saatmenuSettingsService: SaatmenuSettingsService,
  ) {}

  async testConnection(project: ProjectCode): Promise<HealthResponseDto> {
    let config: Awaited<ReturnType<MerchantResolverService['resolve']>>;

    try {
      config = await this.merchantResolverService.resolve(project);
    } catch (error) {
      return {
        status: this.isDisabledError(error)
          ? ConnectionStatus.DISCONNECTED
          : ConnectionStatus.NOT_CONFIGURED,
        provider: 'SaatMenu',
        lastChecked: new Date(),
        message: this.extractMessage(error),
      };
    }

    const result = await this.saatmenuClientService.testConnection(config);

    await this.saatmenuSettingsService
      .recordConnectionCheck(project, result.status, result.lastChecked)
      .catch(() => undefined);

    return result;
  }

  private isDisabledError(error: unknown): boolean {
    if (!(error instanceof HttpException)) {
      return false;
    }

    const response = error.getResponse();

    return (
      typeof response === 'object' &&
      response !== null &&
      (response as { code?: string }).code === DISABLED_CODE
    );
  }

  private extractMessage(error: unknown): string {
    if (error instanceof HttpException) {
      const response = error.getResponse();

      if (
        typeof response === 'object' &&
        response !== null &&
        'message' in response
      ) {
        return String(response.message);
      }
    }

    return error instanceof Error
      ? error.message
      : 'SaatMenu integration is not available';
  }
}
