import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { FintarModule } from '../fintar/fintar.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { ResellersModule } from '../resellers/resellers.module';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';

@Module({
  imports: [PrismaModule, AuthModule, FintarModule, TransactionsModule, ResellersModule],
  providers: [PaymentsService],
  controllers: [PaymentsController],
  exports: [PaymentsService],
})
export class PaymentsModule {}
