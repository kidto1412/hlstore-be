import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ResellersService } from './resellers.service';
import { ResellersController } from './resellers.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  providers: [ResellersService],
  controllers: [ResellersController],
  exports: [ResellersService],
})
export class ResellersModule {}
