import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from './entities/user.entity';
import { UpdateProfileDto } from './dto/update-profile.dto';


@Injectable()
export class UsersService {

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}


  async getProfile(userId: string) {

    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });


    if (!user) {
      throw new NotFoundException(
        'User not found',
      );
    }


    return user;
  }



  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ) {

    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
    });


    if (!user) {
      throw new NotFoundException(
        'User not found',
      );
    }


    user.fullName = dto.fullName ?? user.fullName;
    user.phone = dto.phone ?? user.phone;


    await this.userRepository.save(user);


    return this.getProfile(userId);
  }

}