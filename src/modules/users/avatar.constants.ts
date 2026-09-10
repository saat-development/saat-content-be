export const MAX_AVATAR_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_AVATAR_MIME_TYPES: Readonly<
  Record<string, readonly string[]>
> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};
