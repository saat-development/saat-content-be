import { Logger } from '@nestjs/common';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import type { MinioService } from '../minio/minio.service';
import { MediaStorageService, StagedMediaFile } from './media-storage.service';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';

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

type FakeMinioService = {
  upload: jest.Mock;
  open: jest.Mock;
  delete: jest.Mock;
  exists: jest.Mock;
  copy: jest.Mock;
};

function makeMinioService(): FakeMinioService {
  return {
    upload: jest.fn().mockResolvedValue(undefined),
    open: jest.fn(),
    delete: jest.fn().mockResolvedValue(undefined),
    exists: jest.fn().mockResolvedValue(false),
    copy: jest.fn().mockResolvedValue(undefined),
  };
}

describe('MediaStorageService', () => {
  let minioService: FakeMinioService;
  let service: MediaStorageService;

  beforeEach(() => {
    minioService = makeMinioService();
    service = new MediaStorageService(minioService as unknown as MinioService);
    jest.useFakeTimers({ now: new Date('2026-03-15T10:00:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('store', () => {
    it('writes the file under a project/year/month path keyed by media id', async () => {
      const result = await service.store(
        makeFile(),
        MediaProject.WATER,
        'media-1',
      );

      expect(result.storageKey).toBe('water/2026/03/media-1.png');
      expect(minioService.upload).toHaveBeenCalledWith(
        'water/2026/03/media-1.png',
        expect.any(Buffer),
        'image/png',
      );
    });

    it('lowercases the project segment and keeps the original extension casing lowered', async () => {
      const result = await service.store(
        makeFile({ originalname: 'Clip.MP4' }),
        MediaProject.WASH,
        'media-2',
      );

      expect(result.storageKey).toBe('wash/2026/03/media-2.mp4');
    });

    it('propagates an upload failure (e.g. overwrite protection) from MinioService', async () => {
      minioService.upload.mockRejectedValue(
        new Error('Object already exists at key "water/2026/03/media-1.png".'),
      );

      await expect(
        service.store(makeFile(), MediaProject.WATER, 'media-1'),
      ).rejects.toThrow(/already exists/);
    });
  });

  describe('stageFile', () => {
    it('writes to a staging key distinct from the final replacement key', async () => {
      const result = await service.stageFile(
        makeFile(),
        MediaProject.WATER,
        'media-1',
      );

      expect(result.storageKey).toMatch(
        /^water\/2026\/03\/media-1-[0-9a-f-]{36}\.png$/,
      );
      expect(result.stagingKey).toContain('.staging-');
      expect(minioService.upload).toHaveBeenCalledWith(
        result.stagingKey,
        expect.any(Buffer),
        'image/png',
      );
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

    it('propagates a staging upload failure', async () => {
      minioService.upload.mockRejectedValue(new Error('upload failed'));

      await expect(
        service.stageFile(makeFile(), MediaProject.WATER, 'media-1'),
      ).rejects.toThrow('upload failed');
    });
  });

  describe('promoteStagedFile', () => {
    it('copies staging to final key, marks promoted, then removes staging', async () => {
      const callOrder: string[] = [];
      minioService.copy.mockImplementation(() => {
        callOrder.push('copy');
        return Promise.resolve(undefined);
      });
      minioService.delete.mockImplementation(() => {
        callOrder.push('delete');
        return Promise.resolve(undefined);
      });

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await service.promoteStagedFile(staged);

      expect(minioService.copy).toHaveBeenCalledWith(
        staged.stagingKey,
        staged.storageKey,
      );
      expect(staged.promoted).toBe(true);
      expect(minioService.delete).toHaveBeenCalledWith(staged.stagingKey);
      expect(callOrder).toEqual(['copy', 'delete']);
    });

    it('does not set promoted and does not remove staging when copy fails', async () => {
      minioService.copy.mockRejectedValue(new Error('copy failed'));

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await expect(service.promoteStagedFile(staged)).rejects.toThrow(
        'copy failed',
      );
      expect(staged.promoted).toBeUndefined();
      expect(minioService.delete).not.toHaveBeenCalled();
    });

    it('resolves successfully and keeps promoted=true when staging cleanup fails after a successful copy', async () => {
      minioService.delete.mockRejectedValue(new Error('connection reset'));

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await expect(service.promoteStagedFile(staged)).resolves.toBeUndefined();
      expect(staged.promoted).toBe(true);
    });

    it('does not roll back (delete) the final object when staging cleanup fails', async () => {
      minioService.delete.mockRejectedValue(new Error('connection reset'));

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await service.promoteStagedFile(staged);

      expect(minioService.delete).toHaveBeenCalledTimes(1);
      expect(minioService.delete).toHaveBeenCalledWith(staged.stagingKey);
      expect(minioService.delete).not.toHaveBeenCalledWith(staged.storageKey);
    });

    it('logs a safe warning when staging cleanup fails after a successful copy', async () => {
      const errorLogSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation();
      minioService.delete.mockRejectedValue(new Error('connection reset'));

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await service.promoteStagedFile(staged);

      expect(errorLogSpy).toHaveBeenCalled();
      errorLogSpy.mockRestore();
    });

    it('never logs credentials in the staging-cleanup-failure log', async () => {
      const errorLogSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation();
      minioService.delete.mockRejectedValue(
        new Error('auth rejected for accessKey=super-secret-access-key'),
      );

      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await service.promoteStagedFile(staged);

      const logged = errorLogSpy.mock.calls.flat().map(String).join(' ');
      expect(logged).not.toContain('MINIO_ACCESS_KEY');
      expect(logged).not.toContain('MINIO_SECRET_KEY');
      errorLogSpy.mockRestore();
    });
  });

  describe('cleanupStagedFile', () => {
    it('deletes the staging key', async () => {
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await service.cleanupStagedFile(staged);

      expect(minioService.delete).toHaveBeenCalledWith(staged.stagingKey);
    });

    it('swallows errors', async () => {
      minioService.delete.mockRejectedValueOnce(new Error('disk locked'));
      const staged: StagedMediaFile = {
        storageKey: 'water/2026/03/media-1-abc.png',
        stagingKey: 'water/2026/03/media-1-abc.png.staging-abc',
      };

      await expect(service.cleanupStagedFile(staged)).resolves.toBeUndefined();
    });
  });

  describe('deleteOldFileAfterCommit', () => {
    it('deletes the old file after successful commit', async () => {
      await service.deleteOldFileAfterCommit('water/2026/02/media-1.png');

      expect(minioService.delete).toHaveBeenCalledWith(
        'water/2026/02/media-1.png',
      );
    });

    it('does nothing when oldStorageKey is null', async () => {
      await service.deleteOldFileAfterCommit(null);

      expect(minioService.delete).not.toHaveBeenCalled();
    });

    it('swallows errors and logs them', async () => {
      minioService.delete.mockRejectedValueOnce(new Error('disk locked'));

      await expect(
        service.deleteOldFileAfterCommit('water/2026/02/media-1.png'),
      ).resolves.toBeUndefined();

      expect(minioService.delete).toHaveBeenCalled();
    });
  });

  describe('open', () => {
    it('delegates to MinioService.open()', async () => {
      const opened = { stream: {} as never, size: 42 };
      minioService.open.mockResolvedValue(opened);

      const result = await service.open('water/2026/03/media-1.png');

      expect(minioService.open).toHaveBeenCalledWith(
        'water/2026/03/media-1.png',
      );
      expect(result).toBe(opened);
    });

    it('propagates a MinioObjectNotFoundError unchanged', async () => {
      minioService.open.mockRejectedValue(
        new MinioObjectNotFoundError('water/2026/03/missing.png'),
      );

      await expect(
        service.open('water/2026/03/missing.png'),
      ).rejects.toBeInstanceOf(MinioObjectNotFoundError);
    });
  });

  describe('delete', () => {
    it('delegates to MinioService.delete()', async () => {
      await service.delete('wash/2026/01/media-2.webp');

      expect(minioService.delete).toHaveBeenCalledWith(
        'wash/2026/01/media-2.webp',
      );
    });
  });
});
