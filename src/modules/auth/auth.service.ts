import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';

import { UserStatus } from '../../common/enums/user-status.enum';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { User } from '../users/entities/user.entity';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshToken } from './entities/refresh-token.entity';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(RefreshToken)
    private readonly refreshRepository: Repository<RefreshToken>,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.userRepository.findOne({
      where: {
        email: dto.email,
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatch = await bcrypt.compare(dto.password, user.passwordHash);

    if (!passwordMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.dataSource.transaction(async (manager) => {
      const refreshRepository = manager.getRepository(RefreshToken);
      const generatedTokens = await this.generateTokens(
        user,
        undefined,
        refreshRepository,
      );

      await manager
        .getRepository(User)
        .update(user.id, { lastLoginAt: new Date() });

      await this.auditLogsService.record(
        {
          actorUserId: user.id,
          project: null,
          action: 'LOGIN',
          entityType: 'USER',
          entityId: user.id,
          description: 'Admin login successful',
        },
        manager,
      );

      return generatedTokens;
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
      ...tokens,
    };
  }

  private async generateTokens(
    user: User,
    family?: string,
    repository = this.refreshRepository,
  ) {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    });

    const refreshToken = randomUUID();
    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');

    await repository.save({
      tokenHash,
      userId: user.id,
      family: family ?? randomUUID(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      revokedAt: null,
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  async refresh(refreshToken: string) {
    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');

    const storedToken = await this.refreshRepository.findOne({
      where: {
        tokenHash,
      },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const refreshRepo = manager.getRepository(RefreshToken);

      const revokeResult = await refreshRepo.update(
        {
          id: storedToken.id,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

      if (revokeResult.affected === 0) {
        await refreshRepo.update(
          {
            family: storedToken.family,
            revokedAt: IsNull(),
          },
          {
            revokedAt: new Date(),
          },
        );

        return { reuseDetected: true as const };
      }

      if (storedToken.expiresAt < new Date()) {
        throw new UnauthorizedException('Refresh token expired');
      }

      const user = await manager.getRepository(User).findOne({
        where: {
          id: storedToken.userId,
        },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Account disabled');
      }

      return this.generateTokens(user, storedToken.family, refreshRepo);
    });

    if ('reuseDetected' in result) {
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    return result;
  }

  async logout(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');

    const token = await this.refreshRepository.findOne({
      where: {
        tokenHash,
      },
    });

    if (!token) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.dataSource.transaction(async (manager) => {
      const refreshRepo = manager.getRepository(RefreshToken);

      await refreshRepo.update(
        {
          family: token.family,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

      await this.auditLogsService.record(
        {
          actorUserId: token.userId,
          project: null,
          action: 'LOGOUT',
          entityType: 'USER',
          entityId: token.userId,
          description: 'Admin logout successful',
        },
        manager,
      );
    });

    return {
      message: 'Logout successful',
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.userRepository.findOne({
      where: {
        id: userId,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const valid = await bcrypt.compare(dto.oldPassword, user.passwordHash);

    if (!valid) {
      throw new UnauthorizedException('Old password incorrect');
    }

    const passwordReused = await bcrypt.compare(
      dto.newPassword,
      user.passwordHash,
    );

    if (passwordReused) {
      throw new UnauthorizedException(
        'New password must be different from current password',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    await this.dataSource.transaction(async (manager) => {
      user.passwordHash = passwordHash;
      user.mustChangePassword = false;

      await manager.getRepository(User).save(user);

      await manager.getRepository(RefreshToken).update(
        {
          userId: user.id,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      );

      await this.auditLogsService.record(
        {
          actorUserId: user.id,
          project: null,
          action: 'PASSWORD_CHANGED',
          entityType: 'USER',
          entityId: user.id,
          description: 'Admin password changed',
        },
        manager,
      );
    });

    return {
      message: 'Password changed successfully',
    };
  }
}
