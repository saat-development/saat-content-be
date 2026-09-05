import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ProjectCode } from '../../../common/enums/project-code.enum';
import { AnalyticsEventType } from '../../../common/enums/analytics-event-type.enum';
import { LanguageCode } from '../../../common/enums/language-code.enum';

@Entity('analytics_events')
@Index('IDX_analytics_events_project_created', ['project', 'createdAt'])
@Index('IDX_analytics_events_project_event_type', ['project', 'eventType'])
@Index('IDX_analytics_events_session_hash', ['sessionHash'])
export class AnalyticsEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: ProjectCode })
  project: ProjectCode;

  @Column({ name: 'event_type', type: 'enum', enum: AnalyticsEventType })
  eventType: AnalyticsEventType;

  @Column({ name: 'page_path', type: 'varchar', length: 500, nullable: true })
  pagePath: string | null;

  @Column({ type: 'enum', enum: LanguageCode, nullable: true })
  language: LanguageCode | null;

  @Column({
    name: 'session_hash',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  sessionHash: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
