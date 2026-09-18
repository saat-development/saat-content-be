/**
 * One-time migration tool: copies existing local upload files into the
 * configured MinIO bucket, using the EXACT SAME storageKey the database
 * already has. It never changes any DB row and never deletes a local
 * file — it only reads local files and writes/reads MinIO objects.
 *
 * This exists because Media Library and avatar storage now read
 * exclusively from MinIO (see MediaStorageService/AvatarStorageService).
 * Rows written back when the app still used local disk kept their
 * storageKey unchanged, so those objects must be copied into MinIO once
 * before the MinIO-only application is deployed, or reads for them will
 * 404.
 *
 * Discovers what to migrate entirely from the database (active
 * MediaAsset rows and Users with an avatarStorageKey) — no hardcoded IDs.
 *
 * Usage:
 *   npm run storage:migrate-minio
 *     Dry run (default, no writes). Safe to run at any time, including
 *     while the old application is still accepting storage writes.
 *
 *   npm run storage:migrate-minio -- --execute --confirm-write-freeze
 *     Performs the copies. Requires --confirm-write-freeze: the operator
 *     is explicitly confirming that storage writes (media/avatar
 *     upload, replace, delete) are frozen — e.g. the old application has
 *     been stopped or placed into maintenance mode — for the duration of
 *     the migration. --execute without --confirm-write-freeze is
 *     refused and performs no MinIO or database work at all.
 *
 *     Execute mode also re-scans the database references after
 *     migrating and compares them against the initial scan; if they
 *     differ (a concurrent write slipped through), it reports failure
 *     without deleting anything and asks the operator to re-run once
 *     writes are actually frozen. Only if the reference set is
 *     unchanged does it run a final verification pass and declare
 *     success.
 *
 * Configuration (migration-only, not used by the running application):
 *   LEGACY_MEDIA_UPLOAD_DIR   Root directory the old local uploads lived
 *                             under. Takes precedence over MEDIA_UPLOAD_DIR
 *                             below when both are set.
 *   MEDIA_UPLOAD_DIR          The previous runtime config variable for the
 *                             same directory. Kept as a fallback here only
 *                             so a historical deployment's real path is
 *                             picked up automatically; it is not read by
 *                             any runtime storage service anymore.
 *   Falls back to "uploads" (resolved against the current working
 *   directory) if neither is set.
 *
 * Also requires the standard DB (DB_HOST/DB_PORT/...) and MinIO
 * (MINIO_ENDPOINT/MINIO_PORT/MINIO_USE_SSL/MINIO_ACCESS_KEY/
 * MINIO_SECRET_KEY/MINIO_BUCKET) environment variables already used
 * elsewhere in this project.
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import { resolve } from 'path';
import { Client } from 'minio';
import type { Readable } from 'node:stream';
import { IsNull } from 'typeorm';
import { getMinioConfig } from '../config/minio.config';
import { MediaAsset } from '../modules/media/entities/media-asset.entity';
import { User } from '../modules/users/entities/user.entity';
import dataSource from '../data-source';

type ReferenceKind = 'media' | 'avatar';

type StorageReference = {
  kind: ReferenceKind;
  id: string;
  storageKey: string;
};

type ReferenceStatus =
  | 'MIGRATED' // execute mode: copy just succeeded
  | 'CANDIDATE' // dry run: local exists, MinIO missing — would migrate
  | 'ALREADY_MIGRATED' // MinIO exists, local missing
  | 'MATCH' // both exist and verified identical — nothing to do
  | 'MISMATCH' // both exist but differ — needs manual attention, never overwritten
  | 'BROKEN' // neither exists — dangling DB reference
  | 'FAILED'; // execute mode: copy was attempted and failed

type ReferenceResult = StorageReference & {
  status: ReferenceStatus;
  detail?: string;
};

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  );
}

function isMinioNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 'NotFound' || code === 'NoSuchKey';
}

async function sha256OfStream(stream: Readable): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

async function localFileSize(absolutePath: string): Promise<number | null> {
  try {
    const info = await stat(absolutePath);
    return info.isFile() ? info.size : null;
  } catch (error: unknown) {
    if (isEnoent(error)) {
      return null;
    }
    // A permission error (or anything else) is not "missing" — it's
    // unknown, so it must propagate rather than being silently treated
    // as a broken reference.
    throw error;
  }
}

async function minioObjectSize(
  client: Client,
  bucket: string,
  key: string,
): Promise<number | null> {
  try {
    const info = await client.statObject(bucket, key);
    return info.size;
  } catch (error: unknown) {
    if (isMinioNotFound(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Legacy local upload root for THIS SCRIPT ONLY. LEGACY_MEDIA_UPLOAD_DIR
 * explicitly overrides everything; otherwise MEDIA_UPLOAD_DIR (the old
 * runtime config variable) is honored so a historical deployment's real
 * path is picked up automatically; otherwise defaults to "uploads".
 * Never read by any runtime storage service.
 */
function resolveLegacyRoot(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.LEGACY_MEDIA_UPLOAD_DIR ?? env.MEDIA_UPLOAD_DIR ?? 'uploads';
  return resolve(raw);
}

type CliFlags = {
  execute: boolean;
  confirmWriteFreeze: boolean;
};

function parseCliFlags(argv: string[]): CliFlags {
  return {
    execute: argv.includes('--execute'),
    confirmWriteFreeze: argv.includes('--confirm-write-freeze'),
  };
}

const WRITE_FREEZE_ERROR = [
  '--execute requires --confirm-write-freeze.',
  '',
  'Storage writes are not confirmed to be frozen. Before running this',
  'migration with --execute, stop the old application, place it into',
  'maintenance mode, or otherwise ensure no media or avatar upload,',
  'replace, or delete request can be accepted while migration runs.',
  'A concurrent write during migration can leave a newly written file',
  'unmigrated even though the migration would otherwise report success.',
  '',
  'Once writes are frozen, re-run with:',
  '  npm run storage:migrate-minio -- --execute --confirm-write-freeze',
].join('\n');

/**
 * Returns a clear error message if --execute was requested without
 * --confirm-write-freeze, or null if the flags are acceptable. Dry runs
 * (execute=false) never require confirmation.
 */
function getWriteFreezeError(flags: CliFlags): string | null {
  if (flags.execute && !flags.confirmWriteFreeze) {
    return WRITE_FREEZE_ERROR;
  }
  return null;
}

function referenceIdentity(reference: StorageReference): string {
  return `${reference.kind}:${reference.id}:${reference.storageKey}`;
}

/**
 * Deterministic comparison of two reference snapshots — order-independent,
 * detects additions, removals, and storageKey changes (e.g. a media
 * replacement or a new avatar upload that landed between the two scans).
 */
function referencesEqual(
  a: StorageReference[],
  b: StorageReference[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }

  const aSorted = a.map(referenceIdentity).sort();
  const bSorted = b.map(referenceIdentity).sort();

  return aSorted.every((value, index) => value === bSorted[index]);
}

function hasUnresolvedIssues(results: ReferenceResult[]): boolean {
  return results.some(
    (result) =>
      result.status === 'BROKEN' ||
      result.status === 'MISMATCH' ||
      result.status === 'FAILED',
  );
}

/**
 * Used for the post-migration final verification pass: true if any
 * reference still needs work (CANDIDATE), is dangling (BROKEN), or
 * differs unexpectedly (MISMATCH). MATCH and ALREADY_MIGRATED are the
 * only acceptable terminal states.
 */
function hasRemainingMigrationWork(results: ReferenceResult[]): boolean {
  return results.some(
    (result) =>
      result.status === 'CANDIDATE' ||
      result.status === 'BROKEN' ||
      result.status === 'MISMATCH',
  );
}

async function collectReferences(): Promise<StorageReference[]> {
  const mediaRepository = dataSource.getRepository(MediaAsset);
  const userRepository = dataSource.getRepository(User);

  const activeMedia = await mediaRepository.find({
    where: { deletedAt: IsNull() },
    select: { id: true, storageKey: true, deletedAt: true },
  });

  const usersWithAvatars = await userRepository
    .createQueryBuilder('user')
    .select(['user.id', 'user.avatarStorageKey'])
    .where('user.avatarStorageKey IS NOT NULL')
    .getMany();

  const references: StorageReference[] = [];

  for (const media of activeMedia) {
    if (media.deletedAt !== null) {
      // Soft-deleted MediaAsset rows are intentionally excluded from
      // migration scope.
      continue;
    }
    references.push({
      kind: 'media',
      id: media.id,
      storageKey: media.storageKey,
    });
  }

  for (const user of usersWithAvatars) {
    if (user.avatarStorageKey) {
      references.push({
        kind: 'avatar',
        id: user.id,
        storageKey: user.avatarStorageKey,
      });
    }
  }

  return references;
}

async function verifyCopy(
  client: Client,
  bucket: string,
  legacyRoot: string,
  reference: StorageReference,
): Promise<void> {
  const localPath = resolve(legacyRoot, reference.storageKey);

  const minioInfo = await client.statObject(bucket, reference.storageKey);
  const localInfo = await stat(localPath);

  if (minioInfo.size !== localInfo.size) {
    throw new Error(
      `post-copy size mismatch for "${reference.storageKey}": local=${localInfo.size} minio=${minioInfo.size}`,
    );
  }

  const [localHash, minioHash] = await Promise.all([
    sha256OfStream(createReadStream(localPath)),
    sha256OfStream(await client.getObject(bucket, reference.storageKey)),
  ]);

  if (localHash !== minioHash) {
    throw new Error(
      `post-copy checksum mismatch for "${reference.storageKey}"`,
    );
  }
}

async function processReference(
  client: Client,
  bucket: string,
  legacyRoot: string,
  execute: boolean,
  reference: StorageReference,
): Promise<ReferenceResult> {
  const localPath = resolve(legacyRoot, reference.storageKey);

  const [localSize, minioSize] = await Promise.all([
    localFileSize(localPath),
    minioObjectSize(client, bucket, reference.storageKey),
  ]);

  const localExists = localSize !== null;
  const minioExists = minioSize !== null;

  if (!localExists && !minioExists) {
    return {
      ...reference,
      status: 'BROKEN',
      detail: 'neither the local file nor a MinIO object exists',
    };
  }

  if (!localExists && minioExists) {
    return { ...reference, status: 'ALREADY_MIGRATED' };
  }

  if (localExists && minioExists) {
    if (localSize !== minioSize) {
      return {
        ...reference,
        status: 'MISMATCH',
        detail: `size differs: local=${localSize} minio=${minioSize}; not overwritten`,
      };
    }

    const [localHash, minioHash] = await Promise.all([
      sha256OfStream(createReadStream(localPath)),
      sha256OfStream(await client.getObject(bucket, reference.storageKey)),
    ]);

    if (localHash !== minioHash) {
      return {
        ...reference,
        status: 'MISMATCH',
        detail: 'same size but different SHA-256 checksum; not overwritten',
      };
    }

    return { ...reference, status: 'MATCH' };
  }

  // localExists && !minioExists — the actual migration candidate.
  if (!execute) {
    return { ...reference, status: 'CANDIDATE' };
  }

  if (localSize === null) {
    // Unreachable: localExists (checked above) is derived from
    // localSize !== null. Guarded explicitly so TypeScript can narrow the
    // type without an unsafe assertion.
    throw new Error('Internal error: expected a known local file size');
  }

  try {
    await client.putObject(
      bucket,
      reference.storageKey,
      createReadStream(localPath),
      localSize,
    );
    await verifyCopy(client, bucket, legacyRoot, reference);

    return { ...reference, status: 'MIGRATED' };
  } catch (error: unknown) {
    return {
      ...reference,
      status: 'FAILED',
      detail: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

function printReport(results: ReferenceResult[], execute: boolean): void {
  const byStatus = new Map<ReferenceStatus, ReferenceResult[]>();
  for (const result of results) {
    const bucket = byStatus.get(result.status) ?? [];
    bucket.push(result);
    byStatus.set(result.status, bucket);
  }

  const order: ReferenceStatus[] = [
    'MIGRATED',
    'CANDIDATE',
    'ALREADY_MIGRATED',
    'MATCH',
    'MISMATCH',
    'BROKEN',
    'FAILED',
  ];

  console.log(
    `\n${execute ? 'EXECUTE' : 'DRY RUN'} — ${results.length} reference(s) discovered\n`,
  );

  for (const status of order) {
    const group = byStatus.get(status);
    if (!group || group.length === 0) continue;

    console.log(`${status} (${group.length}):`);
    for (const item of group) {
      const detail = item.detail ? ` — ${item.detail}` : '';
      console.log(`  [${item.kind}] ${item.id} -> ${item.storageKey}${detail}`);
    }
    console.log('');
  }

  const brokenOrMismatched =
    (byStatus.get('BROKEN')?.length ?? 0) +
    (byStatus.get('MISMATCH')?.length ?? 0) +
    (byStatus.get('FAILED')?.length ?? 0);

  if (brokenOrMismatched > 0) {
    console.log(
      `${brokenOrMismatched} reference(s) need manual attention (BROKEN/MISMATCH/FAILED).`,
    );
  } else {
    console.log('No broken references or mismatches found.');
  }

  if (!execute && (byStatus.get('CANDIDATE')?.length ?? 0) > 0) {
    console.log(
      '\nThis was a dry run — no objects were uploaded. Re-run with --execute (and --confirm-write-freeze) to perform the copies.',
    );
  }
}

async function main(): Promise<void> {
  const flags = parseCliFlags(process.argv.slice(2));

  const freezeError = getWriteFreezeError(flags);
  if (freezeError) {
    console.error(freezeError);
    process.exitCode = 1;
    return;
  }

  const { execute } = flags;
  const legacyRoot = resolveLegacyRoot();

  const minioConfig = getMinioConfig();
  const client = new Client({
    endPoint: minioConfig.endpoint,
    port: minioConfig.port,
    useSSL: minioConfig.useSSL,
    accessKey: minioConfig.accessKey,
    secretKey: minioConfig.secretKey,
  });
  const bucket = minioConfig.bucket;

  const bucketExists = await client.bucketExists(bucket);
  if (!bucketExists) {
    throw new Error(`Configured MinIO bucket "${bucket}" does not exist.`);
  }

  await dataSource.initialize();

  try {
    const initialReferences = await collectReferences();

    console.log(`Legacy local root: ${legacyRoot}`);
    console.log(`Target MinIO bucket: ${bucket}`);
    console.log(
      `Discovered ${initialReferences.length} storage reference(s) from the database.`,
    );

    const results: ReferenceResult[] = [];
    for (const reference of initialReferences) {
      results.push(
        await processReference(client, bucket, legacyRoot, execute, reference),
      );
    }

    printReport(results, execute);

    if (!execute) {
      if (hasUnresolvedIssues(results)) {
        process.exitCode = 1;
      }
      return;
    }

    console.log(
      '\nRe-scanning database references to detect concurrent writes during migration...',
    );
    const finalReferences = await collectReferences();

    if (!referencesEqual(initialReferences, finalReferences)) {
      console.error(
        '\nStorage references changed during migration. Concurrent storage ' +
          'writes may have occurred. Keep storage writes frozen and rerun ' +
          'the migration.',
      );
      process.exitCode = 1;
      return;
    }

    console.log('Reference set unchanged. Running final verification pass...');

    const verificationResults = await Promise.all(
      finalReferences.map((reference) =>
        processReference(client, bucket, legacyRoot, false, reference),
      ),
    );

    if (hasRemainingMigrationWork(verificationResults)) {
      console.error(
        '\nFinal verification found CANDIDATE/BROKEN/MISMATCH references ' +
          'after migration. Migration is NOT successful.',
      );
      printReport(verificationResults, false);
      process.exitCode = 1;
      return;
    }

    console.log(
      '\nMigration successful: the reference set was unchanged throughout ' +
        'migration and no CANDIDATE/BROKEN/MISMATCH references remain.',
    );
  } finally {
    await dataSource.destroy();
  }
}

// Guarded so this module can be `import`ed (e.g. by tests) without
// immediately connecting to a real database/MinIO server — it only runs
// when executed directly (`npm run storage:migrate-minio`).
if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      `Migration failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
    process.exitCode = 1;
  });
}

export {
  isEnoent,
  isMinioNotFound,
  localFileSize,
  minioObjectSize,
  processReference,
  verifyCopy,
  printReport,
  resolveLegacyRoot,
  parseCliFlags,
  getWriteFreezeError,
  referencesEqual,
  hasUnresolvedIssues,
  hasRemainingMigrationWork,
  collectReferences,
  main,
};
export type { StorageReference, ReferenceResult, ReferenceStatus, CliFlags };
