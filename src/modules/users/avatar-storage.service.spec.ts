import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import type { MinioService } from '../minio/minio.service';
import { AvatarStorageService } from './avatar-storage.service';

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

describe('AvatarStorageService', () => {
  let minioService: FakeMinioService;
  let service: AvatarStorageService;

  beforeEach(() => {
    minioService = makeMinioService();
    service = new AvatarStorageService(minioService as unknown as MinioService);
  });

  describe('store', () => {
    it('generates a key matching avatars/<userId>/<uuid>.<ext>', async () => {
      const result = await service.store(
        Buffer.from('image-bytes'),
        'user-1',
        'photo.PNG',
      );

      expect(result.storageKey).toMatch(
        /^avatars\/user-1\/[0-9a-f-]{36}\.png$/,
      );
    });

    it('delegates the upload to MinioService with the buffer', async () => {
      const buffer = Buffer.from('image-bytes');

      const result = await service.store(buffer, 'user-1', 'photo.png');

      expect(minioService.upload).toHaveBeenCalledWith(
        result.storageKey,
        buffer,
        undefined,
      );
    });

    it('passes the MIME type through to MinioService', async () => {
      await service.store(
        Buffer.from('x'),
        'user-1',
        'photo.png',
        'image/webp',
      );

      expect(minioService.upload).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Buffer),
        'image/webp',
      );
    });

    it('gives each upload a unique key so replacing an avatar does not collide', async () => {
      const first = await service.store(Buffer.from('a'), 'user-1', 'a.png');
      const second = await service.store(Buffer.from('b'), 'user-1', 'a.png');

      expect(first.storageKey).not.toBe(second.storageKey);
    });

    it('propagates an upload failure', async () => {
      minioService.upload.mockRejectedValue(new Error('upload failed'));

      await expect(
        service.store(Buffer.from('x'), 'user-1', 'photo.png'),
      ).rejects.toThrow('upload failed');
    });
  });

  describe('open', () => {
    it('delegates to MinioService.open()', async () => {
      const opened = { stream: {} as never, size: 99 };
      minioService.open.mockResolvedValue(opened);

      const result = await service.open('avatars/user-1/pic.png');

      expect(minioService.open).toHaveBeenCalledWith('avatars/user-1/pic.png');
      expect(result).toBe(opened);
    });

    it('propagates a MinioObjectNotFoundError from the storage layer unchanged', async () => {
      minioService.open.mockRejectedValue(
        new MinioObjectNotFoundError('avatars/user-1/missing.png'),
      );

      await expect(
        service.open('avatars/user-1/missing.png'),
      ).rejects.toBeInstanceOf(MinioObjectNotFoundError);
    });

    it('propagates an infrastructure failure without hiding it', async () => {
      minioService.open.mockRejectedValue(new Error('connection reset'));

      await expect(service.open('avatars/user-1/pic.png')).rejects.toThrow(
        'connection reset',
      );
    });
  });

  describe('delete', () => {
    it('delegates to MinioService.delete()', async () => {
      await service.delete('avatars/user-1/pic.png');

      expect(minioService.delete).toHaveBeenCalledWith(
        'avatars/user-1/pic.png',
      );
    });
  });

  describe('deleteBestEffort', () => {
    it('does nothing when the storage key is null', async () => {
      await service.deleteBestEffort(null);

      expect(minioService.delete).not.toHaveBeenCalled();
    });

    it('swallows errors instead of throwing', async () => {
      minioService.delete.mockRejectedValueOnce(new Error('disk locked'));

      await expect(
        service.deleteBestEffort('avatars/user-1/pic.png'),
      ).resolves.toBeUndefined();
      expect(minioService.delete).toHaveBeenCalled();
    });

    it('never logs credentials when reporting a cleanup failure', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      minioService.delete.mockRejectedValueOnce(
        new Error('auth failed for accessKey=super-secret-access-key'),
      );

      await service.deleteBestEffort('avatars/user-1/pic.png');

      const logged = consoleErrorSpy.mock.calls.flat().map(String).join(' ');
      expect(logged).not.toContain('MINIO_ACCESS_KEY');
      expect(logged).not.toContain('MINIO_SECRET_KEY');

      consoleErrorSpy.mockRestore();
    });
  });
});
