import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaAsset } from '../media/entities/media-asset.entity';
import {
  MediaStorageService,
  OpenedMediaFile,
} from '../media/media-storage.service';
import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import { PublicMediaDto } from './dto/public-media.dto';
import sharp from 'sharp';

type PublicMediaFileResult = {
  media: MediaAsset;
  file: OpenedMediaFile;
};

type ThumbnailOptions = {
  width?: number;
  height?: number;
  fit?: keyof sharp.FitEnum;
};

type ThumbnailResult = {
  buffer: Buffer;
  mimeType: string;
  etag: string;
};

const MAX_INPUT_PIXELS = 50_000_000;
const MAX_OUTPUT_PIXELS = 4_000_000;
const DEFAULT_THUMBNAIL_SIZE = 300;

interface CachedThumbnail {
  buffer: Buffer;
  mimeType: string;
  etag: string;
  expiresAt: number;
  sizeBytes: number;
  lastAccessed: number;
}

const MAX_CACHE_ENTRIES = 500;
const MAX_CACHE_BYTES = 50 * 1024 * 1024; // 50 MB

@Injectable()
export class PublicMediaService {
  private readonly thumbnailCache = new Map<string, CachedThumbnail>();
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  constructor(
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,

    private readonly mediaStorageService: MediaStorageService,
  ) {}

  async getAllMedia(project: MediaProject): Promise<PublicMediaDto[]> {
    const mediaAssets = await this.mediaRepository.find({
      where: {
        project,
        deletedAt: IsNull(),
      },

      order: {
        createdAt: 'DESC',
      },
    });

    return mediaAssets.map((media) => this.toPublicMediaDto(media));
  }

  async getMediaById(id: string): Promise<PublicMediaDto> {
    const media = await this.findActiveMediaOrThrow(id);

    return this.toPublicMediaDto(media);
  }

  async getFile(id: string): Promise<PublicMediaFileResult> {
    const media = await this.findActiveMediaOrThrow(id);

    try {
      const file = await this.mediaStorageService.open(media.storageKey);

      return {
        media,
        file,
      };
    } catch (error: unknown) {
      if (error instanceof MinioObjectNotFoundError) {
        throw new NotFoundException('Media file not found');
      }

      throw error;
    }
  }

  private async findActiveMediaOrThrow(id: string): Promise<MediaAsset> {
    const media = await this.mediaRepository.findOne({
      where: {
        id,
        deletedAt: IsNull(),
      },
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    return media;
  }

  private toPublicMediaDto(media: MediaAsset): PublicMediaDto {
    return {
      id: media.id,
      url: media.publicUrl,
      mediaType: media.mediaType,
      mimeType: media.mimeType,
      width: media.width,
      height: media.height,
      altText: media.altText,
      caption: media.caption,
    };
  }

  async getThumbnail(
    id: string,
    options: ThumbnailOptions = {},
  ): Promise<ThumbnailResult> {
    const media = await this.findActiveMediaOrThrow(id);

    if (!media.mimeType.startsWith('image/')) {
      throw new NotFoundException('Thumbnail only available for images');
    }

    const width = options.width ?? DEFAULT_THUMBNAIL_SIZE;
    const height = options.height ?? DEFAULT_THUMBNAIL_SIZE;
    const fit = options.fit ?? 'inside';

    // Validate output dimensions before any I/O or processing
    const estimatedWidth = Math.min(width, height);
    const estimatedHeight = Math.max(width, height);
    if (estimatedWidth * estimatedHeight > MAX_OUTPUT_PIXELS) {
      throw new NotFoundException(
        `Requested output dimensions exceed maximum allowed pixels (${MAX_OUTPUT_PIXELS})`,
      );
    }

    const cacheKey = this.generateCacheKey(media, options);
    const cached = this.thumbnailCache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      cached.lastAccessed = Date.now();
      return {
        buffer: cached.buffer,
        mimeType: cached.mimeType,
        etag: cached.etag,
      };
    }

    let file: OpenedMediaFile;
    try {
      file = await this.mediaStorageService.open(media.storageKey);
    } catch (error: unknown) {
      if (error instanceof MinioObjectNotFoundError) {
        throw new NotFoundException('Media file not found');
      }

      throw error;
    }

    const chunks: Buffer[] = [];

    for await (const chunk of file.stream) {
      chunks.push(Buffer.from(chunk as Buffer));
    }

    const inputBuffer = Buffer.concat(chunks);

    const outputBuffer = await sharp(inputBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .resize(width, height, { fit, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    const etag = this.generateEtag(media);
    const result = {
      buffer: outputBuffer,
      mimeType: 'image/webp',
      etag,
    };

    this.insertIntoCache(cacheKey, result, outputBuffer.length);

    return result;
  }

  private insertIntoCache(
    key: string,
    result: ThumbnailResult,
    bufferSize: number,
  ): void {
    const now = Date.now();

    // Evict expired entries first
    this.evictExpiredCache(now);

    // If still over limits, evict LRU entries
    if (
      this.thumbnailCache.size >= MAX_CACHE_ENTRIES ||
      this.getCurrentCacheSize() + bufferSize > MAX_CACHE_BYTES
    ) {
      this.evictLRU(key);
    }

    this.thumbnailCache.set(key, {
      buffer: result.buffer,
      mimeType: result.mimeType,
      etag: result.etag,
      expiresAt: now + this.CACHE_TTL_MS,
      sizeBytes: bufferSize,
      lastAccessed: now,
    });
  }

  private getCurrentCacheSize(): number {
    let total = 0;
    for (const entry of this.thumbnailCache.values()) {
      total += entry.sizeBytes;
    }
    return total;
  }

  private evictExpiredCache(now = Date.now()): void {
    for (const [key, value] of this.thumbnailCache.entries()) {
      if (value.expiresAt <= now) {
        this.thumbnailCache.delete(key);
      }
    }
  }

  private evictLRU(currentKey: string): void {
    // Find LRU entry (oldest lastAccessed)
    let lruKey: string | null = null;
    let lruTime = Date.now();

    for (const [key, value] of this.thumbnailCache.entries()) {
      if (key === currentKey) continue;
      if (value.lastAccessed < lruTime) {
        lruTime = value.lastAccessed;
        lruKey = key;
      }
    }

    if (lruKey) {
      this.thumbnailCache.delete(lruKey);
    }
  }

  private generateCacheKey(
    media: MediaAsset,
    options: ThumbnailOptions,
  ): string {
    const width = options.width ?? DEFAULT_THUMBNAIL_SIZE;
    const height = options.height ?? DEFAULT_THUMBNAIL_SIZE;
    const fit = options.fit ?? 'inside';
    return `${media.id}:${media.updatedAt?.getTime() ?? media.createdAt.getTime()}:${width}:${height}:${fit}`;
  }

  private generateEtag(media: MediaAsset): string {
    const updatedAt = media.updatedAt?.getTime() ?? media.createdAt.getTime();
    return `"${media.id}-${updatedAt}"`;
  }
}
