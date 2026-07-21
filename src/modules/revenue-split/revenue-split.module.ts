import { Module } from '@nestjs/common';
import { RevenueSplitController } from './revenue-split.controller';
import { RevenueSplitService } from './revenue-split.service';

@Module({
  controllers: [RevenueSplitController],
  providers: [RevenueSplitService],
})
export class RevenueSplitModule {}
