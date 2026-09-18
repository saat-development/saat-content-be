import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MinioService, OpenedMinioObject } from '../minio/minio.service';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';

export type StoredMediaFile = {
  storageKey: string;
};

export type OpenedMediaFile = OpenedMinioObject;

export type StagedMediaFile = {
  storageKey: string;
  stagingKey: string;
  promoted?: boolean;
};

@Injectable()
export class MediaStorageService {
  private readonly logger = new Logger(MediaStorageService.name);

  constructor(private readonly minioService: MinioService) {}

  async store(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): Promise<StoredMediaFile> {
    const storageKey = this.buildStorageKey(file, project, mediaId);

    await this.minioService.upload(storageKey, file.buffer, file.mimetype);

    return {
      storageKey,
    };
  }

  async stageFile(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): Promise<StagedMediaFile> {
    const storageKey = this.buildReplacementStorageKey(file, project, mediaId);
    const stagingKey = `${storageKey}.staging-${randomUUID()}`;

    await this.minioService.upload(stagingKey, file.buffer, file.mimetype);

    return {
      storageKey,
      stagingKey,
    };
  }

  async promoteStagedFile(stagedFile: StagedMediaFile): Promise<void> {
    await this.minioService.copy(stagedFile.stagingKey, stagedFile.storageKey);
    stagedFile.promoted = true;

    await this.minioService
      .delete(stagedFile.stagingKey)
      .catch((error: unknown) => {
        this.logger.error(
          `Promoted "${stagedFile.storageKey}" but failed to remove staging object "${stagedFile.stagingKey}"; it may remain for later cleanup: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
      });
  }

  async cleanupStagedFile(stagedFile: StagedMediaFile): Promise<void> {
    await this.minioService.delete(stagedFile.stagingKey).catch(() => {});
  }

  async deleteOldFileAfterCommit(oldStorageKey: string | null): Promise<void> {
    if (oldStorageKey !== null) {
      await this.minioService.delete(oldStorageKey).catch((error: unknown) => {
        console.error(
          `Failed to delete old media file after replacement commit: ${oldStorageKey}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
      });
    }
  }

  async open(storageKey: string): Promise<OpenedMediaFile> {
    return this.minioService.open(storageKey);
  }

  async delete(storageKey: string): Promise<void> {
    await this.minioService.delete(storageKey);
  }

  private buildStorageKey(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): string {
    const now = new Date();
    const extension = extname(file.originalname).toLowerCase();

    return [
      project.toLowerCase(),
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      `${mediaId}${extension}`,
    ].join('/');
  }

  private buildReplacementStorageKey(
    file: UploadedMediaFile,
    project: MediaProject,
    mediaId: string,
  ): string {
    const now = new Date();
    const extension = extname(file.originalname).toLowerCase();

    return [
      project.toLowerCase(),
      String(now.getUTCFullYear()),
      String(now.getUTCMonth() + 1).padStart(2, '0'),
      `${mediaId}-${randomUUID()}${extension}`,
    ].join('/');
  }
}
