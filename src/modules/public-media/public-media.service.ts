import { Injectable, NotFoundException } from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import { Repository, IsNull } from 'typeorm';

import { MediaAsset } from '../media/entities/media-asset.entity';

import { MediaProject } from '../../common/enums/media-project.enum';

import { PublicMediaDto } from './dto/public-media.dto';


@Injectable()
export class PublicMediaService {

  constructor(
    @InjectRepository(MediaAsset)
    private readonly mediaRepository: Repository<MediaAsset>,
  ) {}


  // GET /public/media?project=WATER
  async getAllMedia(
    project: MediaProject,
  ): Promise<PublicMediaDto[]> {


    const medias = await this.mediaRepository.find({
      where: {
        project,
        deletedAt: IsNull(),
      },
    });


    return medias.map((media) => ({
      id: media.id,

      url: media.publicUrl,

      mediaType: media.mediaType,

      mimeType: media.mimeType,

      width: media.width,

      height: media.height,

      altText: media.altText,

      caption: media.caption,
    }));
  }



  // GET /public/media/:id
  async getMediaById(
    id: string,
  ): Promise<PublicMediaDto> {


    const media = await this.mediaRepository.findOne({
      where: {
        id,

        deletedAt: IsNull(),
      },
    });


    if (!media) {
      throw new NotFoundException(
        'Media not found',
      );
    }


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