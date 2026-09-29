import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCmsSectionVersionContentHash1790583713942 implements MigrationInterface {
  name = 'AddCmsSectionVersionContentHash1790583713942';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cms_section_versions" ADD "content_hash" character varying(64)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_cms_section_versions_section_content_hash" ON "cms_section_versions" ("section_id", "content_hash")`,
    );
    await queryRunner.query(`
      INSERT INTO "cms_section_versions" (
        "section_id",
        "version_number",
        "snapshot",
        "content_hash",
        "created_by"
      )
      SELECT
        section."id",
        1,
        jsonb_build_object(
          'section', jsonb_build_object(
            'sectionKey', section."section_key",
            'sectionType', section."section_type",
            'displayOrder', section."display_order",
            'status', section."status",
            'primaryMediaId', section."primary_media_id"
          ),
          'translations', COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'language', translation."language",
                  'title', translation."title",
                  'subtitle', translation."subtitle",
                  'description', translation."description",
                  'contentJson', translation."content_json",
                  'buttonText', translation."button_text",
                  'buttonUrl', translation."button_url"
                ) ORDER BY translation."language"
              )
              FROM "cms_section_translations" translation
              WHERE translation."section_id" = section."id"
            ),
            '[]'::jsonb
          )
        ),
        NULL,
        section."updated_by"
      FROM "cms_sections" section
      WHERE NOT EXISTS (
        SELECT 1
        FROM "cms_section_versions" existing_version
        WHERE existing_version."section_id" = section."id"
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cms_section_versions_section_content_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "cms_section_versions" DROP COLUMN "content_hash"`,
    );
  }
}
