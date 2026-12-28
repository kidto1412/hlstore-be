import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { FintarModule } from '../fintar/fintar.module';
import { SupplierApiService } from '../../common/utils/supplier-api.util';
import { EncryptionService } from '../../common/utils/encryption.util';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';

@Module({
  imports: [PrismaModule, AuthModule, FintarModule],
  providers: [TransactionsService, SupplierApiService, EncryptionService],
  controllers: [TransactionsController],
  exports: [TransactionsService],
})
export class TransactionsModule {}
