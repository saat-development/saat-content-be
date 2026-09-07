import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ConnectionStatus } from '../../common/enums/connection-status.enum';
import { ProjectCode } from '../../common/enums/project-code.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { SaatMenuSettingsResponseDto } from './dto/saatmenu-settings-response.dto';
import { UpdateSaatMenuSettingsDto } from './dto/update-saatmenu-settings.dto';
import { SaatMenuSetting } from './entities/saatmenu-setting.entity';
import { SaatMenuEncryptionService } from './saatmenu-encryption.service';

export type InternalSaatMenuConfiguration = {
  project: ProjectCode;
  merchantId: string;
  apiKey: string;
  apiBaseUrl: string;
  webhookUrl: string | null;
  checkoutReturnUrl: string | null;
  isEnabled: boolean;
};

@Injectable()
export class SaatmenuSettingsService {
  constructor(
    @InjectRepository(SaatMenuSetting)
    private readonly saatmenuSettingRepository: Repository<SaatMenuSetting>,
    private readonly dataSource: DataSource,
    private readonly encryptionService: SaatMenuEncryptionService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findOne(project: ProjectCode): Promise<SaatMenuSettingsResponseDto> {
    const setting = await this.saatmenuSettingRepository.findOne({
      where: { project },
    });

    if (!setting) {
      throw new NotFoundException(
        `SaatMenu settings for ${project} were not found`,
      );
    }

    return this.toSafeResponse(setting);
  }

  async update(
    project: ProjectCode,
    dto: UpdateSaatMenuSettingsDto,
    userId: string,
  ): Promise<SaatMenuSettingsResponseDto> {
    if (!this.hasChanges(dto)) {
      throw new BadRequestException(
        'At least one SaatMenu setting field is required',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `
          SELECT pg_advisory_xact_lock(
            hashtext($1),
            hashtext($2)
          )
        `,
        ['saatmenu_settings', project],
      );

      const settingRepository = manager.getRepository(SaatMenuSetting);

      let setting = await settingRepository.findOne({
        where: { project },
        lock: { mode: 'pessimistic_write' },
      });

      const isCreating = !setting;

      if (!setting) {
        this.validateCreateRequest(dto);

        setting = settingRepository.create({
          project,
          merchantId: dto.merchantId as string,
          apiKeyEncrypted: this.encryptionService.encrypt(dto.apiKey as string),
          apiBaseUrl: dto.apiBaseUrl as string,
          webhookUrl: dto.webhookUrl ?? null,
          checkoutReturnUrl: dto.checkoutReturnUrl ?? null,
          isEnabled: dto.isEnabled ?? false,
          latestConnectionStatus: ConnectionStatus.NOT_CONFIGURED,
          lastCheckedAt: null,
          updatedBy: userId,
        });
      } else {
        const connectionConfigurationChanged =
          this.hasConnectionConfigurationChange(dto);
        this.applyUpdates(setting, dto);
        setting.updatedBy = userId;

        if (connectionConfigurationChanged) {
          setting.latestConnectionStatus = ConnectionStatus.NOT_CONFIGURED;
          setting.lastCheckedAt = null;
        }
      }

      const savedSetting = await settingRepository.save(setting);

      const changedFields = Object.entries(dto)
        .filter(([, value]) => value !== undefined)
        .map(([field]) => field);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project,
          action: isCreating
            ? 'SAATMENU_SETTINGS_CREATED'
            : 'SAATMENU_SETTINGS_UPDATED',
          entityType: 'SAATMENU_SETTING',
          entityId: savedSetting.id,
          description: `${project} SaatMenu settings ${isCreating ? 'created' : 'updated'}`,
          metadata: {
            changedFields,
            apiKeyChanged: dto.apiKey !== undefined,
          },
        },
        manager,
      );

      return this.toSafeResponse(savedSetting);
    });
  }

  /**
   * Persists the outcome of a connection test so the settings-derived
   * status (surfaced to the admin UI) reflects the real last check instead
   * of staying stuck at whatever it was set to on the last settings edit.
   * A no-op, not an error, when no settings row exists for the project yet
   * (e.g. env-fallback-only configurations in non-production environments).
   */
  async recordConnectionCheck(
    project: ProjectCode,
    status: ConnectionStatus,
    checkedAt: Date,
  ): Promise<void> {
    await this.saatmenuSettingRepository.update(
      { project },
      { latestConnectionStatus: status, lastCheckedAt: checkedAt },
    );
  }

  async getInternalConfiguration(
    project: ProjectCode,
  ): Promise<InternalSaatMenuConfiguration> {
    const setting = await this.saatmenuSettingRepository
      .createQueryBuilder('setting')
      .addSelect('setting.apiKeyEncrypted')
      .where('setting.project = :project', { project })
      .getOne();

    if (!setting) {
      throw new NotFoundException(
        `SaatMenu settings for ${project} were not found`,
      );
    }

    return {
      project: setting.project,
      merchantId: setting.merchantId,
      apiKey: this.encryptionService.decrypt(setting.apiKeyEncrypted),
      apiBaseUrl: setting.apiBaseUrl,
      webhookUrl: setting.webhookUrl,
      checkoutReturnUrl: setting.checkoutReturnUrl,
      isEnabled: setting.isEnabled,
    };
  }

  private validateCreateRequest(dto: UpdateSaatMenuSettingsDto): void {
    const missingFields: string[] = [];

    if (!dto.merchantId) {
      missingFields.push('merchantId');
    }

    if (!dto.apiKey) {
      missingFields.push('apiKey');
    }

    if (!dto.apiBaseUrl) {
      missingFields.push('apiBaseUrl');
    }

    if (missingFields.length > 0) {
      throw new BadRequestException(
        `${missingFields.join(', ')} ${
          missingFields.length === 1 ? 'is' : 'are'
        } required when creating SaatMenu settings`,
      );
    }
  }

  private applyUpdates(
    setting: SaatMenuSetting,
    dto: UpdateSaatMenuSettingsDto,
  ): void {
    if (dto.merchantId !== undefined) {
      setting.merchantId = dto.merchantId;
    }

    if (dto.apiKey !== undefined) {
      setting.apiKeyEncrypted = this.encryptionService.encrypt(dto.apiKey);
    }

    if (dto.apiBaseUrl !== undefined) {
      setting.apiBaseUrl = dto.apiBaseUrl;
    }

    if (dto.webhookUrl !== undefined) {
      setting.webhookUrl = dto.webhookUrl;
    }

    if (dto.checkoutReturnUrl !== undefined) {
      setting.checkoutReturnUrl = dto.checkoutReturnUrl;
    }

    if (dto.isEnabled !== undefined) {
      setting.isEnabled = dto.isEnabled;
    }
  }

  private hasChanges(dto: UpdateSaatMenuSettingsDto): boolean {
    return Object.values(dto).some((value) => value !== undefined);
  }

  private hasConnectionConfigurationChange(
    dto: UpdateSaatMenuSettingsDto,
  ): boolean {
    return (
      dto.merchantId !== undefined ||
      dto.apiKey !== undefined ||
      dto.apiBaseUrl !== undefined ||
      dto.webhookUrl !== undefined ||
      dto.checkoutReturnUrl !== undefined
    );
  }

  private toSafeResponse(
    setting: SaatMenuSetting,
  ): SaatMenuSettingsResponseDto {
    return {
      id: setting.id,
      project: setting.project,
      merchantId: setting.merchantId,
      apiKeyMasked: '********',
      hasApiKey: true,
      apiBaseUrl: setting.apiBaseUrl,
      webhookUrl: setting.webhookUrl,
      checkoutReturnUrl: setting.checkoutReturnUrl,
      isEnabled: setting.isEnabled,
      latestConnectionStatus: setting.latestConnectionStatus,
      lastCheckedAt: setting.lastCheckedAt,
      updatedBy: setting.updatedBy,
      createdAt: setting.createdAt,
      updatedAt: setting.updatedAt,
    };
  }
}
