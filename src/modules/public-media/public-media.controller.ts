import {
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';

import { PublicMediaService } from './public-media.service';
import { MediaProject } from '../../common/enums/media-project.enum';

@Controller('public/media')
export class PublicMediaController {

  constructor(
    private readonly publicMediaService: PublicMediaService,
  ) {}

  @Get()
  getAllMedia(
    @Query('project', new ParseEnumPipe(MediaProject)) project: MediaProject,
  ) {

    return this.publicMediaService.getAllMedia(
      project,
    );
  }

  @Get(':id')
  getMediaById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.publicMediaService.getMediaById(
      id,
    );
  }
}