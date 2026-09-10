import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { createReadStream, ReadStream } from 'fs';
import { mkdir, stat, unlink, writeFile } from 'fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'path';
import { getMediaUploadDirectory } from '../../config/media-storage.config';

export type StoredAvatarFile = {
  storageKey: string;
};

export type OpenedAvatarFile = {
  stream: ReadStream;
  size: number;
};

@Injectable()
export class AvatarStorageService {
  private readonly uploadRoot = getMediaUploadDirectory();

  async store(
    buffer: Buffer,
    userId: string,
    originalFilename: string,
  ): Promise<StoredAvatarFile> {
    const extension = extname(originalFilename).toLowerCase();
    const storageKey = ['avatars', userId, `${randomUUID()}${extension}`].join(
      '/',
    );
    const absolutePath = this.resolveStoragePath(storageKey);

    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, buffer, { flag: 'wx' });

    return { storageKey };
  }

  async open(storageKey: string): Promise<OpenedAvatarFile> {
    const absolutePath = this.resolveStoragePath(storageKey);
    const fileInformation = await stat(absolutePath);

    if (!fileInformation.isFile()) {
      throw new Error('Avatar storage path is not a file');
    }

    return {
      stream: createReadStream(absolutePath),
      size: fileInformation.size,
    };
  }

  async delete(storageKey: string): Promise<void> {
    const absolutePath = this.resolveStoragePath(storageKey);
    await unlink(absolutePath);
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

  private resolveStoragePath(storageKey: string): string {
    const trimmedKey = storageKey.trim();

    if (!trimmedKey || isAbsolute(trimmedKey)) {
      throw new Error('Invalid avatar storage key');
    }

    const absolutePath = resolve(this.uploadRoot, trimmedKey);
    const relativePath = relative(this.uploadRoot, absolutePath);

    const escapesUploadRoot =
      relativePath === '' ||
      relativePath === '..' ||
      relativePath.startsWith(`..${sep}`) ||
      isAbsolute(relativePath);

    if (escapesUploadRoot) {
      throw new Error('Invalid avatar storage path');
    }

    return absolutePath;
  }
}
