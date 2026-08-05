import { Transform } from 'class-transformer';
import { IsEnum, IsString, MaxLength, ValidateIf } from 'class-validator';
import { MediaProject } from '../../../common/enums/media-project.enum';

function trimNullableText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateMediaDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(MediaProject)
  project?: MediaProject;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(500)
  altText?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trimNullableText)
  @IsString()
  @MaxLength(2000)
  caption?: string | null;
}
