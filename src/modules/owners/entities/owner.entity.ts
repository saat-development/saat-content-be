import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { Branch } from '../../branches/entities/branch.entity';
import { Machine } from '../../machines/entities/machine.entity';
import { User } from '../../users/entities/user.entity';

@Entity('owners')
@Unique(['userId', 'project']) // one owner record per project per user
export class Owner {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  code: string; // OWN-1050

  @Column({ name: 'business_name' })
  businessName: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @ManyToOne(() => User, (user) => user.owners)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @OneToMany(() => Branch, (branch) => branch.owner)
  branches: Branch[];

  @OneToMany(() => Machine, (machine) => machine.owner)
  machines: Machine[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}