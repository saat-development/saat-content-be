import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import type { CmsSectionSnapshot } from '../interfaces/cms-section-snapshot.interface';
import { CmsSection } from './cms-section.entity';

@Entity('cms_section_versions')
@Unique('UQ_cms_section_versions_section_version', [
  'sectionId',
  'versionNumber',
])
@Check('CHK_cms_section_versions_version_positive', '"version_number" > 0')
@Index('IDX_cms_section_versions_section_content_hash', [
  'sectionId',
  'contentHash',
])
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
  snapshot: CmsSectionSnapshot;

  /** SHA-256 hex digest of the canonicalized snapshot content, used to detect that this version's content is a duplicate of another version's so rollback can reuse an existing version instead of writing a new one. Null on rows written before this column existed — never backfilled, so those rows are simply invisible to the dedup lookup. */
  @Column({
    name: 'content_hash',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  contentHash: string | null;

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
