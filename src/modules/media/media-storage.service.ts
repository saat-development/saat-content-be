import { Injectable } from '@nestjs/common';
import { createReadStream, ReadStream } from 'fs';
import { randomUUID } from 'crypto';
import { mkdir, stat, unlink, writeFile, rename } from 'fs/promises';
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

export type StagedMediaFile = {
  storageKey: string;
  temporaryPath: string;
  promoted?: boolean;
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

  async stageFile(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): Promise<StagedMediaFile> {
    const now = new Date();

    const extension = extname(file.originalname).toLowerCase();

    const storageKey = [
      project.toLowerCase(),
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      `${mediaId}-${randomUUID()}${extension}`,
    ].join('/');

    const absolutePath = this.resolveStoragePath(storageKey);
    const temporaryStorageKey = `${storageKey}.staging-${randomUUID()}`;
    const temporaryPath = this.resolveStoragePath(temporaryStorageKey);

    await mkdir(dirname(absolutePath), {
      recursive: true,
    });

    await writeFile(temporaryPath, file.buffer, {
      flag: 'wx',
    });

    return {
      storageKey,
      temporaryPath,
    };
  }

  async promoteStagedFile(stagedFile: StagedMediaFile): Promise<void> {
    const targetPath = this.resolveStoragePath(stagedFile.storageKey);

    await rename(stagedFile.temporaryPath, targetPath);
    stagedFile.promoted = true;
  }

  async cleanupStagedFile(stagedFile: StagedMediaFile): Promise<void> {
    await unlink(stagedFile.temporaryPath).catch(() => {
      // best effort cleanup
    });
  }

  async deleteOldFileAfterCommit(oldStorageKey: string | null): Promise<void> {
    if (oldStorageKey !== null) {
      await this.delete(oldStorageKey).catch((error: unknown) => {
        // Log but don't throw - the new file is committed and valid
        // Old file can be cleaned up later
        console.error(
          `Failed to delete old media file after replacement commit: ${oldStorageKey}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
      });
    }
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
