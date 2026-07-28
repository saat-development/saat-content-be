import { MigrationInterface, QueryRunner } from 'typeorm';

export class CompleteCmsDatabaseSchema1785141123613 implements MigrationInterface {
  name = 'CompleteCmsDatabaseSchema1785141123613';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "public"."IDX_968936751ab847471635be8dc0"
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."analytics_events_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."analytics_events_event_type_enum"
      AS ENUM (
        'PAGE_VIEW',
        'PRODUCT_CLICK',
        'CHECKOUT_CLICK',
        'CONTACT_CLICK',
        'LANGUAGE_CHANGE'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."analytics_events_language_enum"
      AS ENUM ('KM', 'EN')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."audit_logs_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."cms_section_translations_language_enum"
      AS ENUM ('KM', 'EN')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."saatmenu_integration_logs_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."saatmenu_integration_logs_result_enum"
      AS ENUM ('SUCCESS', 'FAILURE')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."saatmenu_integration_logs_connection_status_enum"
      AS ENUM (
        'NOT_CONFIGURED',
        'CONNECTED',
        'DEGRADED',
        'DISCONNECTED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."saatmenu_settings_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."saatmenu_settings_latest_connection_status_enum"
      AS ENUM (
        'NOT_CONFIGURED',
        'CONNECTED',
        'DEGRADED',
        'DISCONNECTED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."seo_settings_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."seo_settings_language_enum"
      AS ENUM ('KM', 'EN')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."site_settings_project_enum"
      AS ENUM ('WATER', 'WASH')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."site_settings_default_language_enum"
      AS ENUM ('KM', 'EN')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."cms_sections_status_enum"
      AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."media_assets_media_type_enum"
      AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT', 'OTHER')
    `);

    await queryRunner.query(`
      CREATE TABLE "analytics_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "project" "public"."analytics_events_project_enum" NOT NULL,
        "event_type" "public"."analytics_events_event_type_enum" NOT NULL,
        "page_path" character varying(500),
        "language" "public"."analytics_events_language_enum",
        "product_external_id" character varying(255),
        "session_hash" character varying(128),
        "metadata" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_analytics_events" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "actor_user_id" uuid,
        "project" "public"."audit_logs_project_enum",
        "action" character varying(100) NOT NULL,
        "entity_type" character varying(100) NOT NULL,
        "entity_id" uuid,
        "description" text,
        "metadata" jsonb,
        "ip_address" character varying(45),
        "user_agent" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "cms_section_translations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "section_id" uuid NOT NULL,
        "language" "public"."cms_section_translations_language_enum" NOT NULL,
        "title" character varying(255),
        "subtitle" character varying(500),
        "description" text,
        "content_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "button_text" character varying(100),
        "button_url" character varying(500),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_cms_section_translations_section_language"
          UNIQUE ("section_id", "language"),
        CONSTRAINT "PK_cms_section_translations" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "cms_section_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "section_id" uuid NOT NULL,
        "version_number" integer NOT NULL,
        "snapshot" jsonb NOT NULL,
        "created_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_cms_section_versions_section_version"
          UNIQUE ("section_id", "version_number"),
        CONSTRAINT "CHK_cms_section_versions_version_positive"
          CHECK ("version_number" > 0),
        CONSTRAINT "PK_cms_section_versions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "saatmenu_integration_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "project" "public"."saatmenu_integration_logs_project_enum" NOT NULL,
        "operation" character varying(100) NOT NULL,
        "result" "public"."saatmenu_integration_logs_result_enum" NOT NULL,
        "connection_status"
          "public"."saatmenu_integration_logs_connection_status_enum",
        "http_status" integer,
        "external_code" character varying(100),
        "message" text,
        "response_time_ms" integer,
        "correlation_id" uuid,
        "metadata" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_saatmenu_integration_logs_http_status"
          CHECK (
            "http_status" IS NULL
            OR ("http_status" >= 100 AND "http_status" <= 599)
          ),
        CONSTRAINT "CHK_saatmenu_integration_logs_response_time"
          CHECK (
            "response_time_ms" IS NULL
            OR "response_time_ms" >= 0
          ),
        CONSTRAINT "PK_saatmenu_integration_logs" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "saatmenu_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "project" "public"."saatmenu_settings_project_enum" NOT NULL,
        "merchant_id" character varying(255) NOT NULL,
        "api_key_encrypted" text NOT NULL,
        "api_base_url" character varying(1000) NOT NULL,
        "webhook_url" character varying(1000),
        "checkout_return_url" character varying(1000),
        "is_enabled" boolean NOT NULL DEFAULT false,
        "latest_connection_status"
          "public"."saatmenu_settings_latest_connection_status_enum"
          NOT NULL DEFAULT 'NOT_CONFIGURED',
        "last_checked_at" TIMESTAMP WITH TIME ZONE,
        "updated_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_saatmenu_settings_project" UNIQUE ("project"),
        CONSTRAINT "PK_saatmenu_settings" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "seo_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "project" "public"."seo_settings_project_enum" NOT NULL,
        "page_path" character varying(255) NOT NULL,
        "language" "public"."seo_settings_language_enum" NOT NULL,
        "slug" character varying(255),
        "meta_title" character varying(255),
        "meta_description" character varying(500),
        "open_graph_title" character varying(255),
        "open_graph_description" character varying(500),
        "open_graph_image_id" uuid,
        "canonical_url" character varying(1000),
        "robots_index" boolean NOT NULL DEFAULT true,
        "robots_follow" boolean NOT NULL DEFAULT true,
        "include_in_sitemap" boolean NOT NULL DEFAULT true,
        "updated_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_seo_settings_project_page_language"
          UNIQUE ("project", "page_path", "language"),
        CONSTRAINT "PK_seo_settings" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "site_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "project" "public"."site_settings_project_enum" NOT NULL,
        "brand_name" character varying(255) NOT NULL,
        "logo_media_id" uuid,
        "favicon_media_id" uuid,
        "contact_email" character varying(255),
        "contact_phone" character varying(100),
        "address_text" text,
        "social_links" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "default_language"
          "public"."site_settings_default_language_enum"
          NOT NULL DEFAULT 'KM',
        "footer_text" text,
        "maintenance_mode" boolean NOT NULL DEFAULT false,
        "updated_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_site_settings_project" UNIQUE ("project"),
        CONSTRAINT "PK_site_settings" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role" DROP DEFAULT
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "role" = 'ADMIN'
      WHERE "role" = 'OWNER'
    `);
    await queryRunner.query(`
      ALTER TYPE "public"."users_role_enum"
      RENAME TO "users_role_enum_old"
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."users_role_enum"
      AS ENUM ('ADMIN')
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role"
      TYPE "public"."users_role_enum"
      USING "role"::text::"public"."users_role_enum"
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role" SET DEFAULT 'ADMIN'
    `);
    await queryRunner.query(`
      DROP TYPE "public"."users_role_enum_old"
    `);

    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      DROP CONSTRAINT IF EXISTS "UQ_9f4d17b12127be7dee9344af0b8"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD COLUMN "page_key" character varying(100),
      ADD COLUMN "section_key" character varying(100),
      ADD COLUMN "section_type" character varying(100),
      ADD COLUMN "status" "public"."cms_sections_status_enum",
      ADD COLUMN "display_order" integer,
      ADD COLUMN "primary_media_id" uuid,
      ADD COLUMN "publish_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN "unpublish_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN "created_by" uuid,
      ADD COLUMN "updated_by" uuid,
      ADD COLUMN "archived_at" TIMESTAMP WITH TIME ZONE
    `);
    await queryRunner.query(`
      UPDATE "cms_sections"
      SET
        "page_key" = 'home',
        "section_key" = "key",
        "section_type" = "key",
        "status" = CASE
          WHEN "visible" = true
            THEN 'PUBLISHED'::"public"."cms_sections_status_enum"
          ELSE 'HIDDEN'::"public"."cms_sections_status_enum"
        END,
        "display_order" = COALESCE("sort_order", 0)
    `);
    await queryRunner.query(`
      DO $$
      DECLARE
        admin_id uuid;
      BEGIN
        SELECT "id"
        INTO admin_id
        FROM "users"
        WHERE "role"::text = 'ADMIN'
        ORDER BY "created_at"
        LIMIT 1;

        IF EXISTS (SELECT 1 FROM "cms_sections")
           AND admin_id IS NULL THEN
          RAISE EXCEPTION
            'Cannot migrate cms_sections: no ADMIN user exists';
        END IF;

        UPDATE "cms_sections"
        SET "created_by" = admin_id
        WHERE "created_by" IS NULL;
      END
      $$;
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at"
      TYPE TIMESTAMP WITH TIME ZONE
      USING "created_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at"
      TYPE TIMESTAMP WITH TIME ZONE
      USING "updated_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      INSERT INTO "cms_section_translations" (
        "id",
        "section_id",
        "language",
        "title",
        "content_json",
        "created_at",
        "updated_at"
      )
      SELECT
        uuid_generate_v4(),
        "id",
        'KM'::"public"."cms_section_translations_language_enum",
        "title",
        COALESCE("content", '{}'::jsonb),
        "created_at",
        "updated_at"
      FROM "cms_sections"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "page_key" SET NOT NULL,
      ALTER COLUMN "section_key" SET NOT NULL,
      ALTER COLUMN "section_type" SET NOT NULL,
      ALTER COLUMN "status" SET NOT NULL,
      ALTER COLUMN "status" SET DEFAULT 'DRAFT',
      ALTER COLUMN "display_order" SET NOT NULL,
      ALTER COLUMN "display_order" SET DEFAULT 0,
      ALTER COLUMN "created_by" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD CONSTRAINT "UQ_cms_sections_project_section_key"
        UNIQUE ("project", "section_key"),
      ADD CONSTRAINT "CHK_cms_sections_display_order_non_negative"
        CHECK ("display_order" >= 0)
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      DROP COLUMN "key",
      DROP COLUMN "title",
      DROP COLUMN "content",
      DROP COLUMN "visible",
      DROP COLUMN "sort_order"
    `);

    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ADD COLUMN "original_filename" character varying(255),
      ADD COLUMN "storage_key" character varying(500),
      ADD COLUMN "public_url" character varying(1000),
      ADD COLUMN "media_type" "public"."media_assets_media_type_enum",
      ADD COLUMN "mime_type" character varying(150),
      ADD COLUMN "file_size_bytes" bigint,
      ADD COLUMN "width" integer,
      ADD COLUMN "height" integer,
      ADD COLUMN "alt_text" character varying(500),
      ADD COLUMN "caption" text,
      ADD COLUMN "uploaded_by" uuid,
      ADD COLUMN "updated_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN "deleted_at" TIMESTAMP WITH TIME ZONE
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at"
      TYPE TIMESTAMP WITH TIME ZONE
      USING "created_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      UPDATE "media_assets"
      SET
        "original_filename" = "filename",
        "storage_key" =
          'legacy/' || "id"::text || '/' || "filename",
        "public_url" = "url",
        "media_type" =
          'OTHER'::"public"."media_assets_media_type_enum",
        "mime_type" = 'application/octet-stream',
        "file_size_bytes" = GREATEST("size_bytes", 0),
        "updated_at" = "created_at"
    `);
    await queryRunner.query(`
      DO $$
      DECLARE
        admin_id uuid;
      BEGIN
        SELECT "id"
        INTO admin_id
        FROM "users"
        WHERE "role"::text = 'ADMIN'
        ORDER BY "created_at"
        LIMIT 1;

        IF EXISTS (SELECT 1 FROM "media_assets")
           AND admin_id IS NULL THEN
          RAISE EXCEPTION
            'Cannot migrate media_assets: no ADMIN user exists';
        END IF;

        UPDATE "media_assets"
        SET "uploaded_by" = admin_id
        WHERE "uploaded_by" IS NULL;
      END
      $$;
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "original_filename" SET NOT NULL,
      ALTER COLUMN "storage_key" SET NOT NULL,
      ALTER COLUMN "public_url" SET NOT NULL,
      ALTER COLUMN "media_type" SET NOT NULL,
      ALTER COLUMN "mime_type" SET NOT NULL,
      ALTER COLUMN "file_size_bytes" SET NOT NULL,
      ALTER COLUMN "uploaded_by" SET NOT NULL,
      ALTER COLUMN "updated_at" SET NOT NULL,
      ALTER COLUMN "updated_at" SET DEFAULT now(),
      ALTER COLUMN "project" SET DEFAULT 'GENERAL'
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ADD CONSTRAINT "UQ_media_assets_storage_key"
        UNIQUE ("storage_key"),
      ADD CONSTRAINT "CHK_media_assets_file_size_non_negative"
        CHECK ("file_size_bytes" >= 0),
      ADD CONSTRAINT "CHK_media_assets_width_null_or_positive"
        CHECK ("width" IS NULL OR "width" > 0),
      ADD CONSTRAINT "CHK_media_assets_height_null_or_positive"
        CHECK ("height" IS NULL OR "height" > 0)
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      DROP COLUMN "filename",
      DROP COLUMN "url",
      DROP COLUMN "size_bytes"
    `);

    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      ADD CONSTRAINT "FK_audit_logs_actor_user"
      FOREIGN KEY ("actor_user_id")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ADD CONSTRAINT "FK_media_assets_uploaded_by"
      FOREIGN KEY ("uploaded_by")
      REFERENCES "users"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_section_translations"
      ADD CONSTRAINT "FK_cms_section_translations_section"
      FOREIGN KEY ("section_id")
      REFERENCES "cms_sections"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_section_versions"
      ADD CONSTRAINT "FK_cms_section_versions_section"
      FOREIGN KEY ("section_id")
      REFERENCES "cms_sections"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_section_versions"
      ADD CONSTRAINT "FK_cms_section_versions_created_by"
      FOREIGN KEY ("created_by")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD CONSTRAINT "FK_cms_sections_primary_media"
      FOREIGN KEY ("primary_media_id")
      REFERENCES "media_assets"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD CONSTRAINT "FK_cms_sections_created_by"
      FOREIGN KEY ("created_by")
      REFERENCES "users"("id")
      ON DELETE RESTRICT
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD CONSTRAINT "FK_cms_sections_updated_by"
      FOREIGN KEY ("updated_by")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "saatmenu_settings"
      ADD CONSTRAINT "FK_saatmenu_settings_updated_by"
      FOREIGN KEY ("updated_by")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "seo_settings"
      ADD CONSTRAINT "FK_seo_settings_open_graph_image"
      FOREIGN KEY ("open_graph_image_id")
      REFERENCES "media_assets"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "seo_settings"
      ADD CONSTRAINT "FK_seo_settings_updated_by"
      FOREIGN KEY ("updated_by")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "site_settings"
      ADD CONSTRAINT "FK_site_settings_logo_media"
      FOREIGN KEY ("logo_media_id")
      REFERENCES "media_assets"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "site_settings"
      ADD CONSTRAINT "FK_site_settings_favicon_media"
      FOREIGN KEY ("favicon_media_id")
      REFERENCES "media_assets"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "site_settings"
      ADD CONSTRAINT "FK_site_settings_updated_by"
      FOREIGN KEY ("updated_by")
      REFERENCES "users"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Multilingual rollback is potentially lossy: only the KM translation
    // is restored into the old single-language CMS columns.
    await queryRunner.query(`
      ALTER TABLE "site_settings"
      DROP CONSTRAINT IF EXISTS "FK_site_settings_updated_by",
      DROP CONSTRAINT IF EXISTS "FK_site_settings_favicon_media",
      DROP CONSTRAINT IF EXISTS "FK_site_settings_logo_media"
    `);
    await queryRunner.query(`
      ALTER TABLE "seo_settings"
      DROP CONSTRAINT IF EXISTS "FK_seo_settings_updated_by",
      DROP CONSTRAINT IF EXISTS "FK_seo_settings_open_graph_image"
    `);
    await queryRunner.query(`
      ALTER TABLE "saatmenu_settings"
      DROP CONSTRAINT IF EXISTS "FK_saatmenu_settings_updated_by"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      DROP CONSTRAINT IF EXISTS "FK_cms_sections_updated_by",
      DROP CONSTRAINT IF EXISTS "FK_cms_sections_created_by",
      DROP CONSTRAINT IF EXISTS "FK_cms_sections_primary_media"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_section_versions"
      DROP CONSTRAINT IF EXISTS "FK_cms_section_versions_created_by",
      DROP CONSTRAINT IF EXISTS "FK_cms_section_versions_section"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_section_translations"
      DROP CONSTRAINT IF EXISTS "FK_cms_section_translations_section"
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      DROP CONSTRAINT IF EXISTS "FK_media_assets_uploaded_by"
    `);
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      DROP CONSTRAINT IF EXISTS "FK_audit_logs_actor_user"
    `);

    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD COLUMN "key" character varying,
      ADD COLUMN "title" character varying,
      ADD COLUMN "content" jsonb,
      ADD COLUMN "visible" boolean,
      ADD COLUMN "sort_order" integer
    `);
    await queryRunner.query(`
      UPDATE "cms_sections" AS section
      SET
        "key" = section."section_key",
        "title" = (
          SELECT translation."title"
          FROM "cms_section_translations" AS translation
          WHERE translation."section_id" = section."id"
            AND translation."language" = 'KM'
          LIMIT 1
        ),
        "content" = COALESCE(
          (
            SELECT translation."content_json"
            FROM "cms_section_translations" AS translation
            WHERE translation."section_id" = section."id"
              AND translation."language" = 'KM'
            LIMIT 1
          ),
          '{}'::jsonb
        ),
        "visible" = section."status" = 'PUBLISHED',
        "sort_order" = section."display_order"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "key" SET NOT NULL,
      ALTER COLUMN "content" SET NOT NULL,
      ALTER COLUMN "content" SET DEFAULT '{}'::jsonb,
      ALTER COLUMN "visible" SET NOT NULL,
      ALTER COLUMN "visible" SET DEFAULT true,
      ALTER COLUMN "sort_order" SET NOT NULL,
      ALTER COLUMN "sort_order" SET DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at"
      TYPE TIMESTAMP WITHOUT TIME ZONE
      USING "created_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "created_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at"
      TYPE TIMESTAMP WITHOUT TIME ZONE
      USING "updated_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ALTER COLUMN "updated_at" SET DEFAULT now()
    `);

    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ADD COLUMN "filename" character varying,
      ADD COLUMN "url" character varying,
      ADD COLUMN "size_bytes" integer
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM "media_assets"
          WHERE "file_size_bytes" > 2147483647
        ) THEN
          RAISE EXCEPTION
            'Cannot roll back media_assets: file_size_bytes exceeds integer range';
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      UPDATE "media_assets"
      SET
        "filename" = "original_filename",
        "url" = "public_url",
        "size_bytes" = "file_size_bytes"::integer
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "filename" SET NOT NULL,
      ALTER COLUMN "url" SET NOT NULL,
      ALTER COLUMN "size_bytes" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at"
      TYPE TIMESTAMP WITHOUT TIME ZONE
      USING "created_at" AT TIME ZONE 'UTC'
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "created_at" SET DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      ALTER COLUMN "project" DROP DEFAULT
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role" DROP DEFAULT
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."users_role_enum_old"
      AS ENUM ('ADMIN', 'OWNER')
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role"
      TYPE "public"."users_role_enum_old"
      USING "role"::text::"public"."users_role_enum_old"
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ALTER COLUMN "role" SET DEFAULT 'OWNER'
    `);
    await queryRunner.query(`
      DROP TYPE "public"."users_role_enum"
    `);
    await queryRunner.query(`
      ALTER TYPE "public"."users_role_enum_old"
      RENAME TO "users_role_enum"
    `);

    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      DROP CONSTRAINT IF EXISTS "UQ_cms_sections_project_section_key",
      DROP CONSTRAINT IF EXISTS "CHK_cms_sections_display_order_non_negative"
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      DROP CONSTRAINT IF EXISTS "UQ_media_assets_storage_key",
      DROP CONSTRAINT IF EXISTS "CHK_media_assets_file_size_non_negative",
      DROP CONSTRAINT IF EXISTS "CHK_media_assets_width_null_or_positive",
      DROP CONSTRAINT IF EXISTS "CHK_media_assets_height_null_or_positive"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      DROP COLUMN "archived_at",
      DROP COLUMN "updated_by",
      DROP COLUMN "created_by",
      DROP COLUMN "unpublish_at",
      DROP COLUMN "publish_at",
      DROP COLUMN "primary_media_id",
      DROP COLUMN "display_order",
      DROP COLUMN "status",
      DROP COLUMN "section_type",
      DROP COLUMN "section_key",
      DROP COLUMN "page_key"
    `);
    await queryRunner.query(`
      ALTER TABLE "media_assets"
      DROP COLUMN "deleted_at",
      DROP COLUMN "updated_at",
      DROP COLUMN "uploaded_by",
      DROP COLUMN "caption",
      DROP COLUMN "alt_text",
      DROP COLUMN "height",
      DROP COLUMN "width",
      DROP COLUMN "file_size_bytes",
      DROP COLUMN "mime_type",
      DROP COLUMN "media_type",
      DROP COLUMN "public_url",
      DROP COLUMN "storage_key",
      DROP COLUMN "original_filename"
    `);

    await queryRunner.query(`DROP TABLE "site_settings"`);
    await queryRunner.query(`DROP TABLE "seo_settings"`);
    await queryRunner.query(`DROP TABLE "saatmenu_settings"`);
    await queryRunner.query(`DROP TABLE "saatmenu_integration_logs"`);
    await queryRunner.query(`DROP TABLE "cms_section_versions"`);
    await queryRunner.query(`DROP TABLE "cms_section_translations"`);
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP TABLE "analytics_events"`);

    await queryRunner.query(`
      DROP TYPE "public"."media_assets_media_type_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."cms_sections_status_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."site_settings_default_language_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."site_settings_project_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."seo_settings_language_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."seo_settings_project_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."saatmenu_settings_latest_connection_status_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."saatmenu_settings_project_enum"
    `);
    await queryRunner.query(`
      DROP TYPE
        "public"."saatmenu_integration_logs_connection_status_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."saatmenu_integration_logs_result_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."saatmenu_integration_logs_project_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."cms_section_translations_language_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."audit_logs_project_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."analytics_events_language_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."analytics_events_event_type_enum"
    `);
    await queryRunner.query(`
      DROP TYPE "public"."analytics_events_project_enum"
    `);
    await queryRunner.query(`
      ALTER TABLE "cms_sections"
      ADD CONSTRAINT "UQ_9f4d17b12127be7dee9344af0b8"
      UNIQUE ("project", "key")
    `);
  }
}
