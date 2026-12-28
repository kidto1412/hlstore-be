import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FintarService } from './fintar.service';
import { FintarController } from './fintar.controller';

@Module({
  imports: [AuthModule],
  providers: [FintarService],
  controllers: [FintarController],
  exports: [FintarService],
})
export class FintarModule {}
