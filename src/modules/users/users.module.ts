import { Module, forwardRef } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { UsersSeederService } from './users.seeder';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, forwardRef(() => AuthModule)],
  providers: [UsersService, UsersSeederService],
  controllers: [UsersController],
  exports: [UsersService, UsersSeederService],
})
export class UsersModule {}
