import { ReadStream } from 'fs';

import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaStorageService } from './media-storage.service';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';

const uploadRoot = 'C:\\media-uploads';

jest.mock('fs/promises', () => ({
  mkdir: jest.fn(),
  stat: jest.fn(),
  unlink: jest.fn(),
  writeFile: jest.fn(),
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
          `${uploadRoot}\\water\\2026\\03\\media-1.png`,
          expect.any(Buffer),
          { flag: 'wx' },
        );
        expect(mkdir).toHaveBeenCalledWith(`${uploadRoot}\\water\\2026\\03`, {
          recursive: true,
        });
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

  describe('open', () => {
    it('returns a read stream and the file size', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 42 });
      const stream = {} as ReadStream;
      (createReadStream as jest.Mock).mockReturnValue(stream);

      const result = await service.open('water/2026/03/media-1.png');

      expect(createReadStream).toHaveBeenCalledWith(
        `${uploadRoot}\\water\\2026\\03\\media-1.png`,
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
        `${uploadRoot}\\wash\\2026\\01\\media-2.webp`,
      );
    });
  });

  describe('path traversal protection', () => {
    it.each([
      [''],
      ['   '],
      ['C:\\evil\\file.png'],
      ['..\\..\\secret.txt'],
      ['.'],
    ])('rejects storage key %s', async (key) => {
      await expect(service.open(key)).rejects.toThrow();
    });

    it('allows keys nested below the upload root', async () => {
      (stat as jest.Mock).mockResolvedValue({ isFile: () => true, size: 1 });

      await expect(
        service.open('water/2026/03/media-1.png'),
      ).resolves.toBeDefined();
    });
  });
});
