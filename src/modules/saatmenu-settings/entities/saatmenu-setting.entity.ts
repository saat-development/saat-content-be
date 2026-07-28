import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { ConnectionStatus } from '../../../common/enums/connection-status.enum';
import { User } from '../../users/entities/user.entity';

@Entity('saatmenu_settings')
@Unique('UQ_saatmenu_settings_project', ['project'])
export class SaatMenuSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ name: 'merchant_id', type: 'varchar', length: 255 })
  merchantId: string;

  @Column({ name: 'api_key_encrypted', type: 'text' })
  apiKeyEncrypted: string;

  @Column({ name: 'api_base_url', type: 'varchar', length: 1000 })
  apiBaseUrl: string;

  @Column({
    name: 'webhook_url',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  webhookUrl: string | null;

  @Column({
    name: 'checkout_return_url',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  checkoutReturnUrl: string | null;

  @Column({ name: 'is_enabled', type: 'boolean', default: false })
  isEnabled: boolean;

  @Column({
    name: 'latest_connection_status',
    type: 'enum',
    enum: ConnectionStatus,
    default: ConnectionStatus.NOT_CONFIGURED,
  })
  latestConnectionStatus: ConnectionStatus;

  @Column({ name: 'last_checked_at', type: 'timestamptz', nullable: true })
  lastCheckedAt: Date | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by' })
  updater: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
