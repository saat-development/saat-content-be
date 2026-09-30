import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Splits `site_settings.footer_text` (a single global string shown to every
 * visitor regardless of language) into `footer_text_en` / `footer_text_km`,
 * so the admin can set separate copy per language and the frontend can pick
 * the one matching the visitor's selected language.
 *
 * Existing `footer_text` values were language-neutral (shown to every
 * visitor regardless of language), so they are carried into BOTH
 * `footer_text_en` and `footer_text_km` rather than only English — copying
 * to English alone would silently blank out the footer for Khmer visitors
 * (the schema's own default `default_language`), discarding real admin
 * content on migration. An admin can edit either language independently
 * afterwards; this only sets the starting point for both.
 */
export class SplitSiteSettingsFooterTextByLanguage1790670000000 implements MigrationInterface {
  name = 'SplitSiteSettingsFooterTextByLanguage1790670000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "site_settings" ADD "footer_text_en" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "site_settings" ADD "footer_text_km" text`,
    );
    await queryRunner.query(
      `UPDATE "site_settings" SET "footer_text_en" = "footer_text", "footer_text_km" = "footer_text"`,
    );
    await queryRunner.query(
      `ALTER TABLE "site_settings" DROP COLUMN "footer_text"`,
    );
  }

  /**
   * Reverting merges the language-split columns back into one, which can
   * only carry one value — so if an admin has since saved Khmer text that
   * DIFFERS from the English text (i.e. independently edited, not just what
   * `up()` copied into both fields), reverting would silently discard it.
   * Refuse the revert only in that case: rows where footer_text_km still
   * equals footer_text_en (whether both untouched since migration, or an
   * admin happened to set the same value in both) collapse back losslessly,
   * so those must not block the revert. An operator hitting the refusal
   * must export/handle the divergent Khmer content first (e.g. `SELECT id,
   * footer_text_en, footer_text_km FROM site_settings WHERE footer_text_km
   * IS DISTINCT FROM footer_text_en`), then re-run the revert once it's safe
   * to lose that column.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    const rowsWithDivergentKmContent = (await queryRunner.query(
      `SELECT COUNT(*) AS count FROM "site_settings" WHERE "footer_text_km" IS DISTINCT FROM "footer_text_en"`,
    )) as Array<{ count: string }>;

    if (Number(rowsWithDivergentKmContent[0]?.count ?? 0) > 0) {
      throw new Error(
        'Refusing to revert SplitSiteSettingsFooterTextByLanguage1790670000000: ' +
          'one or more site_settings rows have footer_text_km that differs from ' +
          'footer_text_en, which this revert would irreversibly discard. ' +
          'Export/handle that divergent Khmer content first, then re-run the revert.',
      );
    }

    await queryRunner.query(
      `ALTER TABLE "site_settings" ADD "footer_text" text`,
    );
    await queryRunner.query(
      `UPDATE "site_settings" SET "footer_text" = "footer_text_en"`,
    );
    await queryRunner.query(
      `ALTER TABLE "site_settings" DROP COLUMN "footer_text_km"`,
    );
    await queryRunner.query(
      `ALTER TABLE "site_settings" DROP COLUMN "footer_text_en"`,
    );
  }
}
