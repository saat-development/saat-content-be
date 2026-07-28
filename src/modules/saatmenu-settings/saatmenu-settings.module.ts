import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaatMenuSetting } from './entities/saatmenu-setting.entity';
import { SaatmenuSettingsController } from './saatmenu-settings.controller';
import { SaatmenuSettingsService } from './saatmenu-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([SaatMenuSetting])],
  controllers: [SaatmenuSettingsController],
  providers: [SaatmenuSettingsService],
  exports: [SaatmenuSettingsService],
})
export class SaatmenuSettingsModule {}