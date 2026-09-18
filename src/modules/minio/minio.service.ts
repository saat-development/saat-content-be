import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Client, CopyDestinationOptions, CopySourceOptions } from 'minio';
import type { Readable } from 'node:stream';
import { getMinioConfig } from '../../config/minio.config';
import { MinioObjectNotFoundError } from './minio-object-not-found.error';

export type OpenedMinioObject = {
  stream: Readable;
  size: number;
};

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private readonly client: Client;
  private readonly bucket: string;

  constructor() {
    const config = getMinioConfig();

    this.bucket = config.bucket;
    this.client = new Client({
      endPoint: config.endpoint,
      port: config.port,
      useSSL: config.useSSL,
      accessKey: config.accessKey,
      secretKey: config.secretKey,
    });
  }

  async onModuleInit(): Promise<void> {
    const exists = await this.client.bucketExists(this.bucket);

    if (!exists) {
      throw new Error(
        `Configured MinIO bucket "${this.bucket}" does not exist.`,
      );
    }

    this.logger.log(`MinIO bucket verified: ${this.bucket}`);
  }

  async upload(key: string, data: Buffer, mimeType?: string): Promise<void> {
    const alreadyExists = await this.exists(key);

    if (alreadyExists) {
      throw new Error(
        `Object already exists at key "${key}" in bucket "${this.bucket}".`,
      );
    }

    const metadata = mimeType ? { 'Content-Type': mimeType } : {};

    await this.client.putObject(this.bucket, key, data, data.length, metadata);
  }

  async open(key: string): Promise<OpenedMinioObject> {
    let size: number;

    try {
      const stat = await this.client.statObject(this.bucket, key);
      size = stat.size;
    } catch (error: unknown) {
      if (this.isNotFoundError(error)) {
        throw new MinioObjectNotFoundError(key);
      }
      throw error;
    }

    const stream = await this.client.getObject(this.bucket, key);

    return { stream, size };
  }

  async delete(key: string): Promise<void> {
    await this.client.removeObject(this.bucket, key);
  }

  async copy(sourceKey: string, destinationKey: string): Promise<void> {
    const destinationExists = await this.exists(destinationKey);

    if (destinationExists) {
      throw new Error(
        `Cannot copy to "${destinationKey}" in bucket "${this.bucket}": destination already exists; refusing to overwrite.`,
      );
    }

    await this.client.copyObject(
      new CopySourceOptions({ Bucket: this.bucket, Object: sourceKey }),
      new CopyDestinationOptions({
        Bucket: this.bucket,
        Object: destinationKey,
      }),
    );
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.statObject(this.bucket, key);
      return true;
    } catch (error: unknown) {
      if (this.isNotFoundError(error)) {
        return false;
      }
      throw error;
    }
  }

  private isNotFoundError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null || !('code' in error)) {
      return false;
    }

    const code = (error as { code?: unknown }).code;
    return code === 'NotFound' || code === 'NoSuchKey';
  }
}
