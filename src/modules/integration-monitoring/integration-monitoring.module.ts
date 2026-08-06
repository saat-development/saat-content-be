import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaatMenuIntegrationLog } from './entities/saatmenu-integration-log.entity';
import { IntegrationMonitoringController } from './integration-monitoring.controller';
import { IntegrationMonitoringService } from './integration-monitoring.service';

@Module({
  imports: [TypeOrmModule.forFeature([SaatMenuIntegrationLog])],
  controllers: [IntegrationMonitoringController],
  providers: [IntegrationMonitoringService],
  exports: [IntegrationMonitoringService],
})
export class IntegrationMonitoringModule {}
