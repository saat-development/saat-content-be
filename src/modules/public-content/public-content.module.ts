import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PublicContentController } from './public-content.controller';
import { PublicContentService } from './public-content.service';

import { CmsSection } from '../cms-sections/entities/cms-section.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([CmsSection]),
  ],
  controllers: [PublicContentController],
  providers: [PublicContentService],
  exports: [PublicContentService],
})
export class PublicContentModule {}