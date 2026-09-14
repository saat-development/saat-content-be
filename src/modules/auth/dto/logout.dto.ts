import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class LogoutDto {
  @ApiProperty({
    description: 'Refresh token to revoke, along with its token family',
  })
  @IsString()
  refreshToken: string;
}
