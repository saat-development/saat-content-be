import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit-logs/entities/audit-log.entity';
import { SaatMenuSetting } from './entities/saatmenu-setting.entity';
import { SaatMenuEncryptionService } from './saatmenu-encryption.service';
import { SaatmenuSettingsController } from './saatmenu-settings.controller';
import { SaatmenuSettingsService } from './saatmenu-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([SaatMenuSetting, AuditLog])],
  controllers: [SaatmenuSettingsController],
  providers: [SaatmenuSettingsService, SaatMenuEncryptionService],
  exports: [SaatmenuSettingsService, SaatMenuEncryptionService],
})
export class SaatmenuSettingsModule {}
