import { isAbsolute, parse, relative, resolve, sep } from 'path';

function containsPath(parentPath: string, childPath: string): boolean {
  const relativePath = relative(parentPath, childPath);

  return (
    relativePath === '' ||
    (!isAbsolute(relativePath) &&
      relativePath !== '..' &&
      !relativePath.startsWith(`..${sep}`))
  );
}

export function getMediaUploadDirectory(): string {
  const configuredDirectory = process.env.MEDIA_UPLOAD_DIR;

  if (configuredDirectory !== undefined && configuredDirectory.trim() === '') {
    throw new Error('MEDIA_UPLOAD_DIR must not be empty');
  }

  const applicationRoot = resolve(process.cwd());

  const uploadDirectory = resolve(configuredDirectory?.trim() ?? 'uploads');

  const filesystemRoot = parse(uploadDirectory).root;

  if (uploadDirectory === filesystemRoot) {
    throw new Error('MEDIA_UPLOAD_DIR must not resolve to the filesystem root');
  }

  if (containsPath(uploadDirectory, applicationRoot)) {
    throw new Error(
      'MEDIA_UPLOAD_DIR must not be the application root or a parent directory containing the application',
    );
  }

  return uploadDirectory;
}
