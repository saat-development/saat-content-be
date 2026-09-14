import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request, Response } from 'express';

import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Role } from '../../common/enums/role.enum';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MAX_AVATAR_FILE_SIZE_BYTES } from './avatar.constants';
import { UploadedAvatarFile } from './interfaces/uploaded-avatar-file.interface';

type AuthRequest = Request & {
  user: {
    id: string;
    email: string;
    role: Role;
    mustChangePassword: boolean;
  };
};
@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('access-token')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated admin profile' })
  getProfile(@Req() req: AuthRequest) {
    return this.usersService.getProfile(req.user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update the authenticated admin profile' })
  updateProfile(@Req() req: AuthRequest, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(req.user.id, dto);
  }

  @Post('me/avatar')
  @ApiOperation({ summary: 'Upload or replace the current admin avatar' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        files: 1,
        fields: 0,
        parts: 2,
        fileSize: MAX_AVATAR_FILE_SIZE_BYTES,
      },
    }),
  )
  uploadAvatar(
    @Req() req: AuthRequest,
    @UploadedFile() file: UploadedAvatarFile | undefined,
  ) {
    return this.usersService.uploadAvatar(req.user.id, file);
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove the current admin avatar' })
  removeAvatar(@Req() req: AuthRequest) {
    return this.usersService.removeAvatar(req.user.id);
  }

  @Get('me/avatar')
  @ApiOperation({ summary: "Stream the current admin's avatar image" })
  async getAvatar(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { file, mimeType } = await this.usersService.getAvatarFile(
      req.user.id,
    );

    response.setHeader('Content-Type', mimeType);
    response.setHeader('Content-Length', String(file.size));
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    return new StreamableFile(file.stream);
  }
}
