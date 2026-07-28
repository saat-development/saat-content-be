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
import { LanguageCode } from '../../../common/enums/language-code.enum';
import { CmsSection } from './cms-section.entity';

@Entity('cms_section_translations')
@Unique('UQ_cms_section_translations_section_language', [
  'sectionId',
  'language',
])
export class CmsSectionTranslation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'section_id', type: 'uuid' })
  sectionId: string;

  @ManyToOne(() => CmsSection, (section) => section.translations, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'section_id' })
  section: CmsSection;

  @Column({ type: 'enum', enum: LanguageCode })
  language: LanguageCode;

  @Column({ type: 'varchar', length: 255, nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  subtitle: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'content_json', type: 'jsonb', default: () => `'{}'` })
  contentJson: Record<string, unknown>;

  @Column({ name: 'button_text', type: 'varchar', length: 100, nullable: true })
  buttonText: string | null;

  @Column({ name: 'button_url', type: 'varchar', length: 500, nullable: true })
  buttonUrl: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
