import { Controller, Get } from '@nestjs/common';
import { PublicContentService } from './public-content.service';

@Controller('public')
export class PublicContentController {
  constructor(
    private readonly publicContentService: PublicContentService,
  ) {}

  @Get('content')
  getAllContent() {
    return this.publicContentService.getAllContent();
  }
}