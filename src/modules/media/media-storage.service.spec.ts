import { ReadStream } from 'fs';
import { join, resolve as resolvePath } from 'path';

import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaStorageService, StagedMediaFile } from './media-storage.service';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';

const uploadRoot = resolvePath('media-uploads-test-root');

jest.mock('fs/promises', () => ({
  mkdir: jest.fn(),
  stat: jest.fn(),
  unlink: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
  rename: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  createReadStream: jest.fn(),
}));

jest.mock('../../config/media-storage.config', () => ({
  getMediaUploadDirectory: jest.fn(() => uploadRoot),
}));

import { createReadStream } from 'fs';
import { mkdir, stat, unlink, writeFile, rename } from 'fs/promises';

function makeFile(
  overrides: Partial<UploadedMediaFile> = {},
): UploadedMediaFile {
  return {
    originalname: 'photo.png',
    mimetype: 'image/png',
    size: 4,
    buffer: Buffer.from('data'),
    ...overrides,
  };
}

describe('MediaStorageService', () => {
  let service: MediaStorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MediaStorageService();
  });

  describe('store', () => {
    it('writes the file under a project/year/month path keyed by media id', async () => {
      jest.useFakeTimers({ now: new Date('2026-03-15T10:00:00Z') });

      try {
        const result = await service.store(
          makeFile(),
          MediaProject.WATER,
          'media-1',
        );

        expect(result.storageKey).toBe('water/2026/03/media-1.png');
        expect(writeFile).toHaveBeenCalledWith(
          join(uploadRoot, 'water', '2026', '03', 'media-1.png'),
          expect.any(Buffer),
          { flag: 'wx' },
        );
        expect(mkdir).toHaveBeenCalledWith(
          join(uploadRoot, 'water', '2026', '03'),
          {
            recursive: true,
          },
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('lowercases the project segment and keeps the original extension casing lowered', async () => {
      const result = await service.store(
        makeFile({ originalname: 'Clip.MP4' }),
        MediaProject.WASH,
        'media-2',
      );

      expect(result.storageKey).toBe(
        'wash/' +
          new Date().getUTCFullYear() +
          '/' +
          String(new Date().getUTCMonth() + 1).padStart(2, '0') +
          '/media-2.mp4',
      );
    });
  });

  describe('stageFile', () => {
    it('writes to a temporary staging path and returns unique storage key with UUID', async () => {
      jest.useFakeTimers({ now: new Date('2026-03-15T10:00:00Z') });

      try {
        const result = await service.stageFile(
          makeFile(),
          MediaProject.WATER,
          'media-1',
        );

        expect(result.storageKey).toMatch(
          /^water\/2026\/03\/media-1-[0-9a-f-]{36}\.png$/,
        );
        expect(result.temporaryPath).toContain('.staging-');
        expect(writeFile).toHaveBeenCalledWith(
          expect.stringContaining('.staging-'),
          expect.any(Buffer),
          { flag: 'wx' },
        );
        expect(mkdir).toHaveBeenCalledWith(
          join(uploadRoot, 'water', '2026', '03'),
          {
            recursive: true,
          },
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('uses the file extension from the uploaded file', async () => {
      const result = await service.stageFile(
        makeFile({ originalname: 'photo.webp' }),
        MediaProject.WASH,
        'media-2',
      );

      expect(result.storageKey).toMatch(
        /^wash\/\d{4}\/\d{2}\/media-2-[0-9a-f-]{36}\.webp$/,
      );
    });
  });

  describe('promoteStagedFile', () => {
    it('renames staged file to target and does NOT delete old file', async () => {
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        temporaryPath: join(
          uploadRoot,
          'water',
          '2026',
          '03',
          'media-1-abc.png.staging-abc',
        ),
      };

      await service.promoteStagedFile(staged);

      expect(rename).toHaveBeenCalledWith(
        staged.temporaryPath,
        join(uploadRoot, 'water', '2026', '03', 'media-1-abc.png'),
      );
      expect(unlink).not.toHaveBeenCalled();
    });

    it('does not delete old file even when different', async () => {
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        temporaryPath: join(
          uploadRoot,
          'water',
          '2026',
          '03',
          'media-1-abc.png.staging-abc',
        ),
      };

      await service.promoteStagedFile(staged);

      expect(unlink).not.toHaveBeenCalled();
    });
  });

  describe('cleanupStagedFile', () => {
    it('unlinks the temporary path', async () => {
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        temporaryPath: join(
          uploadRoot,
          'water',
          '2026',
          '03',
          'media-1-abc.png.staging-abc',
        ),
      };

      await service.cleanupStagedFile(staged);

      expect(unlink).toHaveBeenCalledWith(staged.temporaryPath);
    });

    it('swallows errors', async () => {
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        temporaryPath: join(
          uploadRoot,
          'water',
          '2026',
          '03',
          'media-1-abc.png.staging-abc',
        ),
      };
      (unlink as jest.Mock).mockRejectedValueOnce(new Error('disk locked'));

      await expect(service.cleanupStagedFile(staged)).resolves.toBeUndefined();
    });
  });

  describe('deleteOldFileAfterCommit', () => {
    it('deletes the old file after successful commit', async () => {
      await service.deleteOldFileAfterCommit('water/2026/02/media-1.png');

      expect(unlink).toHaveBeenCalledWith(
        join(uploadRoot, 'water', '2026', '02', 'media-1.png'),
      );
    });

    it('does nothing when oldStorageKey is null', async () => {
      await service.deleteOldFileAfterCommit(null);

      expect(unlink).not.toHaveBeenCalled();
    });

    it('swallows errors and logs them', async () => {
      (unlink as jest.Mock).mockRejectedValueOnce(new Error('disk locked'));

      await expect(
        service.deleteOldFileAfterCommit('water/2026/02/media-1.png'),
      ).resolves.toBeUndefined();

      expect(unlink).toHaveBeenCalled();
    });
  });

  describe('open', () => {
    it('returns a read stream and the file size', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 42 });
      const stream = {} as ReadStream;
      (createReadStream as jest.Mock).mockReturnValue(stream);

      const result = await service.open('water/2026/03/media-1.png');

      expect(createReadStream).toHaveBeenCalledWith(
        join(uploadRoot, 'water', '2026', '03', 'media-1.png'),
      );
      expect(result).toEqual({ stream, size: 42 });
    });

    it('throws when the resolved path is not a file', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => false, size: 0 });

      await expect(service.open('water/dir')).rejects.toThrow(
        'Media storage path is not a file',
      );
    });
  });

  describe('delete', () => {
    it('unlinks the resolved absolute path', async () => {
      await service.delete('wash/2026/01/media-2.webp');

      expect(unlink).toHaveBeenCalledWith(
        join(uploadRoot, 'wash', '2026', '01', 'media-2.webp'),
      );
    });
  });

  describe('path traversal protection', () => {
    it.each([[''], ['   '], ['../../secret.txt'], ['.']])(
      'rejects storage key %s',
      async (key) => {
        await expect(service.open(key)).rejects.toThrow();
      },
    );

    it('rejects an absolute storage key', async () => {
      await expect(
        service.open(resolvePath('evil', 'file.png')),
      ).rejects.toThrow();
    });

    it('allows keys nested below the upload root', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 1 });

      await expect(
        service.open('water/2026/03/media-1.png'),
      ).resolves.toBeDefined();
    });
  });
});
