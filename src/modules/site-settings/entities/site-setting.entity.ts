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

@Entity('site_settings')
@Unique('UQ_site_settings_project', ['project'])
export class SiteSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ name: 'brand_name', type: 'varchar', length: 255 })
  brandName: string;

  @Column({ name: 'logo_media_id', type: 'uuid', nullable: true })
  logoMediaId: string | null;

  @ManyToOne(() => MediaAsset, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'logo_media_id' })
  logoMedia: MediaAsset | null;

  @Column({ name: 'favicon_media_id', type: 'uuid', nullable: true })
  faviconMediaId: string | null;

  @ManyToOne(() => MediaAsset, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'favicon_media_id' })
  faviconMedia: MediaAsset | null;

  @Column({
    name: 'contact_email',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  contactEmail: string | null;

  @Column({
    name: 'contact_phone',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  contactPhone: string | null;

  @Column({ name: 'address_text', type: 'text', nullable: true })
  addressText: string | null;

  @Column({ name: 'social_links', type: 'jsonb', default: () => `'{}'` })
  socialLinks: Record<string, unknown>;

  @Column({
    name: 'default_language',
    type: 'enum',
    enum: LanguageCode,
    default: LanguageCode.KM,
  })
  defaultLanguage: LanguageCode;

  @Column({ name: 'footer_text_en', type: 'text', nullable: true })
  footerTextEn: string | null;

  @Column({ name: 'footer_text_km', type: 'text', nullable: true })
  footerTextKm: string | null;

  @Column({ name: 'maintenance_mode', type: 'boolean', default: false })
  maintenanceMode: boolean;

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
