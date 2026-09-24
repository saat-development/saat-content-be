import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { ProjectCode } from '../../../common/enums/project-code.enum';

export class SeoSettingsParamsDto {
  @ApiProperty({ enum: ProjectCode, example: ProjectCode.WATER })
  @IsEnum(ProjectCode)
  project: ProjectCode;

  @ApiProperty({ example: 'home', maxLength: 255 })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  pageKey: string;
}
