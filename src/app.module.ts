import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MediaModule } from './modules/media/media.module';
import { SiteSettingsModule } from './modules/site-settings/site-settings.module';
import { SaatmenuSettingsModule } from './modules/saatmenu-settings/saatmenu-settings.module';
import { SaatmenuIntegrationModule } from './modules/saatmenu-integration/saatmenu-integration.module';
import { IntegrationMonitoringModule } from './modules/integration-monitoring/integration-monitoring.module';
import { PublicContentModule } from './modules/public-content/public-content.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';


@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USERNAME', 'postgres'),
        password: config.get<string>('DB_PASSWORD', 'postgres'),
        database: config.get<string>('DB_DATABASE', 'app'),
        autoLoadEntities: true,
        synchronize: config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
      }),
    }),
    AuthModule,
    UsersModule,
    MediaModule,
    SiteSettingsModule,
    SaatmenuSettingsModule,
    SaatmenuIntegrationModule,
    IntegrationMonitoringModule,
    PublicContentModule,
    AuditLogsModule,
    AnalyticsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
