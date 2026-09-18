jest.mock('sharp', () => {
  const sharpMock = jest.fn(() => ({
    resize: jest.fn().mockReturnThis(),
    webp: jest.fn().mockReturnThis(),
    toBuffer: jest.fn().mockResolvedValue(Buffer.from('thumbnail-bytes')),
  }));
  return { __esModule: true, default: sharpMock };
});

import { NotFoundException } from '@nestjs/common';
import { IsNull, Repository } from 'typeorm';

import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaType } from '../../common/enums/media-type.enum';
import { MediaAsset } from '../media/entities/media-asset.entity';
import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import {
  MediaStorageService,
  OpenedMediaFile,
} from '../media/media-storage.service';
import { PublicMediaService } from './public-media.service';

type MediaRepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
};

function makeMediaAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'media-1',
    project: MediaProject.WATER,
    publicUrl: 'https://cdn.example.com/logo.png',
    mediaType: MediaType.IMAGE,
    mimeType: 'image/png',
    width: 512,
    height: 512,
    altText: 'Logo',
    caption: 'Brand logo',
    storageKey: 'water/logo.png',
    deletedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: null,
    ...overrides,
  } as MediaAsset;
}

describe('PublicMediaService', () => {
  let service: PublicMediaService;
  let mediaRepo: MediaRepoMock;
  let storage: { open: jest.Mock };

  const openedFile = {
    stream: {} as OpenedMediaFile['stream'],
    size: 1024,
  };

  beforeEach(() => {
    mediaRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    storage = { open: jest.fn() };

    service = new PublicMediaService(
      mediaRepo as unknown as Repository<MediaAsset>,
      storage as unknown as MediaStorageService,
    );
  });

  describe('getAllMedia', () => {
    it('returns non-deleted media for the project ordered by createdAt desc', async () => {
      const assets = [makeMediaAsset(), makeMediaAsset({ id: 'media-2' })];
      mediaRepo.find.mockResolvedValue(assets);

      const result = await service.getAllMedia(MediaProject.WATER);

      expect(mediaRepo.find).toHaveBeenCalledWith({
        where: { project: MediaProject.WATER, deletedAt: IsNull() },
        order: { createdAt: 'DESC' },
      });
      expect(result).toEqual([
        {
          id: 'media-1',
          url: 'https://cdn.example.com/logo.png',
          mediaType: MediaType.IMAGE,
          mimeType: 'image/png',
          width: 512,
          height: 512,
          altText: 'Logo',
          caption: 'Brand logo',
        },
        { ...result[0], id: 'media-2' },
      ]);
    });

    it('returns an empty list when no media exists', async () => {
      mediaRepo.find.mockResolvedValue([]);

      const result = await service.getAllMedia(MediaProject.WASH);

      expect(result).toEqual([]);
    });
  });

  describe('getMediaById', () => {
    it('returns the public dto when the media is active', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());

      const result = await service.getMediaById('media-1');

      expect(mediaRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'media-1', deletedAt: IsNull() },
      });
      expect(result.id).toBe('media-1');
      expect(result.url).toBe('https://cdn.example.com/logo.png');
    });

    it('throws NotFoundException when the media does not exist', async () => {
      mediaRepo.findOne.mockResolvedValue(null);

      await expect(service.getMediaById('missing')).rejects.toThrow(
        new NotFoundException('Media not found'),
      );
    });
  });

  describe('getFile', () => {
    it('opens the stored file and returns media with the file handle', async () => {
      const asset = makeMediaAsset();
      mediaRepo.findOne.mockResolvedValue(asset);
      storage.open.mockResolvedValue(openedFile);

      const result = await service.getFile('media-1');

      expect(storage.open).toHaveBeenCalledWith('water/logo.png');
      expect(result.media).toBe(asset);
      expect(result.file).toBe(openedFile);
    });

    it('throws NotFoundException when the object is missing from MinIO', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockRejectedValue(
        new MinioObjectNotFoundError('water/logo.png'),
      );

      await expect(service.getFile('media-1')).rejects.toThrow(
        new NotFoundException('Media file not found'),
      );
    });

    it('rethrows non-ENOENT storage errors', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockRejectedValue(new Error('disk failure'));

      await expect(service.getFile('media-1')).rejects.toThrow('disk failure');
    });

    it('throws NotFoundException when the media itself is missing or soft-deleted', async () => {
      mediaRepo.findOne.mockResolvedValue(null);

      await expect(service.getFile('missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(storage.open).not.toHaveBeenCalled();
    });
  });

  describe('getThumbnail', () => {
    function makeOpenedFile(chunks: Buffer[]) {
      return {
        size: chunks.reduce((total, chunk) => total + chunk.length, 0),
        stream: {
          [Symbol.asyncIterator]: async function* () {
            for (const chunk of chunks) {
              yield chunk;
            }
          },
        } as unknown as OpenedMediaFile['stream'],
      };
    }

    it('generates a thumbnail normally when the object exists', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockResolvedValue(
        makeOpenedFile([Buffer.from('image-bytes')]),
      );

      const result = await service.getThumbnail('media-1');

      expect(storage.open).toHaveBeenCalledWith('water/logo.png');
      expect(result.mimeType).toBe('image/webp');
      expect(result.buffer).toEqual(Buffer.from('thumbnail-bytes'));
      expect(result.etag).toEqual(expect.any(String));
    });

    it('throws NotFoundException when the physical object is missing from MinIO', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockRejectedValue(
        new MinioObjectNotFoundError('water/logo.png'),
      );

      await expect(service.getThumbnail('media-1')).rejects.toThrow(
        new NotFoundException('Media file not found'),
      );
    });

    it('propagates a MinIO infrastructure error without converting it to 404', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockRejectedValue(
        Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED',
        }),
      );

      await expect(service.getThumbnail('media-1')).rejects.toThrow(
        'connect ECONNREFUSED',
      );
    });

    it('does not convert an access-denied error into a 404', async () => {
      mediaRepo.findOne.mockResolvedValue(makeMediaAsset());
      storage.open.mockRejectedValue(
        Object.assign(new Error('access denied'), { code: 'AccessDenied' }),
      );

      await expect(service.getThumbnail('media-1')).rejects.toThrow(
        'access denied',
      );
    });
  });
});
