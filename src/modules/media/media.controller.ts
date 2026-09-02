import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MediaProject } from '../../common/enums/media-project.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateMediaDto } from './dto/create-media.dto';
import { GetMediaQueryDto } from './dto/get-media-query.dto';
import { UpdateMediaDto } from './dto/update-media.dto';
import { UploadedMediaFile } from './interfaces/uploaded-media-file.interface';
import { MAX_MEDIA_FILE_SIZE_BYTES } from './media.constants';
import { MediaService } from './media.service';

type AuthenticatedUser = {
  id: string;
};

@ApiTags('Admin Media')
@ApiBearerAuth('access-token')
@Controller('admin/media')
@UseGuards(JwtAuthGuard)
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post()
  @ApiOperation({ summary: 'Upload a media file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },

        project: {
          type: 'string',
          enum: Object.values(MediaProject),
          default: MediaProject.GENERAL,
        },

        altText: {
          type: 'string',
          maxLength: 500,
        },

        caption: {
          type: 'string',
          maxLength: 2000,
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),

      limits: {
        files: 1,
        fields: 5,
        parts: 6,
        fileSize: MAX_MEDIA_FILE_SIZE_BYTES,
        fieldSize: 16 * 1024,
      },
    }),
  )
  upload(
    @UploadedFile() file: UploadedMediaFile | undefined,
    @Body() dto: CreateMediaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mediaService.upload(file, dto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Browse and search media assets' })
  findAll(@Query() query: GetMediaQueryDto) {
    return this.mediaService.findAll(query);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Aggregated media counts for the current workspace',
  })
  getSummary(@Query() query: GetMediaQueryDto) {
    return this.mediaService.getSummary(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one media asset with usage references' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.mediaService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update media metadata' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMediaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mediaService.update(id, dto, user.id);
  }

  @Patch(':id/file')
  @ApiOperation({ summary: 'Replace media file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        files: 1,
        fields: 5,
        parts: 6,
        fileSize: MAX_MEDIA_FILE_SIZE_BYTES,
        fieldSize: 16 * 1024,
      },
    }),
  )
  replaceFile(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedMediaFile | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mediaService.replaceFile(id, file, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused media asset' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.mediaService.remove(id, user.id);
  }
}
