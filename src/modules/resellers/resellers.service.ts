import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { z } from 'zod';

export const RegisterResellerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2),
  phone: z.string().optional(),
});

export type RegisterResellerDto = z.infer<typeof RegisterResellerSchema>;

@Injectable()
export class ResellersService {
  constructor(private readonly prisma: PrismaService) {}

  async register(dto: RegisterResellerDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new BadRequestException('Email sudah terdaftar');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        phone: dto.phone,
        role: 'RESELLER',
      },
    });

    const reseller = await this.prisma.reseller.create({
      data: { userId: user.id },
    });

    return { user, reseller };
  }

  findAll() {
    return this.prisma.reseller.findMany({
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(id: string) {
    return this.prisma.reseller.findUnique({
      where: { id },
      include: { user: true },
    });
  }

  async deposit(resellerId: string, amount: number) {
    const reseller = await this.prisma.reseller.findUnique({ where: { id: resellerId } });
    if (!reseller) {
      throw new NotFoundException('Reseller tidak ditemukan');
    }

    return this.prisma.$transaction([
      this.prisma.reseller.update({
        where: { id: resellerId },
        data: { balance: { increment: amount } },
      }),
      this.prisma.resellerDeposit.create({
        data: { resellerId, amount, status: 'SUCCESS' },
      }),
    ]);
  }

  getDashboard(userId: string) {
    return this.prisma.reseller.findUnique({
      where: { userId },
      include: {
        user: true,
      },
    });
  }
}
