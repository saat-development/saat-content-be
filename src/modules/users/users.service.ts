import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly auditLogsService: AuditLogsService,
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
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    await this.userRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(User);

      const user = await repository.findOne({
        where: {
          id: userId,
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      user.fullName = dto.fullName ?? user.fullName;
      user.phone = dto.phone ?? user.phone;

      await repository.save(user);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: null,
          action: 'PROFILE_UPDATED',
          entityType: 'USER',
          entityId: userId,
          description: 'Admin profile updated',
          metadata: {
            changedFields: Object.entries(dto)
              .filter(([, value]) => value !== undefined)
              .map(([field]) => field),
          },
        },
        manager,
      );
    });

    return this.getProfile(userId);
  }
}
