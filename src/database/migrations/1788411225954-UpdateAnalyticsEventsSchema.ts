import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateAnalyticsEventsSchema1788411225954 implements MigrationInterface {
  name = 'UpdateAnalyticsEventsSchema1788411225954';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "analytics_events" DROP COLUMN "product_external_id"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."analytics_events_event_type_enum" RENAME TO "analytics_events_event_type_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."analytics_events_event_type_enum" AS ENUM('PAGE_VIEW', 'CTA_CLICK', 'PRODUCT_VIEW', 'CONTACT_CLICK', 'LANGUAGE_SWITCH')`,
    );
    await queryRunner.query(
      `ALTER TABLE "analytics_events" ALTER COLUMN "event_type" TYPE "public"."analytics_events_event_type_enum" USING CASE "event_type"::text
        WHEN 'PRODUCT_CLICK' THEN 'PRODUCT_VIEW'
        WHEN 'CHECKOUT_CLICK' THEN 'CTA_CLICK'
        WHEN 'LANGUAGE_CHANGE' THEN 'LANGUAGE_SWITCH'
        ELSE "event_type"::text
      END::"public"."analytics_events_event_type_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."analytics_events_event_type_enum_old"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_analytics_events_session_hash" ON "analytics_events"  ("session_hash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_analytics_events_project_event_type" ON "analytics_events"  ("project", "event_type") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_analytics_events_project_created" ON "analytics_events"  ("project", "created_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_analytics_events_project_created"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_analytics_events_project_event_type"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_analytics_events_session_hash"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."analytics_events_event_type_enum_old" AS ENUM('PAGE_VIEW', 'PRODUCT_CLICK', 'CHECKOUT_CLICK', 'CONTACT_CLICK', 'LANGUAGE_CHANGE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "analytics_events" ALTER COLUMN "event_type" TYPE "public"."analytics_events_event_type_enum_old" USING CASE "event_type"::text
        WHEN 'PRODUCT_VIEW' THEN 'PRODUCT_CLICK'
        WHEN 'CTA_CLICK' THEN 'CHECKOUT_CLICK'
        WHEN 'LANGUAGE_SWITCH' THEN 'LANGUAGE_CHANGE'
        ELSE "event_type"::text
      END::"public"."analytics_events_event_type_enum_old"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."analytics_events_event_type_enum"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."analytics_events_event_type_enum_old" RENAME TO "analytics_events_event_type_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "analytics_events" ADD "product_external_id" character varying(255)`,
    );
  }
}
