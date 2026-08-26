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

  @Get(':id')
  @ApiOperation({ summary: 'Get one public media item' })
  getMediaById(@Param('id', ParseUUIDPipe) id: string) {
    return this.publicMediaService.getMediaById(id);
  }
}
