import { Module } from '@nestjs/common';
import { DigiflazzService } from './digiflazz.service';
import { DigiflazzController } from './digiflazz.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [DigiflazzService],
  controllers: [DigiflazzController],
  exports: [DigiflazzService],
})
export class DigiflazzModule {}
