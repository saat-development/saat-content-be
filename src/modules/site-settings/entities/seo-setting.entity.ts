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
import { LanguageCode } from '../../../common/enums/language-code.enum';
import { MediaAsset } from '../../media/entities/media-asset.entity';
import { User } from '../../users/entities/user.entity';

@Entity('seo_settings')
@Unique('UQ_seo_settings_project_page_language', [
  'project',
  'pagePath',
  'language',
])
export class SeoSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ name: 'page_path', type: 'varchar', length: 255 })
  pagePath: string;

  @Column({ type: 'enum', enum: LanguageCode })
  language: LanguageCode;

  @Column({ type: 'varchar', length: 255, nullable: true })
  slug: string | null;

  @Column({ name: 'meta_title', type: 'varchar', length: 255, nullable: true })
  metaTitle: string | null;

  @Column({
    name: 'meta_description',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  metaDescription: string | null;

  @Column({
    name: 'open_graph_title',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  openGraphTitle: string | null;

  @Column({
    name: 'open_graph_description',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  openGraphDescription: string | null;

  @Column({ name: 'open_graph_image_id', type: 'uuid', nullable: true })
  openGraphImageId: string | null;

  @ManyToOne(() => MediaAsset, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'open_graph_image_id' })
  openGraphImage: MediaAsset | null;

  @Column({
    name: 'canonical_url',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  canonicalUrl: string | null;

  @Column({ name: 'robots_index', type: 'boolean', default: true })
  robotsIndex: boolean;

  @Column({ name: 'robots_follow', type: 'boolean', default: true })
  robotsFollow: boolean;

  @Column({ name: 'include_in_sitemap', type: 'boolean', default: true })
  includeInSitemap: boolean;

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
