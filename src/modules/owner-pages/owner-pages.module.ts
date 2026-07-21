import { Module } from '@nestjs/common';
import { OwnerPagesController } from './owner-pages.controller';
import { OwnerPagesService } from './owner-pages.service';

@Module({
  controllers: [OwnerPagesController],
  providers: [OwnerPagesService],
})
export class OwnerPagesModule {}
