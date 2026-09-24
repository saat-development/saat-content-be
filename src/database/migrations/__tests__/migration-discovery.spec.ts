import { readdirSync } from 'fs';
import { join } from 'path';

describe('migration discovery (regression: Codex finding — data-source.ts globs src/database/migrations/*{.ts,.js}, which must never match a test file)', () => {
  it('has no *.spec.ts or *.test.ts file directly inside src/database/migrations — the migration CLI has no Jest globals and crashes on `describe` if one is imported', () => {
    const migrationsDir = join(__dirname, '..');
    const entries = readdirSync(migrationsDir, { withFileTypes: true });

    const testFilesAtTopLevel = entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => /\.(spec|test)\.ts$/.test(name));

    expect(testFilesAtTopLevel).toEqual([]);
  });

  it('every top-level file in src/database/migrations is a real MigrationInterface implementation, not a test module', () => {
    const migrationsDir = join(__dirname, '..');
    const entries = readdirSync(migrationsDir, { withFileTypes: true });

    const topLevelTsFiles = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .map((entry) => entry.name);

    expect(topLevelTsFiles.length).toBeGreaterThan(0);

    for (const fileName of topLevelTsFiles) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const migrationModule = require(join(migrationsDir, fileName)) as Record<
        string,
        unknown
      >;
      const exportedClasses = Object.values(migrationModule).filter(
        (value): value is new () => { up: unknown; down: unknown } =>
          typeof value === 'function',
      );

      expect(exportedClasses.length).toBeGreaterThan(0);
      for (const MigrationClass of exportedClasses) {
        const instance = new MigrationClass();
        expect(typeof instance.up).toBe('function');
        expect(typeof instance.down).toBe('function');
      }
    }
  });
});
