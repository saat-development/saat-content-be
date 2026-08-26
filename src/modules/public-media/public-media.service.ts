import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { MediaProject } from '../../common/enums/media-project.enum';
import { MediaAsset } from '../media/entities/media-asset.entity';
import {
  MediaStorageService,
  OpenedMediaFile,
} from '../media/media-storage.service';
import { PublicMediaDto } from './dto/public-media.dto';

type PublicMediaFileResult = {
  media: MediaAsset;
  file: OpenedMediaFile;
};

@Injectable()
export class PublicMediaService {
  constructor(
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,

    private readonly mediaStorageService: MediaStorageService,
  ) {}

  async getAllMedia(project: MediaProject): Promise<PublicMediaDto[]> {
    const mediaAssets = await this.mediaRepository.find({
      where: {
        project,
        deletedAt: IsNull(),
      },

      order: {
        createdAt: 'DESC',
      },
    });

    return mediaAssets.map((media) => this.toPublicMediaDto(media));
  }

  async getMediaById(id: string): Promise<PublicMediaDto> {
    const media = await this.findActiveMediaOrThrow(id);

    return this.toPublicMediaDto(media);
  }

  async getFile(id: string): Promise<PublicMediaFileResult> {
    const media = await this.findActiveMediaOrThrow(id);

    try {
      const file = await this.mediaStorageService.open(media.storageKey);

      return {
        media,
        file,
      };
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        throw new NotFoundException('Media file not found');
      }

      throw error;
    }
  }

  private async findActiveMediaOrThrow(id: string): Promise<MediaAsset> {
    const media = await this.mediaRepository.findOne({
      where: {
        id,
        deletedAt: IsNull(),
      },
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    return media;
  }

  private toPublicMediaDto(media: MediaAsset): PublicMediaDto {
    return {
      id: media.id,
      url: media.publicUrl,
      mediaType: media.mediaType,
      mimeType: media.mimeType,
      width: media.width,
      height: media.height,
      altText: media.altText,
      caption: media.caption,
    };
  }
}
