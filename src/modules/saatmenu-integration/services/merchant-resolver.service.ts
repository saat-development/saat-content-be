import { Injectable, Logger } from '@nestjs/common';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { MerchantConfig } from '../interfaces/saatmenu.interfaces';

@Injectable()
export class MerchantResolverService {
  private readonly logger = new Logger(MerchantResolverService.name);

  resolve(project: ProjectCode | string | undefined): MerchantConfig {
    const normalizedProject = this.normalizeProject(project);

    switch (normalizedProject) {
      case ProjectCode.WATER:
        return {
          project: ProjectCode.WATER,
          merchantId: 'SAAT_WATER_MERCHANT_ID',
          apiKey: 'SAAT_WATER_API_KEY',
          baseUrl: 'SAAT_WATER_BASE_URL',
          webhookUrl: 'SAAT_WATER_WEBHOOK_URL',
          returnUrl: 'SAAT_WATER_RETURN_URL',
        };
      case ProjectCode.WASH:
        return {
          project: ProjectCode.WASH,
          merchantId: 'SAAT_WASH_MERCHANT_ID',
          apiKey: 'SAAT_WASH_API_KEY',
          baseUrl: 'SAAT_WASH_BASE_URL',
          webhookUrl: 'SAAT_WASH_WEBHOOK_URL',
          returnUrl: 'SAAT_WASH_RETURN_URL',
        };
      default:
        return this.getDefaultConfig();
    }
  }

  private normalizeProject(
    project: ProjectCode | string | undefined,
  ): ProjectCode {
    if (!project) {
      return ProjectCode.WATER;
    }

    const normalizedValue = String(project).trim().toUpperCase();

    if (normalizedValue.includes('WATER')) {
      return ProjectCode.WATER;
    }

    if (normalizedValue.includes('WASH')) {
      return ProjectCode.WASH;
    }

    return ProjectCode.WATER;
  }

  private getDefaultConfig(): MerchantConfig {
    this.logger.warn(
      'No valid project provided; defaulting to WATER merchant config.',
    );
    return {
      project: ProjectCode.WATER,
      merchantId: 'SAAT_WATER_MERCHANT_ID',
      apiKey: 'SAAT_WATER_API_KEY',
      baseUrl: 'SAAT_WATER_BASE_URL',
      webhookUrl: 'SAAT_WATER_WEBHOOK_URL',
      returnUrl: 'SAAT_WATER_RETURN_URL',
    };
  }
}
