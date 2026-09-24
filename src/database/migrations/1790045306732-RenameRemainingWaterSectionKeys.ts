import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Each rename is scoped to its intended pageKey — an uncurated page (e.g.
 * "Products") can legitimately have a section with sectionKey "FAQ" or any
 * other string that happens to collide with one of these old alias keys
 * (the generic fallback permits arbitrary keys on uncurated pages), and
 * that row must never be touched by this migration. Page-key comparison is
 * case-insensitive, matching the app's own normalizePageKey/pageKeysEqual
 * behavior, so a legacy row saved with e.g. page_key = 'home' is still
 * matched correctly.
 */
const KEY_RENAMES: Record<string, { pageKey: string; newKey: string }> = {
  // Home (3)
  FEATURED_PRODUCTS: { pageKey: 'Home', newKey: 'home-featured-products' },
  PARTNERS_LOGOS: { pageKey: 'Home', newKey: 'home-partners' },
  FAQ: { pageKey: 'Home', newKey: 'home-faq' },
  // About (9)
  ABOUT_HERO: { pageKey: 'About', newKey: 'about-hero' },
  ABOUT_WHO_WE_ARE: { pageKey: 'About', newKey: 'about-who-we-are' },
  ABOUT_PURPOSE: { pageKey: 'About', newKey: 'about-purpose' },
  ABOUT_MISSION_VISION: { pageKey: 'About', newKey: 'about-mission-vision' },
  ABOUT_CORE_VALUE: { pageKey: 'About', newKey: 'about-core-value' },
  ABOUT_SOLUTION: { pageKey: 'About', newKey: 'about-solution' },
  ABOUT_GALLERY: { pageKey: 'About', newKey: 'about-gallery' },
  ABOUT_PARTNER: { pageKey: 'About', newKey: 'about-partner' },
  ABOUT_CTA: { pageKey: 'About', newKey: 'about-cta' },
  // Contact (4)
  CONTACT_HERO: { pageKey: 'Contact', newKey: 'contact-hero' },
  CONTACT_INFO: { pageKey: 'Contact', newKey: 'contact-info' },
  CONTACT_LOCATION: { pageKey: 'Contact', newKey: 'contact-location' },
  CONTACT_CTA: { pageKey: 'Contact', newKey: 'contact-cta' },
  // Solutions (6)
  SOLUTIONS_HERO: { pageKey: 'Solutions', newKey: 'solutions-hero' },
  SOLUTIONS_HOUSEHOLD_FILTERS: {
    pageKey: 'Solutions',
    newKey: 'solutions-household-filters',
  },
  SOLUTIONS_VENDING: { pageKey: 'Solutions', newKey: 'solutions-vending' },
  SOLUTIONS_BUSINESS: { pageKey: 'Solutions', newKey: 'solutions-business' },
  SOLUTIONS_REPLACEMENT_FILTERS: {
    pageKey: 'Solutions',
    newKey: 'solutions-replacement-filters',
  },
  SOLUTIONS_INSTALLATION_EDUCATION: {
    pageKey: 'Solutions',
    newKey: 'solutions-installation-education',
  },
};

/**
 * cms_sections is unique on (project, section_key) globally — NOT scoped
 * by page_key. An uncurated WATER page (e.g. "Products") is free to use
 * any section_key string, including one that happens to already be a
 * target of one of these renames (e.g. a "Products" section keyed
 * "about-hero"). If that occupant exists, renaming "About"'s "ABOUT_HERO"
 * row to "about-hero" would violate the unique constraint mid-transaction,
 * after some renames have already run. Preflight every target key
 * project-wide first and abort with a full, actionable report before
 * mutating anything.
 *
 * A target conflict only matters when this rename will actually run: if
 * no row is still saved under the old key on its intended page (the
 * common case — this migration is mostly a no-op safety net), a
 * pre-existing canonical occupant is unrelated and must not block the
 * migration (regression: Codex finding — a generic-page row already using
 * e.g. "about-hero" must not fail this migration when there is no
 * "About"/"ABOUT_HERO" row to rename into it).
 */
async function assertNoTargetKeyConflicts(
  queryRunner: QueryRunner,
  renames: Record<string, { pageKey: string; newKey: string }>,
): Promise<void> {
  const conflicts: string[] = [];

  for (const [oldKey, { pageKey, newKey }] of Object.entries(renames)) {
    const [{ count: sourceCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = LOWER($1) AND section_key = $2`,
      [pageKey, oldKey],
    )) as [{ count: number }];

    if (sourceCount === 0) {
      continue;
    }

    const [{ count: targetCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND section_key = $1`,
      [newKey],
    )) as [{ count: number }];

    if (targetCount > 0) {
      conflicts.push(`"${newKey}" (rename target of "${pageKey}"."${oldKey}")`);
    }
  }

  if (conflicts.length > 0) {
    throw new Error(
      `Cannot rename WATER sectionKeys: the following canonical key(s) are already used by another row for this project — cms_sections is unique on (project, section_key), not scoped by page, so an uncurated-page section using one of these strings blocks the rename: ${conflicts.join(', ')}. Resolve the conflicting row(s) manually (rename or remove them) before re-running this migration.`,
    );
  }
}

export class RenameRemainingWaterSectionKeys1790045306732 implements MigrationInterface {
  name = 'RenameRemainingWaterSectionKeys1790045306732';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await assertNoTargetKeyConflicts(queryRunner, KEY_RENAMES);

    const [{ count: beforeCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER'`,
    )) as [{ count: number }];

    for (const [oldKey, { pageKey, newKey }] of Object.entries(KEY_RENAMES)) {
      await queryRunner.query(
        `UPDATE cms_sections SET section_key = $1 WHERE project = 'WATER' AND LOWER(page_key) = LOWER($2) AND section_key = $3`,
        [newKey, pageKey, oldKey],
      );
    }

    const [{ count: afterCount }] = (await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER'`,
    )) as [{ count: number }];

    if (beforeCount !== afterCount) {
      throw new Error(
        `WATER section row count changed during key rename (before=${beforeCount}, after=${afterCount}); aborting so the transaction rolls back.`,
      );
    }

    for (const [oldKey, { pageKey }] of Object.entries(KEY_RENAMES)) {
      const [{ count: remaining }] = (await queryRunner.query(
        `SELECT COUNT(*)::int AS count FROM cms_sections WHERE project = 'WATER' AND LOWER(page_key) = LOWER($1) AND section_key = $2`,
        [pageKey, oldKey],
      )) as [{ count: number }];

      if (remaining > 0) {
        throw new Error(
          `${remaining} WATER "${pageKey}" section(s) still under old key "${oldKey}" after rename (likely a unique-key conflict with an already-existing new-key row); aborting so the transaction rolls back.`,
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const reverseRenames = Object.fromEntries(
      Object.entries(KEY_RENAMES).map(([oldKey, { pageKey, newKey }]) => [
        newKey,
        { pageKey, newKey: oldKey },
      ]),
    );
    await assertNoTargetKeyConflicts(queryRunner, reverseRenames);

    for (const [oldKey, { pageKey, newKey }] of Object.entries(KEY_RENAMES)) {
      await queryRunner.query(
        `UPDATE cms_sections SET section_key = $1 WHERE project = 'WATER' AND LOWER(page_key) = LOWER($2) AND section_key = $3`,
        [oldKey, pageKey, newKey],
      );
    }
  }
}
