import { QueryRunner } from 'typeorm';
import { RenameRemainingWaterSectionKeys1790045306732 } from '../1790045306732-RenameRemainingWaterSectionKeys';

describe('RenameRemainingWaterSectionKeys1790045306732', () => {
  let migration: RenameRemainingWaterSectionKeys1790045306732;
  let query: jest.Mock;
  let queryRunner: QueryRunner;

  beforeEach(() => {
    migration = new RenameRemainingWaterSectionKeys1790045306732();
    query = jest.fn();
    queryRunner = { query } as unknown as QueryRunner;
  });

  it("checks each key's legacy-row existence on its own page first, and skips the target-conflict check entirely when no legacy row is present (regression: Codex finding — a pre-existing canonical occupant must not block a no-op rename when there is no legacy row to rename into it)", async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.up(queryRunner);

    const allCalls = query.mock.calls;
    const firstUpdateIndex = allCalls.findIndex(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );

    const sourceExistenceCalls = allCalls
      .slice(0, firstUpdateIndex)
      .filter(([sql]: [string]) =>
        sql.includes('LOWER(page_key) = LOWER($1) AND section_key = $2'),
      );
    expect(sourceExistenceCalls).toHaveLength(22);

    const faqPreflight = sourceExistenceCalls.find(
      ([, params]: [string, unknown[]]) => params[1] === 'FAQ',
    );
    expect(faqPreflight?.[1]).toEqual(['Home', 'FAQ']);

    // With no legacy row for any key, the target-only conflict query (bare
    // project + section_key, no page_key) must never be issued.
    const targetOnlyCalls = allCalls
      .slice(0, firstUpdateIndex)
      .filter(
        ([sql]: [string]) =>
          sql.startsWith('SELECT') &&
          sql.includes('section_key = $1') &&
          !sql.includes('page_key'),
      );
    expect(targetOnlyCalls).toHaveLength(0);
  });

  it('aborts before any mutation if a target key already exists on another row for this project, but only when the corresponding legacy row exists on its page (regression: Codex finding — a "Products" section already using "about-hero" must block the rename only when an "About"/"ABOUT_HERO" row actually needs renaming into it)', async () => {
    query.mockImplementation((sql: string, params?: unknown[]) => {
      // Legacy-row existence check for "About"."ABOUT_HERO" — exists.
      if (
        sql.includes('LOWER(page_key) = LOWER($1) AND section_key = $2') &&
        params?.[0] === 'About' &&
        params?.[1] === 'ABOUT_HERO'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      // Target-conflict check for "about-hero" — already taken.
      if (
        sql.startsWith('SELECT') &&
        sql.includes('section_key = $1') &&
        !sql.includes('page_key') &&
        params?.[0] === 'about-hero'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).rejects.toThrow(
      /"about-hero" \(rename target of "About"\."ABOUT_HERO"\)/,
    );

    const updateCalls = query.mock.calls.filter(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );
    expect(updateCalls).toHaveLength(0);
  });

  it('does not abort when a target key is already taken but its legacy row is absent on that page (no-op rename for that key)', async () => {
    query.mockImplementation((sql: string, params?: unknown[]) => {
      // No legacy "About"."ABOUT_HERO" row exists.
      if (
        sql.includes('LOWER(page_key) = LOWER($1) AND section_key = $2') &&
        params?.[0] === 'About' &&
        params?.[1] === 'ABOUT_HERO'
      ) {
        return Promise.resolve([{ count: 0 }]);
      }
      // A generic-page row already occupies "about-hero" — irrelevant here
      // since there is no "ABOUT_HERO" row to rename into it.
      if (
        sql.startsWith('SELECT') &&
        sql.includes('section_key = $1') &&
        !sql.includes('page_key') &&
        params?.[0] === 'about-hero'
      ) {
        return Promise.resolve([{ count: 1 }]);
      }
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).resolves.toBeUndefined();
  });

  it('scopes every UPDATE to its own intended pageKey (regression: Codex finding — a generic-page section sharing an alias string must never be rewritten)', async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.up(queryRunner);

    const updateCalls = query.mock.calls.filter(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );

    // Every one of the 22 renames must include a page_key comparison
    // (case-insensitive) scoped to its own intended page, not a bare
    // project + section_key match.
    expect(updateCalls).toHaveLength(22);
    for (const [sql, params] of updateCalls) {
      expect(sql).toContain('LOWER(page_key) = LOWER($2)');
      expect(params).toHaveLength(3);
    }

    const faqUpdate = updateCalls.find(
      ([, params]: [string, unknown[]]) => params[2] === 'FAQ',
    );
    expect(faqUpdate?.[1]).toEqual(['home-faq', 'Home', 'FAQ']);

    const aboutHeroUpdate = updateCalls.find(
      ([, params]: [string, unknown[]]) => params[2] === 'ABOUT_HERO',
    );
    expect(aboutHeroUpdate?.[1]).toEqual(['about-hero', 'About', 'ABOUT_HERO']);
  });

  it('checks the remaining-old-key count per (pageKey, oldKey) pair, not project-wide (so a same-key row on a different page is never mistaken for a failed rename)', async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.up(queryRunner);

    // This query shape is used twice per key — once as the pre-rename
    // legacy-row existence check, and again as the post-rename
    // remaining-old-key check — so isolate the calls issued after the last
    // UPDATE to count only the latter.
    const allCalls = query.mock.calls;
    const lastUpdateIndex = allCalls
      .map(([sql]: [string]) => sql)
      .reduce(
        (lastIndex: number, sql: string, index: number) =>
          sql.startsWith('UPDATE cms_sections') ? index : lastIndex,
        -1,
      );

    const remainingCountCalls = allCalls
      .slice(lastUpdateIndex + 1)
      .filter(([sql]: [string]) =>
        sql.includes('LOWER(page_key) = LOWER($1) AND section_key = $2'),
      );
    expect(remainingCountCalls).toHaveLength(22);
  });

  it('aborts (throws) if a row remains under an old key on its intended page after the rename', async () => {
    let callIndex = 0;
    query.mockImplementation(() => {
      callIndex += 1;
      if (callIndex >= 1 && callIndex <= 22)
        return Promise.resolve([{ count: 0 }]); // preflight (no conflicts)
      if (callIndex === 23) return Promise.resolve([{ count: 5 }]); // beforeCount
      if (callIndex >= 24 && callIndex <= 45) return Promise.resolve(undefined); // 22 UPDATEs
      if (callIndex === 46) return Promise.resolve([{ count: 5 }]); // afterCount unchanged
      if (callIndex === 47) return Promise.resolve([{ count: 1 }]); // first remaining-key check fails
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).rejects.toThrow(
      /still under old key/,
    );
  });

  it('rolls back (throws before any remaining-key check) if the project-wide row count changed during the rename', async () => {
    let callIndex = 0;
    query.mockImplementation(() => {
      callIndex += 1;
      if (callIndex >= 1 && callIndex <= 22)
        return Promise.resolve([{ count: 0 }]); // preflight (no conflicts)
      if (callIndex === 23) return Promise.resolve([{ count: 5 }]); // beforeCount
      if (callIndex >= 24 && callIndex <= 45) return Promise.resolve(undefined); // 22 UPDATEs
      if (callIndex === 46) return Promise.resolve([{ count: 4 }]); // afterCount changed
      return Promise.resolve([{ count: 0 }]);
    });

    await expect(migration.up(queryRunner)).rejects.toThrow(
      /row count changed/,
    );
  });

  it('down() also checks legacy-row existence project-wide (reversed direction) and reverses each rename scoped to the same intended pageKey', async () => {
    query.mockResolvedValue([{ count: 0 }]);

    await migration.down(queryRunner);

    const allCalls = query.mock.calls;
    const firstUpdateIndex = allCalls.findIndex(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );

    const sourceExistenceCalls = allCalls
      .slice(0, firstUpdateIndex)
      .filter(([sql]: [string]) =>
        sql.includes('LOWER(page_key) = LOWER($1) AND section_key = $2'),
      );
    expect(sourceExistenceCalls).toHaveLength(22);
    // Reversed direction: down()'s existence check looks for rows still
    // under the NEW keys (its own rename sources), e.g. "home-faq".
    expect(
      sourceExistenceCalls.some(
        ([, params]: [string, unknown[]]) => params[1] === 'home-faq',
      ),
    ).toBe(true);

    const updateCalls = query.mock.calls.filter(([sql]: [string]) =>
      sql.startsWith('UPDATE cms_sections'),
    );
    expect(updateCalls).toHaveLength(22);

    const faqRevert = updateCalls.find(
      ([, params]: [string, unknown[]]) => params[0] === 'FAQ',
    );
    expect(faqRevert?.[1]).toEqual(['FAQ', 'Home', 'home-faq']);
  });
});
