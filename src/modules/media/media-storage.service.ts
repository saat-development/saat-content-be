import { Injectable } from '@nestjs/common';
import { createReadStream, ReadStream } from 'fs';
import { mkdir, stat, unlink, writeFile } from 'fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'path';
import { MediaProject } from '../../common/enums/media-project.enum';
import { getMediaUploadDirectory } from '../../config/media-storage.config';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';

export type StoredMediaFile = {
  storageKey: string;
};

export type OpenedMediaFile = {
  stream: ReadStream;
  size: number;
};

@Injectable()
export class MediaStorageService {
  private readonly uploadRoot = getMediaUploadDirectory();

  async store(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): Promise<StoredMediaFile> {
    const now = new Date();

    const extension = extname(file.originalname).toLowerCase();

    const storageKey = [
      project.toLowerCase(),
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      `${mediaId}${extension}`,
    ].join('/');

    const absolutePath = this.resolveStoragePath(storageKey);

    await mkdir(dirname(absolutePath), {
      recursive: true,
    });

    await writeFile(absolutePath, file.buffer, {
      flag: 'wx',
    });

    return {
      storageKey,
    };
  }

  async open(storageKey: string): Promise<OpenedMediaFile> {
    const absolutePath = this.resolveStoragePath(storageKey);

    const fileInformation = await stat(absolutePath);

    if (!fileInformation.isFile()) {
      throw new Error('Media storage path is not a file');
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

  private resolveStoragePath(storageKey: string): string {
    const trimmedKey = storageKey.trim();

    if (!trimmedKey || isAbsolute(trimmedKey)) {
      throw new Error('Invalid media storage key');
    }

    const absolutePath = resolve(this.uploadRoot, trimmedKey);

    const relativePath = relative(this.uploadRoot, absolutePath);

    const escapesUploadRoot =
      relativePath === '' ||
      relativePath === '..' ||
      relativePath.startsWith(`..${sep}`) ||
      isAbsolute(relativePath);

    if (escapesUploadRoot) {
      throw new Error('Invalid media storage path');
    }

    return absolutePath;
  }
}
