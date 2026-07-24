import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Unique,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';

@Entity('cms_sections')
@Unique(['project', 'key'])
export class CmsSection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column()
  key: string; // 'hero', 'about', 'faq'

  @Column({ nullable: true })
  title?: string;

  @Column({ type: 'jsonb', default: {} })
  content: Record<string, any>;

  @Column({ default: true })
  visible: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
