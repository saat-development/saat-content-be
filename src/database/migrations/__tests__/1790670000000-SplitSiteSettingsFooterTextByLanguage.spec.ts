import { QueryRunner } from 'typeorm';
import { SplitSiteSettingsFooterTextByLanguage1790670000000 } from '../1790670000000-SplitSiteSettingsFooterTextByLanguage';

describe('SplitSiteSettingsFooterTextByLanguage1790670000000', () => {
  let migration: SplitSiteSettingsFooterTextByLanguage1790670000000;
  let query: jest.Mock;
  let queryRunner: QueryRunner;

  beforeEach(() => {
    migration = new SplitSiteSettingsFooterTextByLanguage1790670000000();
    query = jest.fn();
    queryRunner = { query } as unknown as QueryRunner;
  });

  describe('up', () => {
    it('copies the legacy footer_text value into both footer_text_en and footer_text_km', async () => {
      query.mockResolvedValue(undefined);

      await migration.up(queryRunner);

      const copyCall = query.mock.calls.find(([sql]: [string]) =>
        sql.startsWith('UPDATE "site_settings" SET'),
      );
      expect(copyCall?.[0]).toContain(
        '"footer_text_en" = "footer_text", "footer_text_km" = "footer_text"',
      );
    });
  });

  describe('down', () => {
    it('allows the revert when footer_text_km equals footer_text_en for every row (matches what up() produced, or an admin coincidentally set the same value)', async () => {
      query.mockResolvedValue([{ count: '0' }]);

      await expect(migration.down(queryRunner)).resolves.toBeUndefined();

      const mutationCalls = query.mock.calls.filter(
        ([sql]: [string]) =>
          sql.startsWith('ALTER TABLE') || sql.startsWith('UPDATE'),
      );
      expect(mutationCalls.length).toBeGreaterThan(0);
    });

    it('refuses the revert when footer_text_km diverges from footer_text_en on any row (independently edited Khmer content that would be lost)', async () => {
      query.mockResolvedValue([{ count: '1' }]);

      await expect(migration.down(queryRunner)).rejects.toThrow(
        /differs from footer_text_en/,
      );

      const mutationCalls = query.mock.calls.filter(
        ([sql]: [string]) =>
          sql.startsWith('ALTER TABLE') || sql.startsWith('UPDATE'),
      );
      expect(mutationCalls).toHaveLength(0);
    });

    it('checks divergence with IS DISTINCT FROM, not equality, so it also catches one side being null while the other is not', async () => {
      query.mockResolvedValue([{ count: '0' }]);

      await migration.down(queryRunner);

      const divergenceCheck = query.mock.calls.find(([sql]: [string]) =>
        sql.includes('footer_text_km'),
      );
      expect(divergenceCheck?.[0]).toContain(
        '"footer_text_km" IS DISTINCT FROM "footer_text_en"',
      );
    });
  });
});
