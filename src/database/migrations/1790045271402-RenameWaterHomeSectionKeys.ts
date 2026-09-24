import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WATER's original 8 Home sectionKeys were renamed in code from UPPER_SNAKE
 * to lowercase-kebab to match saatwater-fe's hardcoded lookups (see
 * cms-section-registry.ts). Any row still saved under an old key is
 * unrecognized by the new registry/frontend, so this migrates existing data
 * forward. A dev-database audit at authoring time found zero rows under any
 * of these old keys, so this is a no-op there, but still needs to run
 * wherever a WATER Home section was published before the code rename (e.g.
 * staging/production).
 */
const KEY_RENAMES: Record<string, string> = {
  HERO: 'home-hero',
  BENEFITS: 'home-benefits',
  HOME_ABOUT_PREVIEW: 'home-about',
  HOW_IT_WORKS: 'home-how-it-works',
  IMPACT_STATS: 'home-impact',
  TESTIMONIALS: 'home-testimonials',
  VENDING_LOCATOR: 'home-water-vending-map',
  HOME_CTA: 'home-cta',
};

/**
 * cms_sections is unique on (project, section_key) globally — NOT scoped
 * by page_key. An uncurated WATER page (e.g. "Products") is free to use
 * any section_key string, including one that happens to already be a
 * target of this rename (e.g. a "Products" section keyed "home-hero").
 * If that occupant exists, renaming "Home"'s "HERO" row to "home-hero"
 * would violate the unique constraint mid-transaction, after some renames
 * have already run. Preflight every target key project-wide first and
 * abort with a full, actionable report before mutating anything.
 *
 * A target conflict only matters when this rename will actually run: if
 * no "Home" row is still saved under the old key (the common case — this
 * migration is mostly a no-op safety net for environments where nothing
 * was ever published under the old keys), a pre-existing canonical
 * occupant is unrelated and must not block the migration (regression:
 * Codex finding — a generic-page row already using e.g. "home-hero" must
 * not fail this migration when there is no "Home"/"HERO" row to rename
 * into it).
 */
async function assertNoTargetKeyConflicts(
  queryRunner: QueryRunner,
  renames: Record<string, string>,
): Promise<void> {
  const conflicts: string[] = [];

  for (const [oldKey, newKey] of Object.entries(renames)) {
    const [{ count: sourceCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = 'home' AND section_key = $1`,
      [oldKey],
    )) as [{ count: number }];

    if (sourceCount === 0) {
      continue;
    }

    const [{ count: targetCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND section_key = $1`,
      [newKey],
    )) as [{ count: number }];

    if (targetCount > 0) {
      conflicts.push(`"${newKey}" (rename target of "${oldKey}")`);
    }
  }

  if (conflicts.length > 0) {
    throw new Error(
      `Cannot rename WATER Home sectionKeys: the following canonical key(s) are already used by another row for this project — cms_sections is unique on (project, section_key), not scoped by page, so an uncurated-page section using one of these strings blocks the rename: ${conflicts.join(', ')}. Resolve the conflicting row(s) manually (rename or remove them) before re-running this migration.`,
    );
  }
}

export class RenameWaterHomeSectionKeys1790045271402 implements MigrationInterface {
  name = 'RenameWaterHomeSectionKeys1790045271402';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await assertNoTargetKeyConflicts(queryRunner, KEY_RENAMES);

    const [{ count: beforeCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = 'home'`,
    )) as [{ count: number }];

    for (const [oldKey, newKey] of Object.entries(KEY_RENAMES)) {
      await queryRunner.query(
        `UPDATE cms_sections SET section_key = $1 WHERE project = 'WATER' AND LOWER(page_key) = 'home' AND section_key = $2`,
        [newKey, oldKey],
      );
    }

    const [{ count: afterCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = 'home'`,
    )) as [{ count: number }];

    if (beforeCount !== afterCount) {
      throw new Error(
        `WATER Home section row count changed during key rename (before=${beforeCount}, after=${afterCount}); aborting so the transaction rolls back.`,
      );
    }

    const [{ count: remainingOldKeys }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = 'home' AND section_key = ANY($1)`,
      [Object.keys(KEY_RENAMES)],
    )) as [{ count: number }];

    if (remainingOldKeys > 0) {
      throw new Error(
        `${remainingOldKeys} WATER Home section(s) still under an old key after rename (likely a unique-key conflict with an already-existing new-key row); aborting so the transaction rolls back.`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const reverseRenames = Object.fromEntries(
      Object.entries(KEY_RENAMES).map(([oldKey, newKey]) => [newKey, oldKey]),
    );
    await assertNoTargetKeyConflicts(queryRunner, reverseRenames);

    for (const [oldKey, newKey] of Object.entries(KEY_RENAMES)) {
      await queryRunner.query(
        `UPDATE cms_sections SET section_key = $1 WHERE project = 'WATER' AND LOWER(page_key) = 'home' AND section_key = $2`,
        [oldKey, newKey],
      );
    }
  }
}
