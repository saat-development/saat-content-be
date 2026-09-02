import {
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { MediaProject } from '../../common/enums/media-project.enum';
import { PublicMediaService } from './public-media.service';
import { ThumbnailQueryDto, ThumbnailFit } from './dto/thumbnail-query.dto';
import sharp from 'sharp';

type SharpFitEnum = keyof sharp.FitEnum;

@ApiTags('Public Media')
@Controller('public/media')
export class PublicMediaController {
  constructor(private readonly publicMediaService: PublicMediaService) {}

  @Get()
  @ApiOperation({ summary: 'List public media by project' })
  getAllMedia(
    @Query('project', new ParseEnumPipe(MediaProject)) project: MediaProject,
  ) {
    return this.publicMediaService.getAllMedia(project);
  }

  @Get(':id/file')
  @ApiOperation({ summary: 'Display a media file' })
  async getFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { media, file } = await this.publicMediaService.getFile(id);
    response.setHeader('Content-Type', media.mimeType);
    response.setHeader('Content-Length', String(file.size));
    response.setHeader('Content-Disposition', 'inline');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.stream);
  }

  @Get(':id/thumbnail')
  @ApiOperation({ summary: 'Get image thumbnail' })
  async getThumbnail(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
    @Query() query: ThumbnailQueryDto,
  ) {
    const fitMap: Record<ThumbnailFit, SharpFitEnum> = {
      [ThumbnailFit.COVER]: 'cover',
      [ThumbnailFit.CONTAIN]: 'contain',
      [ThumbnailFit.FILL]: 'fill',
      [ThumbnailFit.INSIDE]: 'inside',
    };

    const { buffer, mimeType, etag } =
      await this.publicMediaService.getThumbnail(id, {
        width: query.w,
        height: query.h,
        fit: query.fit ? fitMap[query.fit] : undefined,
      });

    response.setHeader('Content-Type', mimeType);
    response.setHeader('Content-Length', String(buffer.length));
    response.setHeader('ETag', etag);
    response.setHeader(
      'Cache-Control',
      'public, max-age=3600, must-revalidate',
    );

    return new StreamableFile(buffer);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one public media item' })
  getMediaById(@Param('id', ParseUUIDPipe) id: string) {
    return this.publicMediaService.getMediaById(id);
  }
}
