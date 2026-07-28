import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { MediaProject } from '../../../common/enums/media-project.enum';
import { MediaType } from '../../../common/enums/media-type.enum';
import { User } from '../../users/entities/user.entity';

@Entity('media_assets')
@Unique('UQ_media_assets_storage_key', ['storageKey'])
@Check(
  'CHK_media_assets_file_size_non_negative',
  '"file_size_bytes" >= 0',
)
@Check(
  'CHK_media_assets_width_null_or_positive',
  '"width" IS NULL OR "width" > 0',
)
@Check(
  'CHK_media_assets_height_null_or_positive',
  '"height" IS NULL OR "height" > 0',
)
export class MediaAsset {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: MediaProject,
    default: MediaProject.GENERAL,
  })
  project: MediaProject;

  @Column({
    name: 'original_filename',
    type: 'varchar',
    length: 255,
  })
  originalFilename: string;

  @Column({
    name: 'storage_key',
    type: 'varchar',
    length: 500,
  })
  storageKey: string;

  @Column({
    name: 'public_url',
    type: 'varchar',
    length: 1000,
  })
  publicUrl: string;

  @Column({
    name: 'media_type',
    type: 'enum',
    enum: MediaType,
  })
  mediaType: MediaType;

  @Column({
    name: 'mime_type',
    type: 'varchar',
    length: 150,
  })
  mimeType: string;

  @Column({
    name: 'file_size_bytes',
    type: 'bigint',
  })
  fileSizeBytes: string;

  @Column({
    type: 'int',
    nullable: true,
  })
  width: number | null;

  @Column({
    type: 'int',
    nullable: true,
  })
  height: number | null;

  @Column({
    name: 'alt_text',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  altText: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  caption: string | null;

  @Column({
    name: 'uploaded_by',
    type: 'uuid',
  })
  uploadedBy: string;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'uploaded_by' })
  uploader: User;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
  })
  deletedAt: Date | null;
}