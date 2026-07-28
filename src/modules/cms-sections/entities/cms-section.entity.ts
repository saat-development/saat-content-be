import {
  Check,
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
import { ContentStatus } from '../../../common/enums/content-status.enum';
import { MediaAsset } from '../../../modules/media/entities/media-asset.entity';
import { User } from '../../../modules/users/entities/user.entity';
import { CmsSectionTranslation } from './cms-section-translation.entity';
import { CmsSectionVersion } from './cms-section-version.entity';

@Entity('cms_sections')
@Unique('UQ_cms_sections_project_section_key', ['project', 'sectionKey'])
@Check('CHK_cms_sections_display_order_non_negative', '"display_order" >= 0')
export class CmsSection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ name: 'page_key', type: 'varchar', length: 100 })
  pageKey: string;

  @Column({ name: 'section_key', type: 'varchar', length: 100 })
  sectionKey: string;

  @Column({ name: 'section_type', type: 'varchar', length: 100 })
  sectionType: string;

  @Column({ type: 'enum', enum: ContentStatus, default: ContentStatus.DRAFT })
  status: ContentStatus;

  @Column({ name: 'display_order', type: 'int', default: 0 })
  displayOrder: number;

  @Column({ name: 'primary_media_id', type: 'uuid', nullable: true })
  primaryMediaId: string | null;

  @ManyToOne(() => MediaAsset, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'primary_media_id' })
  primaryMedia: MediaAsset | null;

  @Column({ name: 'publish_at', type: 'timestamptz', nullable: true })
  publishAt: Date | null;

  @Column({ name: 'unpublish_at', type: 'timestamptz', nullable: true })
  unpublishAt: Date | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'updated_by' })
  updater: User | null;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @OneToMany(
    () => CmsSectionTranslation,
    (translation) => translation.section,
    {
      cascade: true,
    },
  )
  translations: CmsSectionTranslation[];

  @OneToMany(() => CmsSectionVersion, (version) => version.section)
  versions: CmsSectionVersion[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
