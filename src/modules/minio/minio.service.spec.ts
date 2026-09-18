const mockClientConstructor = jest.fn();

jest.mock('minio', () => ({
  Client: mockClientConstructor,
  CopySourceOptions: jest
    .fn()
    .mockImplementation((options: unknown) => options),
  CopyDestinationOptions: jest
    .fn()
    .mockImplementation((options: unknown) => options),
}));

import type { Readable } from 'node:stream';
import type { CopyDestinationOptions, CopySourceOptions } from 'minio';
import { MinioObjectNotFoundError } from './minio-object-not-found.error';
import { MinioService } from './minio.service';

function notFoundError(code: 'NotFound' | 'NoSuchKey' = 'NotFound'): Error {
  return Object.assign(new Error('Not Found'), { code });
}

type FakeMinioClient = {
  bucketExists: jest.Mock;
  statObject: jest.Mock;
  putObject: jest.Mock;
  getObject: jest.Mock;
  removeObject: jest.Mock;
  copyObject: jest.Mock;
};

function makeClient(): FakeMinioClient {
  return {
    bucketExists: jest.fn().mockResolvedValue(true),
    statObject: jest.fn(),
    putObject: jest.fn().mockResolvedValue({ etag: 'etag', versionId: null }),
    getObject: jest.fn(),
    removeObject: jest.fn().mockResolvedValue(undefined),
    copyObject: jest.fn().mockResolvedValue({ etag: 'etag' }),
  };
}

const REQUIRED_ENV = {
  MINIO_ENDPOINT: 'minio.internal',
  MINIO_PORT: '9000',
  MINIO_USE_SSL: 'false',
  MINIO_ACCESS_KEY: 'access-key-value',
  MINIO_SECRET_KEY: 'super-secret-value',
  MINIO_BUCKET: 'saat-media-dev',
};

describe('MinioService', () => {
  const originalEnv: Record<string, string | undefined> = {};
  let client: FakeMinioClient;

  beforeEach(() => {
    for (const key of Object.keys(REQUIRED_ENV)) {
      originalEnv[key] = process.env[key];
    }
    Object.assign(process.env, REQUIRED_ENV);

    client = makeClient();
    mockClientConstructor.mockReset();
    mockClientConstructor.mockImplementation(() => client);
  });

  afterEach(() => {
    for (const key of Object.keys(REQUIRED_ENV)) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  describe('configuration', () => {
    it('constructs the client with endpoint/port/useSSL/accessKey/secretKey from env', () => {
      new MinioService();

      expect(mockClientConstructor).toHaveBeenCalledWith({
        endPoint: 'minio.internal',
        port: 9000,
        useSSL: false,
        accessKey: 'access-key-value',
        secretKey: 'super-secret-value',
      });
    });

    it('throws a clear error naming the missing variable when required config is absent', () => {
      delete process.env.MINIO_ACCESS_KEY;

      expect(() => new MinioService()).toThrow(/MINIO_ACCESS_KEY/);
    });

    it('parses MINIO_PORT as an integer', () => {
      process.env.MINIO_PORT = '9002';

      new MinioService();

      expect(mockClientConstructor).toHaveBeenCalledWith(
        expect.objectContaining({ port: 9002 }),
      );
    });

    it('rejects a non-numeric MINIO_PORT', () => {
      process.env.MINIO_PORT = 'not-a-port';

      expect(() => new MinioService()).toThrow(/MINIO_PORT/);
    });

    it('parses MINIO_USE_SSL=true as true', () => {
      process.env.MINIO_USE_SSL = 'true';

      new MinioService();

      expect(mockClientConstructor).toHaveBeenCalledWith(
        expect.objectContaining({ useSSL: true }),
      );
    });

    it('defaults MINIO_USE_SSL to false when unset', () => {
      delete process.env.MINIO_USE_SSL;

      new MinioService();

      expect(mockClientConstructor).toHaveBeenCalledWith(
        expect.objectContaining({ useSSL: false }),
      );
    });

    it('never includes credentials in the missing-config error message', () => {
      delete process.env.MINIO_ACCESS_KEY;
      delete process.env.MINIO_SECRET_KEY;

      try {
        new MinioService();
        throw new Error('expected constructor to throw');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        expect(message).not.toContain(REQUIRED_ENV.MINIO_SECRET_KEY);
        expect(message).toContain('MINIO_ACCESS_KEY');
        expect(message).toContain('MINIO_SECRET_KEY');
      }
    });
  });

  describe('onModuleInit (bucket health check)', () => {
    it('resolves when the configured bucket exists', async () => {
      const service = new MinioService();
      client.bucketExists.mockResolvedValue(true);

      await expect(service.onModuleInit()).resolves.toBeUndefined();
      expect(client.bucketExists).toHaveBeenCalledWith('saat-media-dev');
    });

    it('throws a clear error when the configured bucket does not exist', async () => {
      const service = new MinioService();
      client.bucketExists.mockResolvedValue(false);

      await expect(service.onModuleInit()).rejects.toThrow(
        /saat-media-dev.*does not exist/,
      );
    });

    it('never calls makeBucket', async () => {
      const service = new MinioService();
      client.bucketExists.mockResolvedValue(true);

      await service.onModuleInit();

      expect(
        (client as unknown as { makeBucket?: jest.Mock }).makeBucket,
      ).toBeUndefined();
    });
  });

  describe('upload', () => {
    it('calls putObject with the correct bucket/key/data/size', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());
      const data = Buffer.from('hello world');

      await service.upload('some/key.png', data);

      expect(client.putObject).toHaveBeenCalledWith(
        'saat-media-dev',
        'some/key.png',
        data,
        data.length,
        {},
      );
    });

    it('passes mimeType as Content-Type metadata', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());

      await service.upload('some/key.png', Buffer.from('x'), 'image/webp');

      expect(client.putObject).toHaveBeenCalledWith(
        'saat-media-dev',
        'some/key.png',
        expect.any(Buffer),
        expect.any(Number),
        { 'Content-Type': 'image/webp' },
      );
    });

    it('refuses to overwrite an existing object', async () => {
      const service = new MinioService();
      client.statObject.mockResolvedValue({ size: 1 });

      await expect(
        service.upload('some/key.png', Buffer.from('x')),
      ).rejects.toThrow(/already exists/);
      expect(client.putObject).not.toHaveBeenCalled();
    });

    it('proceeds with upload when statObject reports NotFound', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NotFound'));

      await service.upload('some/key.png', Buffer.from('x'));

      expect(client.putObject).toHaveBeenCalledTimes(1);
    });

    it('proceeds with upload when statObject reports NoSuchKey', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NoSuchKey'));

      await service.upload('some/key.png', Buffer.from('x'));

      expect(client.putObject).toHaveBeenCalledTimes(1);
    });

    it('propagates an auth/network error from the existence check', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(
        Object.assign(new Error('connection refused'), {
          code: 'ECONNREFUSED',
        }),
      );

      await expect(
        service.upload('some/key.png', Buffer.from('x')),
      ).rejects.toThrow('connection refused');
      expect(client.putObject).not.toHaveBeenCalled();
    });
  });

  describe('open', () => {
    it('calls statObject for size and getObject for the stream', async () => {
      const service = new MinioService();
      client.statObject.mockResolvedValue({ size: 123 });
      const stream = {} as Readable;
      client.getObject.mockResolvedValue(stream);

      const result = await service.open('some/key.png');

      expect(client.statObject).toHaveBeenCalledWith(
        'saat-media-dev',
        'some/key.png',
      );
      expect(client.getObject).toHaveBeenCalledWith(
        'saat-media-dev',
        'some/key.png',
      );
      expect(result).toEqual({ stream, size: 123 });
    });

    it('does not read getObject before confirming the object exists (no buffering step)', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());

      await expect(service.open('some/key.png')).rejects.toBeInstanceOf(
        MinioObjectNotFoundError,
      );
      expect(client.getObject).not.toHaveBeenCalled();
    });

    it('translates NotFound into MinioObjectNotFoundError', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NotFound'));

      await expect(service.open('some/key.png')).rejects.toBeInstanceOf(
        MinioObjectNotFoundError,
      );
    });

    it('translates NoSuchKey into MinioObjectNotFoundError', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NoSuchKey'));

      await expect(service.open('some/key.png')).rejects.toBeInstanceOf(
        MinioObjectNotFoundError,
      );
    });

    it('propagates an infrastructure failure without converting it to not-found', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(
        Object.assign(new Error('access denied'), { code: 'AccessDenied' }),
      );

      await expect(service.open('some/key.png')).rejects.toThrow(
        'access denied',
      );
    });
  });

  describe('exists', () => {
    it('returns true when statObject resolves', async () => {
      const service = new MinioService();
      client.statObject.mockResolvedValue({ size: 1 });

      await expect(service.exists('some/key.png')).resolves.toBe(true);
    });

    it('returns false on NotFound', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NotFound'));

      await expect(service.exists('some/key.png')).resolves.toBe(false);
    });

    it('returns false on NoSuchKey', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError('NoSuchKey'));

      await expect(service.exists('some/key.png')).resolves.toBe(false);
    });

    it('propagates an auth/network error rather than reporting false', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(
        Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED',
        }),
      );

      await expect(service.exists('some/key.png')).rejects.toThrow(
        'connect ECONNREFUSED',
      );
    });
  });

  describe('delete', () => {
    it('calls removeObject with the correct bucket/key', async () => {
      const service = new MinioService();

      await service.delete('some/key.png');

      expect(client.removeObject).toHaveBeenCalledWith(
        'saat-media-dev',
        'some/key.png',
      );
    });

    it('propagates an infrastructure failure', async () => {
      const service = new MinioService();
      client.removeObject.mockRejectedValue(new Error('connection reset'));

      await expect(service.delete('some/key.png')).rejects.toThrow(
        'connection reset',
      );
    });
  });

  describe('copy', () => {
    it('uses MinIO server-side copyObject from sourceKey to destinationKey', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());

      await service.copy('staging/key.png', 'final/key.png');

      expect(client.copyObject).toHaveBeenCalledTimes(1);
      const [source, dest] = client.copyObject.mock.calls[0] as [
        CopySourceOptions,
        CopyDestinationOptions,
      ];
      expect(source.Bucket).toBe('saat-media-dev');
      expect(source.Object).toBe('staging/key.png');
      expect(dest.Bucket).toBe('saat-media-dev');
      expect(dest.Object).toBe('final/key.png');
    });

    it('does not call getObject/putObject to buffer and re-upload the object', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());

      await service.copy('staging/key.png', 'final/key.png');

      expect(client.getObject).not.toHaveBeenCalled();
      expect(client.putObject).not.toHaveBeenCalled();
    });

    it('refuses to copy onto an existing destination', async () => {
      const service = new MinioService();
      client.statObject.mockResolvedValue({ size: 1 });

      await expect(
        service.copy('staging/key.png', 'final/key.png'),
      ).rejects.toThrow(/already exists|overwrite/i);
      expect(client.copyObject).not.toHaveBeenCalled();
    });

    it('propagates a copy failure', async () => {
      const service = new MinioService();
      client.statObject.mockRejectedValue(notFoundError());
      client.copyObject.mockRejectedValue(new Error('copy failed'));

      await expect(
        service.copy('staging/key.png', 'final/key.png'),
      ).rejects.toThrow('copy failed');
    });
  });
});
