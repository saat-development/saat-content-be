import { QueryRunner } from 'typeorm';
import { RenameWaterHomeSectionKeys1790045271402 } from '../1790045271402-RenameWaterHomeSectionKeys';

describe('RenameWaterHomeSectionKeys1790045271402', () => {
  let migration: RenameWaterHomeSectionKeys1790045271402;
  let query: jest.Mock;
  let queryRunner: QueryRunner;

  beforeEach(() => {
    migration = new RenameWaterHomeSectionKeys1790045271402();
    query = jest.fn();
    queryRunner = { query } as unknown as QueryRunner;
  });

  it("checks every key's legacy-row existence on the page first, and skips the target-conflict check entirely when no legacy row is present (regression: Codex finding — a pre-existing canonical occupant must not block a no-op rename when there is no legacy row to rename into it)", async () => {
    query.mockResolvedValue([{ count: 0 }]); // no legacy rows for any key

    await migration.up(queryRunner);

    const sourceExistenceCalls = query.mock.calls.filter(
      ([sql]: [string]) =>
        sql.startsWith('SELECT') &&
        sql.includes('section_key = $1') &&
        sql.includes('page_key'),
    );
    expect(sourceExistenceCalls).toHaveLength(8);
    expect(
      sourceExistenceCalls.map(([, params]: [string, unknown[]]) => params[0]),
    ).toEqual(
      expect.arrayContaining([
        'HERO',
        'BENEFITS',
        'HOME_ABOUT_PREVIEW',
        'HOW_IT_WORKS',
        'IMPACT_STATS',
        'TESTIMONIALS',
        'VENDING_LOCATOR',
        'HOME_CTA',
      ]),
    );

    // With no legacy row for any key, the target-only conflict query must
    // never be issued at all.
    const targetOnlyCalls = query.mock.calls.filter(
      ([sql]: [string]) =>
        sql.startsWith('SELECT') &&
        sql.includes('section_key = $1') &&
        !sql.includes('page_key'),
    );
    expect(targetOnlyCalls).toHaveLength(0);
  });

  it('aborts before any mutation if a target key already exists on another row for this project, but only when the corresponding legacy row exists on this page (regression: Codex finding — a "Products" section already using "home-hero" must block the rename only when a "Home"/"HERO" row actually needs renaming into it)', async () => {
    query.mockImplementation((sql: string, params?: unknown[]) => {
      // Legacy-row existence check for "HERO" — exists.
      if (
        sql.includes('section_key = $1') &&
        sql.includes('page_key') &&
        params?.[0] === 'HERO'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      // Target-conflict check for "home-hero" — already taken.
      if (
        sql.includes('section_key = $1') &&
        !sql.includes('page_key') &&
        params?.[0] === 'home-hero'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).rejects.toThrow(
      /"home-hero" \(rename target of "HERO"\)/,
    );

    // No UPDATE must have been issued — the conflict is caught before any
    // mutation, not partway through.
    const updateCalls = query.mock.calls.filter(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );
    expect(updateCalls).toHaveLength(0);
  });

  it('does not abort when a target key is already taken but its legacy row is absent (no-op rename for that key)', async () => {
    query.mockImplementation((sql: string, params?: unknown[]) => {
      // No legacy "HERO" row exists on "Home".
      if (
        sql.includes('section_key = $1') &&
        sql.includes('page_key') &&
        params?.[0] === 'HERO'
      ) {
        return Promise.resolve([{ count: 0 }]);
      }
      // A generic-page row already occupies "home-hero" — irrelevant here
      // since there is no "HERO" row to rename into it.
      if (
        sql.includes('section_key = $1') &&
        !sql.includes('page_key') &&
        params?.[0] === 'home-hero'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).resolves.toBeUndefined();
  });

  it('matches page_key case-insensitively in every page-scoped query (regression: Codex finding — a legacy row with page_key = "home" must still be migrated)', async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.up(queryRunner);

    const pageScopedSql = query.mock.calls
      .map(([sql]: [string]) => sql)
      .filter((sql: string) => sql.includes('page_key'));

    // Every query touching this migration's rows by page must use a
    // case-insensitive comparison, matching the app's own
    // normalizePageKey/pageKeysEqual behavior — not an exact
    // page_key = 'Home' match that would miss a lowercase legacy row.
    for (const sql of pageScopedSql) {
      expect(sql).toContain("LOWER(page_key) = 'home'");
      expect(sql).not.toContain(`page_key = 'Home'`);
    }

    const updateCalls = query.mock.calls.filter(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );
    expect(updateCalls).toHaveLength(8);
  });

  it('down() also checks legacy-row existence project-wide and matches page_key case-insensitively', async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.down(queryRunner);

    const sourceExistenceCalls = query.mock.calls.filter(
      ([sql]: [string]) =>
        sql.startsWith('SELECT') &&
        sql.includes('section_key = $1') &&
        sql.includes('page_key'),
    );
    expect(sourceExistenceCalls).toHaveLength(8);

    const updateSql = query.mock.calls
      .map(([sql]: [string]) => sql)
      .filter((sql: string) => sql.startsWith('UPDATE cms_sections'));
    for (const sql of updateSql) {
      expect(sql).toContain("LOWER(page_key) = 'home'");
    }
  });

  it('aborts if a row remains under an old key after the rename', async () => {
    let callIndex = 0;
    query.mockImplementation(() => {
      callIndex += 1;
      if (callIndex >= 1 && callIndex <= 8)
        return Promise.resolve([{ count: 0 }]); // preflight (no conflicts)
      if (callIndex === 9) return Promise.resolve([{ count: 3 }]); // beforeCount
      if (callIndex >= 10 && callIndex <= 17) return Promise.resolve(undefined); // 8 UPDATEs
      if (callIndex === 18) return Promise.resolve([{ count: 3 }]); // afterCount unchanged
      if (callIndex === 19) return Promise.resolve([{ count: 1 }]); // remaining-key check fails
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).rejects.toThrow(
      /still under an old key/,
    );
  });
});
