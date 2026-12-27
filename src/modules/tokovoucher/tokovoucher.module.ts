import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TokovoucherService } from './tokovoucher.service';
import { TokovoucherController } from './tokovoucher.controller';

@Module({
  imports: [AuthModule, PrismaModule],
  providers: [TokovoucherService],
  controllers: [TokovoucherController],
  exports: [TokovoucherService],
})
export class TokovoucherModule {}
