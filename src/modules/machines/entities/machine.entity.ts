import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { Branch } from '../../branches/entities/branch.entity';
import { Owner } from '../../owners/entities/owner.entity';

export enum MachineType {
  WATER_VENDING = 'WATER_VENDING',
  WASH_BUSINESS = 'WASH_BUSINESS',
  WASH_HOME = 'WASH_HOME',
}

export enum ConnectivityMode {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
}

export enum MachineStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  MAINTENANCE = 'MAINTENANCE',
}

@Entity('machines')
export class Machine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'serial_number', unique: true })
  serialNumber: string;

  @Column()
  model: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ type: 'enum', enum: MachineType })
  type: MachineType;

  @Column({ type: 'enum', enum: ConnectivityMode, default: ConnectivityMode.OFFLINE })
  mode: ConnectivityMode;

  @Column({ type: 'enum', enum: MachineStatus, default: MachineStatus.OFFLINE })
  status: MachineStatus;

  @Column({ name: 'purchase_date', type: 'date', nullable: true })
  purchaseDate: string | null;

  @Column({ name: 'installation_date', type: 'date', nullable: true })
  installationDate: string | null;

  @Column({ name: 'warranty_months', type: 'int', nullable: true })
  warrantyMonths: number | null;

  @Column({ name: 'price_setting', type: 'numeric', precision: 10, scale: 2, nullable: true })
  priceSetting: string | null; // wash: price per cycle

  @Column({ name: 'duration_minutes', type: 'int', nullable: true })
  durationMinutes: number | null; // wash: cycle length

  @Column({ name: 'qr_code_url', type: 'varchar', nullable: true })
  qrCodeUrl: string | null;

  @ManyToOne(() => Owner, (owner) => owner.machines, { nullable: true })
  @JoinColumn({ name: 'owner_id' })
  owner: Owner | null;

  @Column({ name: 'owner_id', type: 'uuid', nullable: true })
  ownerId: string | null;

  @ManyToOne(() => Branch, (branch) => branch.machines, { nullable: true })
  @JoinColumn({ name: 'branch_id' })
  branch: Branch | null;

  @Column({ name: 'branch_id', type: 'uuid', nullable: true })
  branchId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}