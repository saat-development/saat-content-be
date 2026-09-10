import { join, resolve as resolvePath } from 'path';

import { AvatarStorageService } from './avatar-storage.service';

const uploadRoot = resolvePath('avatar-uploads-test-root');

jest.mock('fs/promises', () => ({
  mkdir: jest.fn(),
  stat: jest.fn(),
  unlink: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  createReadStream: jest.fn(),
}));

jest.mock('../../config/media-storage.config', () => ({
  getMediaUploadDirectory: jest.fn(() => uploadRoot),
}));

import { createReadStream } from 'fs';
import { mkdir, stat, unlink, writeFile } from 'fs/promises';

describe('AvatarStorageService', () => {
  let service: AvatarStorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AvatarStorageService();
  });

  describe('store', () => {
    it('writes the file under avatars/<userId>/<uuid>.<ext>', async () => {
      const result = await service.store(
        Buffer.from('image-bytes'),
        'user-1',
        'photo.PNG',
      );

      expect(result.storageKey).toMatch(
        /^avatars\/user-1\/[0-9a-f-]{36}\.png$/,
      );
      expect(writeFile).toHaveBeenCalledWith(
        join(uploadRoot, ...result.storageKey.split('/')),
        expect.any(Buffer),
        { flag: 'wx' },
      );
      expect(mkdir).toHaveBeenCalledWith(
        join(uploadRoot, 'avatars', 'user-1'),
        {
          recursive: true,
        },
      );
    });

    it('gives each upload a unique key so replacing an avatar does not collide', async () => {
      const first = await service.store(Buffer.from('a'), 'user-1', 'a.png');
      const second = await service.store(Buffer.from('b'), 'user-1', 'a.png');

      expect(first.storageKey).not.toBe(second.storageKey);
    });
  });

  describe('open', () => {
    it('returns a read stream and the file size', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 99 });
      const stream = {};
      (createReadStream as jest.Mock).mockReturnValue(stream);

      const result = await service.open('avatars/user-1/pic.png');

      expect(createReadStream).toHaveBeenCalledWith(
        join(uploadRoot, 'avatars', 'user-1', 'pic.png'),
      );
      expect(result).toEqual({ stream, size: 99 });
    });

    it('throws when the resolved path is not a file', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => false, size: 0 });

      await expect(service.open('avatars/user-1/dir')).rejects.toThrow(
        'Avatar storage path is not a file',
      );
    });
  });

  describe('delete', () => {
    it('unlinks the resolved absolute path', async () => {
      await service.delete('avatars/user-1/pic.png');

      expect(unlink).toHaveBeenCalledWith(
        join(uploadRoot, 'avatars', 'user-1', 'pic.png'),
      );
    });
  });

  describe('deleteBestEffort', () => {
    it('does nothing when the storage key is null', async () => {
      await service.deleteBestEffort(null);

      expect(unlink).not.toHaveBeenCalled();
    });

    it('swallows errors instead of throwing', async () => {
      (unlink as jest.Mock).mockRejectedValueOnce(new Error('disk locked'));

      await expect(
        service.deleteBestEffort('avatars/user-1/pic.png'),
      ).resolves.toBeUndefined();
      expect(unlink).toHaveBeenCalled();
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
        service.open('avatars/user-1/pic.png'),
      ).resolves.toBeDefined();
    });
  });
});
