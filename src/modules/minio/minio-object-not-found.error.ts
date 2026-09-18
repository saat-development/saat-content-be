export class MinioObjectNotFoundError extends Error {
  constructor(public readonly key: string) {
    super(`MinIO object not found: ${key}`);
    this.name = 'MinioObjectNotFoundError';
  }
}
