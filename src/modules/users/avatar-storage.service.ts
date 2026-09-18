import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { MinioService, OpenedMinioObject } from '../minio/minio.service';

export type StoredAvatarFile = {
  storageKey: string;
};

export type OpenedAvatarFile = OpenedMinioObject;

@Injectable()
export class AvatarStorageService {
  constructor(private readonly minioService: MinioService) {}

  async store(
    buffer: Buffer,
    userId: string,
    originalFilename: string,
    mimeType?: string,
  ): Promise<StoredAvatarFile> {
    const extension = extname(originalFilename).toLowerCase();
    const storageKey = ['avatars', userId, `${randomUUID()}${extension}`].join(
      '/',
    );

    await this.minioService.upload(storageKey, buffer, mimeType);

    return { storageKey };
  }

  async open(storageKey: string): Promise<OpenedAvatarFile> {
    return this.minioService.open(storageKey);
  }

  async delete(storageKey: string): Promise<void> {
    await this.minioService.delete(storageKey);
  }

  async deleteBestEffort(storageKey: string | null): Promise<void> {
    if (storageKey === null) {
      return;
    }

    await this.delete(storageKey).catch((error: unknown) => {
      console.error(
        `Failed to delete old avatar file ${storageKey}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    });
  }
}
