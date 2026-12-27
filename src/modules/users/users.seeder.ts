import {
  Injectable,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../modules/prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';

@Injectable()
export class UsersSeederService {
  private readonly logger = new Logger(UsersSeederService.name);

  constructor(private readonly prisma: PrismaService) {}

  async seedAdmin() {
    const email = 'admin@dkstore.local';
    const password = 'admin123';
    const name = 'Administrator';

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      if (existing.role !== Role.ADMIN) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { role: Role.ADMIN },
        });
      }
      this.logger.log(`Admin sudah ada: ${email}`);
      return { email, role: Role.ADMIN, created: false };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await this.prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
        role: Role.ADMIN,
        isActive: true,
      },
      select: { id: true, email: true, name: true, role: true },
    });

    await this.prisma.admin.create({
      data: { userId: user.id },
    });

    this.logger.log(`Admin baru dibuat: ${email} / ${password}`);
    return { email, role: Role.ADMIN, created: true, password };
  }
}
