# MinIO storage migration

Media Library and avatar uploads now read exclusively from MinIO
(`MediaStorageService` / `AvatarStorageService` → `MinioService`). There is
no local-filesystem fallback at runtime.

Any `MediaAsset`/`User` row written while the application still used local
disk kept its `storageKey`/`avatarStorageKey` unchanged — those objects
must exist in the configured MinIO bucket under that exact same key, or
reads for them will 404 after this deployment.

`src/database/migrate-storage-to-minio.ts` is the one-time tool that copies
those old local files into MinIO under the same key. It never modifies a
database row and never deletes a local file.

## Rollout order

1. Configure and verify MinIO for the target environment: `MINIO_ENDPOINT`,
   `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`,
   `MINIO_BUCKET`, and confirm the configured bucket exists (the
   application refuses to start against a missing bucket — see
   `MinioService.onModuleInit()` — and the migration tool checks this too
   before doing any work).
2. Run the migration in **dry-run mode** (the default — performs no
   writes). This is safe to run at any time, including while the old
   application is still active and accepting media/avatar writes:
   ```bash
   LEGACY_MEDIA_UPLOAD_DIR=uploads npm run storage:migrate-minio
   ```
3. Review the report. Every reference lands in one bucket:
   - `CANDIDATE` — local file exists, MinIO object missing; would be copied.
   - `ALREADY_MIGRATED` — MinIO object exists, local file already gone.
   - `MATCH` — both exist and verified byte-identical (size + SHA-256);
     nothing to do.
   - `MISMATCH` — both exist but differ; never overwritten automatically,
     needs manual inspection.
   - `BROKEN` — neither the local file nor a MinIO object exists for that
     DB row; a genuinely dangling reference, needs manual investigation.
4. **Stop the old backend, or place it into maintenance mode**, so no
   media/avatar upload, replacement, or delete request can be accepted for
   the remainder of the migration. This step is mandatory before running
   `--execute` — see "Concurrent writes" below.
5. Run the migration for real:
   ```bash
   LEGACY_MEDIA_UPLOAD_DIR=uploads npm run storage:migrate-minio -- --execute --confirm-write-freeze
   ```
   `--confirm-write-freeze` is a required, explicit acknowledgement that
   storage writes are frozen (step 4). `--execute` without it is refused
   immediately — no MinIO connection, no database connection, no uploads —
   and prints an explanation of why.
6. The script performs the migration: for every `CANDIDATE`, it copies the
   local file into MinIO under the identical `storageKey`, then
   immediately re-verifies the copy (size + streamed SHA-256) before
   reporting it `MIGRATED`.
7. The script then **re-scans the database references** and compares them
   against the snapshot taken at the start of the run.
8. **If the reference set changed** (a new upload, a replacement that
   changed a `storageKey`, or a removal slipped in despite the write
   freeze), the script does **not** report success. It exits non-zero,
   prints `Storage references changed during migration...`, and does not
   delete or modify anything — it asks you to confirm writes are actually
   frozen and re-run.
9. **If the reference set is unchanged**, the script runs a final
   verification pass over every reference and only declares the migration
   successful when **zero** `CANDIDATE`, `BROKEN`, or `MISMATCH` remain
   (`MATCH` and `ALREADY_MIGRATED` are the accepted terminal states).
10. Deploy the MinIO-only application once the script reports success.
11. Keep the old local upload directory in place temporarily after
    deployment, in case a rollback to a previous release is needed.
12. Only remove the old local files later, once the MinIO-only deployment
    has been running successfully in production for a comfortable
    verification period. This is a separate, manual decision — the tool
    does not do it for you.

## Concurrent writes during migration

If the old backend keeps accepting media/avatar writes while `--execute`
runs, a new or replaced `storageKey` can be written after the initial scan
and would otherwise be silently skipped — the migration could then report
success even though that file still exists only on local disk.

This is why `--execute` requires `--confirm-write-freeze` (step 5) and why
the script re-scans and compares references before declaring success
(steps 7–9). If you see the "Storage references changed during migration"
failure, it means a write happened during the run — double-check the write
freeze is actually in effect (old backend stopped/maintenance mode) before
re-running.

## Legacy local root precedence

The migration script resolves the old local upload directory with this
exact precedence, evaluated once per run:

```
LEGACY_MEDIA_UPLOAD_DIR
  ??
MEDIA_UPLOAD_DIR
  ??
'uploads'
```

1. `LEGACY_MEDIA_UPLOAD_DIR` — if set, always wins. Use this to explicitly
   point the migration at a specific directory regardless of any old
   deployment config.
2. `MEDIA_UPLOAD_DIR` — the previous runtime config variable for the local
   upload root. If `LEGACY_MEDIA_UPLOAD_DIR` is unset, the migration
   automatically picks up the real historical path a deployment used. This
   is migration-tool-only: the running application no longer reads
   `MEDIA_UPLOAD_DIR` anywhere.
3. `'uploads'` — the default if neither is set, resolved against the
   current working directory.

**Example:** an old deployment ran with `MEDIA_UPLOAD_DIR=/mnt/media`. If
you run the migration without setting `LEGACY_MEDIA_UPLOAD_DIR`, it
automatically migrates from `/mnt/media`. Set `LEGACY_MEDIA_UPLOAD_DIR`
explicitly only if you need to override that (e.g. running the migration
against a copy of the data at a different path).

## Notes

- The migration only considers **active** `MediaAsset` rows (`deletedAt IS
  NULL`) and **users with a non-null `avatarStorageKey`** — both discovered
  directly from the database, never hardcoded.
- Soft-deleted `MediaAsset` rows are intentionally out of scope.
- `LEGACY_MEDIA_UPLOAD_DIR` / `MEDIA_UPLOAD_DIR` are migration-tool-only
  configuration. Neither is read anywhere by the running application.
