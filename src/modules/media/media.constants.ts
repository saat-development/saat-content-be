import { MediaType } from '../../common/enums/media-type.enum';

export const MAX_MEDIA_FILE_SIZE_BYTES = 20 * 1024 * 1024;

export type AllowedMediaFile = {
  mediaType: MediaType;
  extensions: readonly string[];
};

export const ALLOWED_MEDIA_FILES: Readonly<
  Partial<Record<string, AllowedMediaFile>>
> = {
  'image/jpeg': {
    mediaType: MediaType.IMAGE,
    extensions: ['.jpg', '.jpeg'],
  },

  'image/png': {
    mediaType: MediaType.IMAGE,
    extensions: ['.png'],
  },

  'image/webp': {
    mediaType: MediaType.IMAGE,
    extensions: ['.webp'],
  },

  'image/gif': {
    mediaType: MediaType.IMAGE,
    extensions: ['.gif'],
  },

  'video/mp4': {
    mediaType: MediaType.VIDEO,
    extensions: ['.mp4'],
  },

  'video/webm': {
    mediaType: MediaType.VIDEO,
    extensions: ['.webm'],
  },

  'application/pdf': {
    mediaType: MediaType.DOCUMENT,
    extensions: ['.pdf'],
  },
};
