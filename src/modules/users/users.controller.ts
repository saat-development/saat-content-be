import {
  Controller,
  Get,
  Patch,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';

import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';


@Controller('users')
export class UsersController {

  constructor(
    private readonly usersService: UsersService,
  ) {}



  @Get('me')
  getProfile(
    @Req() req,
  ) {

    return this.usersService.getProfile(
      req.user.sub,
    );

  }



  @Patch('me')
  updateProfile(
    @Req() req,
    @Body() dto: UpdateProfileDto,
  ) {

    return this.usersService.updateProfile(
      req.user.sub,
      dto,
    );

  }

}