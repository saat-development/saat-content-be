import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { MinioObjectNotFoundError } from '../minio/minio-object-not-found.error';
import {
  AvatarStorageService,
  OpenedAvatarFile,
} from './avatar-storage.service';
import {
  ALLOWED_AVATAR_MIME_TYPES,
  MAX_AVATAR_FILE_SIZE_BYTES,
} from './avatar.constants';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User } from './entities/user.entity';
import { UploadedAvatarFile } from './interfaces/uploaded-avatar-file.interface';

export type AdminProfileResponse = Pick<
  User,
  | 'id'
  | 'email'
  | 'fullName'
  | 'phone'
  | 'role'
  | 'status'
  | 'lastLoginAt'
  | 'createdAt'
> & {
  hasAvatar: boolean;
};

const PROFILE_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  status: true,
  lastLoginAt: true,
  avatarStorageKey: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly avatarStorageService: AvatarStorageService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getProfile(userId: string): Promise<AdminProfileResponse> {
    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
      select: PROFILE_SELECT,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toProfileResponse(user);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<AdminProfileResponse> {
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

  async uploadAvatar(
    userId: string,
    uploadedFile: UploadedAvatarFile | undefined,
  ): Promise<AdminProfileResponse> {
    const { file, mimeType } = this.validateAvatarFile(uploadedFile);

    const stored = await this.avatarStorageService.store(
      file.buffer,
      userId,
      file.originalname,
      mimeType,
    );

    let oldStorageKey: string | null = null;

    try {
      await this.userRepository.manager.transaction(async (manager) => {
        const repository = manager.getRepository(User);

        const user = await repository.findOne({
          where: { id: userId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!user) {
          throw new NotFoundException('User not found');
        }

        oldStorageKey = user.avatarStorageKey;

        user.avatarStorageKey = stored.storageKey;
        user.avatarMimeType = mimeType;
        user.avatarFileSizeBytes = String(file.buffer.length);

        await repository.save(user);

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            project: null,
            action: 'AVATAR_UPDATED',
            entityType: 'USER',
            entityId: userId,
            description: 'Admin profile picture updated',
          },
          manager,
        );
      });
    } catch (error) {
      await this.avatarStorageService.deleteBestEffort(stored.storageKey);
      throw error;
    }

    await this.avatarStorageService.deleteBestEffort(oldStorageKey);

    return this.getProfile(userId);
  }

  async removeAvatar(userId: string): Promise<AdminProfileResponse> {
    let oldStorageKey: string | null = null;

    await this.userRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(User);

      const user = await repository.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      oldStorageKey = user.avatarStorageKey;

      user.avatarStorageKey = null;
      user.avatarMimeType = null;
      user.avatarFileSizeBytes = null;

      await repository.save(user);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          project: null,
          action: 'AVATAR_REMOVED',
          entityType: 'USER',
          entityId: userId,
          description: 'Admin profile picture removed',
        },
        manager,
      );
    });

    await this.avatarStorageService.deleteBestEffort(oldStorageKey);

    return this.getProfile(userId);
  }

  async getAvatarFile(
    userId: string,
  ): Promise<{ file: OpenedAvatarFile; mimeType: string }> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: { id: true, avatarStorageKey: true, avatarMimeType: true },
    });

    if (!user || !user.avatarStorageKey || !user.avatarMimeType) {
      throw new NotFoundException('No avatar set for this account');
    }

    try {
      const file = await this.avatarStorageService.open(user.avatarStorageKey);

      return { file, mimeType: user.avatarMimeType };
    } catch (error: unknown) {
      if (error instanceof MinioObjectNotFoundError) {
        throw new NotFoundException('No avatar set for this account');
      }

      throw error;
    }
  }

  private validateAvatarFile(uploadedFile: UploadedAvatarFile | undefined): {
    file: UploadedAvatarFile;
    mimeType: string;
  } {
    if (!uploadedFile) {
      throw new BadRequestException('An avatar image file is required');
    }

    const allowedExtensions = ALLOWED_AVATAR_MIME_TYPES[uploadedFile.mimetype];

    if (!allowedExtensions) {
      throw new BadRequestException(
        'Unsupported avatar file type. Use JPEG, PNG or WebP.',
      );
    }

    if (uploadedFile.size > MAX_AVATAR_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `Avatar file exceeds the ${MAX_AVATAR_FILE_SIZE_BYTES / (1024 * 1024)}MB limit`,
      );
    }

    return { file: uploadedFile, mimeType: uploadedFile.mimetype };
  }

  private toProfileResponse(user: User): AdminProfileResponse {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      hasAvatar: user.avatarStorageKey !== null,
    };
  }
}
