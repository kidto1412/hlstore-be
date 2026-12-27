import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SupplierApiService } from '../../common/utils/supplier-api.util';
import { EncryptionService } from '../../common/utils/encryption.util';
import { SuppliersService } from './suppliers.service';
import { SuppliersController } from './suppliers.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  providers: [SuppliersService, SupplierApiService, EncryptionService],
  controllers: [SuppliersController],
  exports: [SuppliersService],
})
export class SuppliersModule {}
