export type MinioConfig = {
  endpoint: string;
  port: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
};

const REQUIRED_MINIO_VARS = [
  'MINIO_ENDPOINT',
  'MINIO_PORT',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
  'MINIO_BUCKET',
] as const;

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;

  return value.trim().toLowerCase() === 'true';
}

export function getMinioConfig(): MinioConfig {
  const missing = REQUIRED_MINIO_VARS.filter(
    (name) => !process.env[name] || process.env[name].trim() === '',
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required MinIO environment variable(s): ${missing.join(', ')}.`,
    );
  }

  const rawPort = process.env.MINIO_PORT!.trim();
  const port = Number(rawPort);

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(
      `MINIO_PORT must be a positive integer, received "${rawPort}".`,
    );
  }

  return {
    endpoint: process.env.MINIO_ENDPOINT!.trim(),
    port,
    useSSL: parseBoolean(process.env.MINIO_USE_SSL, false),
    accessKey: process.env.MINIO_ACCESS_KEY!.trim(),
    secretKey: process.env.MINIO_SECRET_KEY!.trim(),
    bucket: process.env.MINIO_BUCKET!.trim(),
  };
}
