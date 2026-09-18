import { resolve } from 'path';

jest.mock('fs/promises', () => ({
  stat: jest.fn(),
}));

jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  createReadStream: jest.fn(),
}));

jest.mock('dotenv/config', () => ({}));

const mockMediaRepo = { find: jest.fn() };
const mockUserQueryBuilder = {
  select: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  getMany: jest.fn(),
};
const mockUserRepo = {
  createQueryBuilder: jest.fn(() => mockUserQueryBuilder),
};
const mockDataSource = {
  initialize: jest.fn().mockResolvedValue(undefined),
  destroy: jest.fn().mockResolvedValue(undefined),
  getRepository: jest.fn((entity: { name: string }) =>
    entity.name === 'User' ? mockUserRepo : mockMediaRepo,
  ),
};
jest.mock('../data-source', () => ({
  __esModule: true,
  default: mockDataSource,
}));

class FakeMediaAsset {
  static readonly entityName = 'MediaAsset';
}
Object.defineProperty(FakeMediaAsset, 'name', { value: 'MediaAsset' });

class FakeUser {
  static readonly entityName = 'User';
}
Object.defineProperty(FakeUser, 'name', { value: 'User' });

jest.mock('../modules/media/entities/media-asset.entity', () => ({
  MediaAsset: FakeMediaAsset,
}));
jest.mock('../modules/users/entities/user.entity', () => ({
  User: FakeUser,
}));

const mockGetMinioConfig = jest.fn();
jest.mock('../config/minio.config', () => ({
  getMinioConfig: () => mockGetMinioConfig(),
}));

const mockClientConstructor = jest.fn();
jest.mock('minio', () => ({
  Client: mockClientConstructor,
}));

import { stat } from 'fs/promises';
import { createReadStream, readFileSync } from 'fs';
import type { Client } from 'minio';
import {
  isEnoent,
  isMinioNotFound,
  localFileSize,
  minioObjectSize,
  processReference,
  resolveLegacyRoot,
  parseCliFlags,
  getWriteFreezeError,
  referencesEqual,
  hasUnresolvedIssues,
  hasRemainingMigrationWork,
  main,
  type StorageReference,
  type ReferenceResult,
  type ReferenceStatus,
} from './migrate-storage-to-minio';

const legacyRoot = resolve('legacy-uploads-test-root');

function enoent(): NodeJS.ErrnoException {
  return Object.assign(new Error('no such file or directory'), {
    code: 'ENOENT',
  });
}

function eacces(): NodeJS.ErrnoException {
  return Object.assign(new Error('permission denied'), { code: 'EACCES' });
}

function minioNotFound(code: 'NotFound' | 'NoSuchKey' = 'NotFound'): Error {
  return Object.assign(new Error('Not Found'), { code });
}

function makeAsyncIterableStream(chunks: Buffer[]) {
  return {
    [Symbol.asyncIterator]: async function* () {
      for (const chunk of chunks) {
        yield chunk;
      }
    },
  };
}

type FakeMinioClient = {
  statObject: jest.Mock;
  getObject: jest.Mock;
  putObject: jest.Mock;
  bucketExists: jest.Mock;
};

function makeClient(): FakeMinioClient {
  return {
    statObject: jest.fn(),
    getObject: jest.fn(),
    putObject: jest.fn().mockResolvedValue({ etag: 'etag' }),
    bucketExists: jest.fn().mockResolvedValue(true),
  };
}

const reference: StorageReference = {
  kind: 'media',
  id: 'media-1',
  storageKey: 'water/2026/03/media-1.png',
};

describe('migrate-storage-to-minio', () => {
  let client: FakeMinioClient;

  beforeEach(() => {
    jest.clearAllMocks();
    client = makeClient();
  });

  describe('isEnoent / isMinioNotFound', () => {
    it('recognizes ENOENT', () => {
      expect(isEnoent(enoent())).toBe(true);
      expect(isEnoent(new Error('other'))).toBe(false);
    });

    it('recognizes MinIO NotFound/NoSuchKey', () => {
      expect(isMinioNotFound(minioNotFound('NotFound'))).toBe(true);
      expect(isMinioNotFound(minioNotFound('NoSuchKey'))).toBe(true);
      expect(isMinioNotFound(new Error('other'))).toBe(false);
    });
  });

  describe('localFileSize', () => {
    it('returns the size for an existing file', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 42 });

      await expect(localFileSize('/some/path')).resolves.toBe(42);
    });

    it('returns null on ENOENT', async () => {
      (stat as jest.Mock).mockRejectedValue(enoent());

      await expect(localFileSize('/some/path')).resolves.toBeNull();
    });

    it('propagates a permission error instead of treating it as missing', async () => {
      (stat as jest.Mock).mockRejectedValue(eacces());

      await expect(localFileSize('/some/path')).rejects.toThrow(
        'permission denied',
      );
    });
  });

  describe('minioObjectSize', () => {
    it('returns the size for an existing object', async () => {
      client.statObject.mockResolvedValue({ size: 99 });

      await expect(
        minioObjectSize(client as unknown as Client, 'bucket', 'key'),
      ).resolves.toBe(99);
    });

    it('returns null on NotFound', async () => {
      client.statObject.mockRejectedValue(minioNotFound());

      await expect(
        minioObjectSize(client as unknown as Client, 'bucket', 'key'),
      ).resolves.toBeNull();
    });

    it('propagates an infrastructure error rather than reporting missing', async () => {
      client.statObject.mockRejectedValue(
        Object.assign(new Error('access denied'), { code: 'AccessDenied' }),
      );

      await expect(
        minioObjectSize(client as unknown as Client, 'bucket', 'key'),
      ).rejects.toThrow('access denied');
    });
  });

  describe('processReference', () => {
    it('reports CANDIDATE when local exists and MinIO is missing (dry run)', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 10 });
      client.statObject.mockRejectedValue(minioNotFound());

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('CANDIDATE');
      expect(client.putObject).not.toHaveBeenCalled();
    });

    it('reports ALREADY_MIGRATED when MinIO exists and local is missing', async () => {
      (stat as jest.Mock).mockRejectedValue(enoent());
      client.statObject.mockResolvedValue({ size: 10 });

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('ALREADY_MIGRATED');
    });

    it('reports BROKEN when neither local nor MinIO has the object', async () => {
      (stat as jest.Mock).mockRejectedValue(enoent());
      client.statObject.mockRejectedValue(minioNotFound());

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('BROKEN');
    });

    it('reports MISMATCH on size difference without computing a checksum', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 10 });
      client.statObject.mockResolvedValue({ size: 20 });

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('MISMATCH');
      expect(client.getObject).not.toHaveBeenCalled();
    });

    it('reports MATCH when both exist with the same size and checksum', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
      client.statObject.mockResolvedValue({ size: 5 });
      (createReadStream as jest.Mock).mockReturnValue(
        makeAsyncIterableStream([Buffer.from('hello')]),
      );
      client.getObject.mockResolvedValue(
        makeAsyncIterableStream([Buffer.from('hello')]),
      );

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('MATCH');
    });

    it('reports MISMATCH when sizes match but checksums differ', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
      client.statObject.mockResolvedValue({ size: 5 });
      (createReadStream as jest.Mock).mockReturnValue(
        makeAsyncIterableStream([Buffer.from('hello')]),
      );
      client.getObject.mockResolvedValue(
        makeAsyncIterableStream([Buffer.from('world')]),
      );

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(result.status).toBe('MISMATCH');
    });

    it('dry run never calls putObject even for a clear candidate', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 10 });
      client.statObject.mockRejectedValue(minioNotFound());

      await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        false,
        reference,
      );

      expect(client.putObject).not.toHaveBeenCalled();
    });

    it('execute mode uploads using the exact same storageKey', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 10 });
      client.statObject
        .mockRejectedValueOnce(minioNotFound()) // initial existence check
        .mockResolvedValueOnce({ size: 10 }); // post-copy verification
      (createReadStream as jest.Mock).mockReturnValue(
        makeAsyncIterableStream([Buffer.from('0123456789')]),
      );
      client.getObject.mockResolvedValue(
        makeAsyncIterableStream([Buffer.from('0123456789')]),
      );

      const result = await processReference(
        client as unknown as Client,
        'bucket',
        legacyRoot,
        true,
        reference,
      );

      expect(client.putObject).toHaveBeenCalledWith(
        'bucket',
        reference.storageKey,
        expect.anything(),
        10,
      );
      expect(result.status).toBe('MIGRATED');
    });

    it('propagates a MinIO infrastructure error during the existence check clearly', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 10 });
      client.statObject.mockRejectedValue(
        Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED',
        }),
      );

      await expect(
        processReference(
          client as unknown as Client,
          'bucket',
          legacyRoot,
          false,
          reference,
        ),
      ).rejects.toThrow('connect ECONNREFUSED');
    });

    it('propagates a local permission error instead of treating it as missing', async () => {
      (stat as jest.Mock).mockRejectedValue(eacces());
      client.statObject.mockRejectedValue(minioNotFound());

      await expect(
        processReference(
          client as unknown as Client,
          'bucket',
          legacyRoot,
          false,
          reference,
        ),
      ).rejects.toThrow('permission denied');
    });
  });

  describe('no DB writes', () => {
    it('the migration script never calls a repository write method', () => {
      // Structural regression guard: this script must stay read-only with
      // respect to the database — it must never call save/update/remove
      // on a TypeORM repository, only reads via find()/createQueryBuilder().
      const source = readFileSync(
        resolve(__dirname, 'migrate-storage-to-minio.ts'),
        'utf8',
      );

      expect(source).not.toMatch(/Repository\.save\(/);
      expect(source).not.toMatch(/\.update\(\s*MediaAsset/);
      expect(source).not.toMatch(/\.softDelete\(/);
      expect(source).not.toMatch(/\.remove\(/);
    });
  });
});

describe('resolveLegacyRoot (Finding 2: legacy root precedence)', () => {
  it('uses LEGACY_MEDIA_UPLOAD_DIR when set', () => {
    const env = {
      LEGACY_MEDIA_UPLOAD_DIR: '/legacy/path',
    } as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(resolve('/legacy/path'));
  });

  it('falls back to MEDIA_UPLOAD_DIR when LEGACY_MEDIA_UPLOAD_DIR is unset', () => {
    const env = { MEDIA_UPLOAD_DIR: '/mnt/media' } as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(resolve('/mnt/media'));
  });

  it('defaults to <cwd>/uploads when both are unset', () => {
    const env = {} as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(resolve('uploads'));
  });

  it('LEGACY_MEDIA_UPLOAD_DIR wins when both are set', () => {
    const env = {
      LEGACY_MEDIA_UPLOAD_DIR: '/legacy/path',
      MEDIA_UPLOAD_DIR: '/mnt/media',
    } as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(resolve('/legacy/path'));
  });

  it('resolves a relative path against the current working directory', () => {
    const env = {
      LEGACY_MEDIA_UPLOAD_DIR: 'relative-uploads',
    } as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(
      resolve(process.cwd(), 'relative-uploads'),
    );
  });

  it('leaves an already-absolute path correct', () => {
    const absolute = resolve('mnt', 'media');
    const env = { LEGACY_MEDIA_UPLOAD_DIR: absolute } as NodeJS.ProcessEnv;

    expect(resolveLegacyRoot(env)).toBe(absolute);
  });
});

describe('parseCliFlags / getWriteFreezeError (Finding 1: write-freeze confirmation)', () => {
  it('dry run (no --execute) requires no confirmation', () => {
    const flags = parseCliFlags([]);

    expect(flags.execute).toBe(false);
    expect(getWriteFreezeError(flags)).toBeNull();
  });

  it('--execute without --confirm-write-freeze produces a clear error', () => {
    const flags = parseCliFlags(['--execute']);

    expect(getWriteFreezeError(flags)).toMatch(/confirm-write-freeze/i);
  });

  it('--execute with --confirm-write-freeze is accepted', () => {
    const flags = parseCliFlags(['--execute', '--confirm-write-freeze']);

    expect(getWriteFreezeError(flags)).toBeNull();
  });

  it('flag order does not matter', () => {
    const flags = parseCliFlags(['--confirm-write-freeze', '--execute']);

    expect(getWriteFreezeError(flags)).toBeNull();
  });
});

describe('referencesEqual (Finding 1: rescan comparison)', () => {
  const media: StorageReference = {
    kind: 'media',
    id: 'm1',
    storageKey: 'water/2026/01/m1.png',
  };
  const avatar: StorageReference = {
    kind: 'avatar',
    id: 'u1',
    storageKey: 'avatars/u1/x.png',
  };

  it('is true for identical sets regardless of order', () => {
    expect(referencesEqual([media, avatar], [avatar, media])).toBe(true);
  });

  it('is false when a new MediaAsset reference was added', () => {
    const added: StorageReference = {
      kind: 'media',
      id: 'm2',
      storageKey: 'water/2026/01/m2.png',
    };

    expect(referencesEqual([media, avatar], [media, avatar, added])).toBe(
      false,
    );
  });

  it('is false when a media replacement changed the storageKey', () => {
    const replaced: StorageReference = {
      ...media,
      storageKey: 'water/2026/01/m1-newuuid.png',
    };

    expect(referencesEqual([media, avatar], [replaced, avatar])).toBe(false);
  });

  it('is false when an avatar storageKey was newly added or replaced', () => {
    const replacedAvatar: StorageReference = {
      ...avatar,
      storageKey: 'avatars/u1/newuuid.png',
    };

    expect(referencesEqual([media, avatar], [media, replacedAvatar])).toBe(
      false,
    );
  });

  it('is false when a reference was removed', () => {
    expect(referencesEqual([media, avatar], [media])).toBe(false);
  });
});

describe('hasRemainingMigrationWork (Finding 1: final verification criteria)', () => {
  function makeResult(status: ReferenceStatus): ReferenceResult {
    return {
      kind: 'media',
      id: 'm1',
      storageKey: 'water/2026/01/m1.png',
      status,
    };
  }

  it('flags a remaining CANDIDATE', () => {
    expect(hasRemainingMigrationWork([makeResult('CANDIDATE')])).toBe(true);
  });

  it('flags a remaining BROKEN reference', () => {
    expect(hasRemainingMigrationWork([makeResult('BROKEN')])).toBe(true);
  });

  it('flags a remaining MISMATCH', () => {
    expect(hasRemainingMigrationWork([makeResult('MISMATCH')])).toBe(true);
  });

  it('accepts MATCH and ALREADY_MIGRATED as terminal success states', () => {
    expect(
      hasRemainingMigrationWork([
        makeResult('MATCH'),
        makeResult('ALREADY_MIGRATED'),
      ]),
    ).toBe(false);
  });
});

describe('main() orchestration (Finding 1: write-freeze + rescan + final verification)', () => {
  type FakeMainClient = {
    bucketExists: jest.Mock;
    statObject: jest.Mock;
    getObject: jest.Mock;
    putObject: jest.Mock;
  };

  let fakeClient: FakeMainClient;
  let consoleErrorSpy: jest.SpyInstance;
  let consoleLogSpy: jest.SpyInstance;
  let originalArgv: string[];

  beforeEach(() => {
    fakeClient = {
      bucketExists: jest.fn().mockResolvedValue(true),
      statObject: jest.fn(),
      getObject: jest.fn(),
      putObject: jest.fn().mockResolvedValue({ etag: 'etag' }),
    };
    mockClientConstructor.mockReset();
    mockClientConstructor.mockImplementation(() => fakeClient);
    mockGetMinioConfig.mockReset().mockReturnValue({
      endpoint: 'minio.internal',
      port: 9000,
      useSSL: false,
      accessKey: 'access-key',
      secretKey: 'secret-key',
      bucket: 'test-bucket',
    });
    mockMediaRepo.find.mockReset();
    mockUserQueryBuilder.getMany.mockReset();
    mockDataSource.initialize.mockClear();
    mockDataSource.destroy.mockClear();
    (stat as jest.Mock).mockReset();
    (createReadStream as jest.Mock).mockReset();

    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();
    originalArgv = process.argv;
    process.exitCode = undefined;
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
    process.argv = originalArgv;
    process.exitCode = undefined;
  });

  function setArgv(...flags: string[]): void {
    process.argv = ['node', 'migrate-storage-to-minio.ts', ...flags];
  }

  const mediaRow = {
    id: 'media-1',
    storageKey: 'water/2026/01/media-1.png',
    deletedAt: null,
  };

  it('dry run does not require write-freeze confirmation', async () => {
    setArgv();
    mockMediaRepo.find.mockResolvedValue([]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);

    await main();

    expect(process.exitCode).toBeUndefined();
    expect(mockDataSource.initialize).toHaveBeenCalledTimes(1);
  });

  it('--execute without --confirm-write-freeze fails clearly and performs no uploads or DB work', async () => {
    setArgv('--execute');

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('confirm-write-freeze'),
    );
    expect(mockDataSource.initialize).not.toHaveBeenCalled();
    expect(fakeClient.bucketExists).not.toHaveBeenCalled();
    expect(fakeClient.putObject).not.toHaveBeenCalled();
  });

  it('execute with confirmation performs migration and a second DB reference scan', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    mockMediaRepo.find.mockResolvedValue([mediaRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject
      .mockRejectedValueOnce(minioNotFound()) // initial candidate check
      .mockResolvedValue({ size: 5 }); // verifyCopy + final verification
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(mockMediaRepo.find).toHaveBeenCalledTimes(2);
    expect(fakeClient.putObject).toHaveBeenCalledTimes(1);
    expect(fakeClient.putObject).toHaveBeenCalledWith(
      'test-bucket',
      mediaRow.storageKey,
      expect.anything(),
      5,
    );
  });

  it('unchanged initial/final snapshots with no remaining work declares success', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    mockMediaRepo.find.mockResolvedValue([mediaRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject
      .mockRejectedValueOnce(minioNotFound())
      .mockResolvedValue({ size: 5 });
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(process.exitCode).toBeUndefined();
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('Migration successful'),
    );
    expect(mockDataSource.destroy).toHaveBeenCalledTimes(1);
  });

  it('a newly added MediaAsset between scans causes failure without deleting anything', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    const addedRow = {
      id: 'media-2',
      storageKey: 'water/2026/01/media-2.png',
      deletedAt: null,
    };
    mockMediaRepo.find
      .mockResolvedValueOnce([mediaRow])
      .mockResolvedValueOnce([mediaRow, addedRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject
      .mockRejectedValueOnce(minioNotFound())
      .mockResolvedValue({ size: 5 });
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Concurrent storage'),
    );
    // The newly-added reference was never processed/uploaded, and the DB
    // was never written to — the migration only ever reads.
    expect(fakeClient.putObject).toHaveBeenCalledTimes(1);
  });

  it('a media replacement (changed storageKey) between scans causes failure', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    const replacedRow = {
      ...mediaRow,
      storageKey: 'water/2026/01/media-1-new.png',
    };
    mockMediaRepo.find
      .mockResolvedValueOnce([mediaRow])
      .mockResolvedValueOnce([replacedRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject
      .mockRejectedValueOnce(minioNotFound())
      .mockResolvedValue({ size: 5 });
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Concurrent storage'),
    );
  });

  it('a newly added/replaced avatar storageKey between scans causes failure', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    mockMediaRepo.find.mockResolvedValue([]);
    mockUserQueryBuilder.getMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'user-1', avatarStorageKey: 'avatars/user-1/new.png' },
      ]);

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Concurrent storage'),
    );
  });

  it('a reference removed between scans causes failure', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    const secondRow = {
      id: 'media-2',
      storageKey: 'water/2026/01/media-2.png',
      deletedAt: null,
    };
    mockMediaRepo.find
      .mockResolvedValueOnce([mediaRow, secondRow])
      .mockResolvedValueOnce([mediaRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject.mockResolvedValue({ size: 5 });
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Concurrent storage'),
    );
  });

  it('final verification rejects a remaining CANDIDATE and does not declare success', async () => {
    setArgv('--execute', '--confirm-write-freeze');
    mockMediaRepo.find.mockResolvedValue([mediaRow]);
    mockUserQueryBuilder.getMany.mockResolvedValue([]);
    (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 5 });
    fakeClient.statObject
      .mockRejectedValueOnce(minioNotFound()) // initial candidate check
      .mockResolvedValueOnce({ size: 5 }) // verifyCopy right after putObject
      .mockRejectedValueOnce(minioNotFound()); // final verification: gone again
    (createReadStream as jest.Mock).mockReturnValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );
    fakeClient.getObject.mockResolvedValue(
      makeAsyncIterableStream([Buffer.from('hello')]),
    );

    await main();

    expect(process.exitCode).toBe(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Final verification found'),
    );
  });
});
