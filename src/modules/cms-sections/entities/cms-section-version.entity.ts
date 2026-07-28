import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { CmsSection } from './cms-section.entity';

@Entity('cms_section_versions')
@Unique('UQ_cms_section_versions_section_version', [
  'sectionId',
  'versionNumber',
])
@Check(
  'CHK_cms_section_versions_version_positive',
  '"version_number" > 0',
)
export class CmsSectionVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'section_id',
    type: 'uuid',
  })
  sectionId: string;

  @ManyToOne(() => CmsSection, (section) => section.versions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'section_id' })
  section: CmsSection;

  @Column({
    name: 'version_number',
    type: 'int',
  })
  versionNumber: number;

  @Column({
    type: 'jsonb',
  })
  snapshot: Record<string, unknown>;

  @Column({
    name: 'created_by',
    type: 'uuid',
    nullable: true,
  })
  createdBy: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;
}