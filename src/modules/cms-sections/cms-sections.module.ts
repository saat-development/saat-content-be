import { Module } from '@nestjs/common';
import { CmsController } from './cms-sections.controller';
import { CmsService } from './cms-sections.service';

@Module({
  controllers: [CmsController],
  providers: [CmsService],
})
export class CmsModule {}
