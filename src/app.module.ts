import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OwnersModule } from './modules/owners/owners.module';
import { BranchesModule } from './modules/branches/branches.module';
import { MachinesModule } from './modules/machines/machines.module';
import { QrModule } from './modules/qr/qr.module';
import { ProductsModule } from './modules/products/products.module';
import { OrdersModule } from './modules/orders/orders.module';
import { UsageModule } from './modules/usage/usage.module';
import { RevenueModule } from './modules/revenue/revenue.module';
import { InvestorsModule } from './modules/investors/investors.module';
import { RevenueSplitModule } from './modules/revenue-split/revenue-split.module';
import { PayoutsModule } from './modules/payouts/payouts.module';
import { CmsModule } from './modules/cms/cms.module';
import { OwnerPagesModule } from './modules/owner-pages/owner-pages.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { ReportsModule } from './modules/reports/reports.module';
import { MediaModule } from './modules/media/media.module';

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
    OwnersModule,
    BranchesModule,
    MachinesModule,
    QrModule,
    ProductsModule,
    OrdersModule,
    UsageModule,
    RevenueModule,
    InvestorsModule,
    RevenueSplitModule,
    PayoutsModule,
    CmsModule,
    OwnerPagesModule,
    RemindersModule,
    ReportsModule,
    MediaModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
