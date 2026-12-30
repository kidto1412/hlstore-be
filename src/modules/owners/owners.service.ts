import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';

@Injectable()
export class OwnersService {
  constructor(private readonly prisma: PrismaService) {}

  getDashboard() {
    return this.prisma.transaction.aggregate({
      where: { status: 'SUCCESS' },
      _sum: { customerPrice: true, ownerProfit: true },
      _count: true,
    });
  }

  getSalesReport(startDate: Date, endDate: Date) {
    return this.prisma.transaction.groupBy({
      by: ['createdAt'],
      where: {
        status: 'SUCCESS',
        createdAt: { gte: startDate, lte: endDate },
      },
      _sum: { customerPrice: true, ownerProfit: true },
      _count: true,
      orderBy: { createdAt: 'asc' },
    });
  }

  getProfitReport() {
    return this.prisma.transaction.aggregate({
      where: { status: 'SUCCESS' },
      _sum: { ownerProfit: true },
      _count: true,
    });
  }

  listAdmins() {
    return this.prisma.user.findMany({
      where: { role: Role.ADMIN },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createAdminAccount(dto: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    role?: Role;
  }) {
    if (!dto.name?.trim() || !dto.email?.trim() || !dto.password || dto.password.length < 6) {
      throw new BadRequestException('Nama, email, dan password (min 6 karakter) wajib diisi');
    }
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.trim() } });
    if (existing) {
      throw new ConflictException('Email sudah terdaftar');
    }
    const hashedPassword = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email: dto.email.trim(),
        phone: dto.phone?.trim() || null,
        password: hashedPassword,
        role: dto.role || Role.ADMIN,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async updateAdminAccount(
    userId: string,
    dto: {
      name?: string;
      email?: string;
      phone?: string;
      role?: Role;
      isActive?: boolean;
    },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }
    if (dto.email && dto.email.trim() !== user.email) {
      const exists = await this.prisma.user.findUnique({ where: { email: dto.email.trim() } });
      if (exists) {
        throw new ConflictException('Email sudah digunakan akun lain');
      }
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.email !== undefined && { email: dto.email.trim() }),
        ...(dto.phone !== undefined && { phone: dto.phone.trim() || null }),
        ...(dto.role !== undefined && { role: dto.role }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        updatedAt: true,
      },
    });
  }

  async resetAdminPassword(userId: string, password: string) {
    if (!password || password.length < 6) {
      throw new BadRequestException('Password baru minimal 6 karakter');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });
    return { message: 'Password berhasil direset' };
  }

  manageAdmin(userId: string, action: 'create' | 'deactivate') {
    if (action === 'create') {
      return this.prisma.user.update({
        where: { id: userId },
        data: { role: 'ADMIN' },
      });
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { role: 'CUSTOMER', isActive: false },
    });
  }

  manageReseller(userId: string, action: 'create' | 'deactivate') {
    if (action === 'create') {
      return this.prisma.user.update({
        where: { id: userId },
        data: { role: 'RESELLER' },
      });
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { role: 'CUSTOMER', isActive: false },
    });
  }

  getPaymentMethods() {
    return this.prisma.paymentMethod.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getGameMargins() {
    const games = await this.prisma.game.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });

    const logs = await this.prisma.auditLog.findMany({
      where: { entity: 'GameMargin' },
      orderBy: { createdAt: 'desc' },
    });

    const latestByGame = new Map<string, any>();
    for (const log of logs) {
      if (log.entityId && !latestByGame.has(log.entityId)) {
        latestByGame.set(log.entityId, log.newValues || {});
      }
    }

    return games.map((g) => {
      const saved = latestByGame.get(g.id) || {};
      return {
        gameId: g.id,
        gameCode: g.code,
        gameName: g.name,
        publicMarginPct: Number(saved.publicMarginPct ?? 5),
        resellerMarginPct: Number(saved.resellerMarginPct ?? 2),
        flatFee: Number(saved.flatFee ?? 0),
      };
    });
  }

  async saveGameMargins(
    margins: Array<{
      gameId: string;
      publicMarginPct: number;
      resellerMarginPct: number;
      flatFee?: number;
    }>,
    ownerId?: string,
  ) {
    for (const m of margins) {
      await this.prisma.auditLog.create({
        data: {
          userId: ownerId ?? null,
          action: 'PRICE_CHANGE',
          entity: 'GameMargin',
          entityId: m.gameId,
          newValues: {
            publicMarginPct: Number(m.publicMarginPct) || 0,
            resellerMarginPct: Number(m.resellerMarginPct) || 0,
            flatFee: Number(m.flatFee) || 0,
          },
        },
      });
    }
    return this.getGameMargins();
  }
}
