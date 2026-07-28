import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { IntegrationResult } from '../../../common/enums/integration-result.enum';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';

@Entity('saatmenu_integration_logs')
@Check(
  'CHK_saatmenu_integration_logs_response_time',
  '(response_time_ms IS NULL OR response_time_ms >= 0)',
)
@Check(
  'CHK_saatmenu_integration_logs_http_status',
  '(http_status IS NULL OR (http_status >= 100 AND http_status <= 599))',
)
export class SaatMenuIntegrationLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ type: 'varchar', length: 100 })
  operation: string;

  @Column({ type: 'enum', enum: IntegrationResult })
  result: IntegrationResult;

  @Column({
    name: 'connection_status',
    type: 'enum',
    enum: ConnectionStatus,
    nullable: true,
  })
  connectionStatus: ConnectionStatus | null;

  @Column({ name: 'http_status', type: 'int', nullable: true })
  httpStatus: number | null;

  @Column({
    name: 'external_code',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  externalCode: string | null;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  @Column({ name: 'response_time_ms', type: 'int', nullable: true })
  responseTimeMs: number | null;

  @Column({ name: 'correlation_id', type: 'uuid', nullable: true })
  correlationId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
