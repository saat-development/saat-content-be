import { Controller, Get, ParseEnumPipe, Query } from '@nestjs/common';
import { PublicContentService } from './public-content.service';
import { ProjectCode } from '../../common/enums/project-code.enum';

@Controller('public')
export class PublicContentController {
  constructor(
    private readonly publicContentService: PublicContentService,
  ) {}

  @Get('content')
  getAllContent(
    @Query('project', new ParseEnumPipe(ProjectCode)) project: ProjectCode,
  ) {
    return this.publicContentService.getAllContent(project);
  }
}