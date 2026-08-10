import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { User } from '../users/entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    ConfigModule,
    PassportModule,
    AuditLogsModule,

    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: (() => {
          const jwtSecret = configService.get<string>('JWT_SECRET');

          if (!jwtSecret?.trim()) {
            throw new Error('JWT_SECRET must be set');
          }

          return jwtSecret;
        })(),
        signOptions: {
          expiresIn: Number(
            configService.get<string>('JWT_EXPIRES_IN')?.trim() || 3600,
          ),
        },
      }),
    }),

    TypeOrmModule.forFeature([User, RefreshToken]),
  ],

  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
