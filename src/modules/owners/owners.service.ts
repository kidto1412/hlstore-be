import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';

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

  async listResellers(query?: {
    page?: string;
    limit?: string;
    search?: string;
    isActive?: string;
  }) {
    const where: any = {};
    if (query?.isActive === 'true' || query?.isActive === 'false') {
      where.isActive = query.isActive === 'true';
    }
    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.user = {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
        ],
      };
    }

    const include = {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
        },
      },
      resellerDeposits: {
        orderBy: { createdAt: 'desc' as const },
        take: 5,
      },
    };

    if (!hasPaginationParams(query)) {
      return this.prisma.reseller.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
      });
    }

    const { page, limit, skip, take } = parsePagination(query, 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.reseller.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.reseller.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, page, limit);
  }

  async updateResellerStatus(
    resellerId: string,
    dto: { action?: 'approve' | 'reject'; isActive?: boolean; role?: Role },
    ownerId?: string,
  ) {
    const reseller = await this.prisma.reseller.findUnique({
      where: { id: resellerId },
      include: { user: true },
    });
    if (!reseller) {
      throw new NotFoundException('Reseller tidak ditemukan');
    }

    let nextActive = dto.isActive ?? reseller.isActive;
    let nextRole = dto.role ?? reseller.user.role;
    let nextApprovedAt = reseller.approvedAt;
    let nextApprovedBy = reseller.approvedBy;

    if (dto.action === 'approve') {
      nextActive = true;
      nextRole = Role.RESELLER;
      nextApprovedAt = new Date();
      nextApprovedBy = ownerId ?? reseller.approvedBy;
    } else if (dto.action === 'reject') {
      nextActive = false;
      nextApprovedAt = null;
      nextApprovedBy = ownerId ?? reseller.approvedBy;
    }

    const [updatedReseller] = await this.prisma.$transaction([
      this.prisma.reseller.update({
        where: { id: resellerId },
        data: {
          isActive: nextActive,
          approvedAt: nextApprovedAt,
          approvedBy: nextApprovedBy,
        },
        include: { user: true },
      }),
      this.prisma.user.update({
        where: { id: reseller.userId },
        data: {
          isActive: nextActive,
          role: nextRole,
        },
      }),
    ]);

    return updatedReseller;
  }

  async adjustResellerBalance(
    resellerId: string,
    dto: { mode: 'add' | 'subtract' | 'set'; amount: number },
  ) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('Nominal saldo tidak valid');
    }

    const reseller = await this.prisma.reseller.findUnique({ where: { id: resellerId } });
    if (!reseller) {
      throw new NotFoundException('Reseller tidak ditemukan');
    }

    const current = Number(reseller.balance || 0);
    let nextBalance = current;
    if (dto.mode === 'add') nextBalance = current + amount;
    else if (dto.mode === 'subtract') nextBalance = current - amount;
    else if (dto.mode === 'set') nextBalance = amount;

    if (nextBalance < 0) {
      throw new BadRequestException('Saldo reseller tidak boleh negatif');
    }

    const delta = nextBalance - current;
    const ops: any[] = [
      this.prisma.reseller.update({
        where: { id: resellerId },
        data: { balance: nextBalance },
      }),
    ];

    if (delta !== 0) {
      ops.push(
        this.prisma.resellerDeposit.create({
          data: {
            resellerId,
            amount: delta,
            status: 'SUCCESS',
          },
        }),
      );
    }

    const [updated] = await this.prisma.$transaction(ops);
    return updated;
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

  getPaymentGatewayStatus() {
    return {
      provider: 'FINTAR',
      baseUrl: process.env.FINTAR_BASE_URL || 'https://api.fintar.id',
      hasApiKey: Boolean(process.env.FINTAR_API_KEY),
      hasWebhookSecret: Boolean(process.env.FINTAR_WEBHOOK_SECRET),
    };
  }

  async getPaymentConfigs() {
    const logs = await this.prisma.auditLog.findMany({
      where: { entity: 'PaymentConfig' },
      orderBy: { createdAt: 'desc' },
    });
    const latest = new Map<string, any>();
    for (const log of logs) {
      if (log.entityId && !latest.has(log.entityId)) {
        const val: any = log.newValues || {};
        latest.set(log.entityId, {
          code: log.entityId,
          isActive: val.isActive !== false,
          adminFee: Number(val.adminFee ?? 0),
          adminFeePct: Number(val.adminFeePct ?? 0),
        });
      }
    }
    return Array.from(latest.values());
  }

  async savePaymentConfigs(
    configs: Array<{
      code: string;
      isActive: boolean;
      adminFee?: number;
      adminFeePct?: number;
    }>,
    ownerId?: string,
  ) {
    for (const c of configs) {
      const code = String(c.code || '').trim().toLowerCase();
      if (!code) continue;
      await this.prisma.auditLog.create({
        data: {
          userId: ownerId ?? null,
          action: 'UPDATE',
          entity: 'PaymentConfig',
          entityId: code,
          newValues: {
            code,
            isActive: Boolean(c.isActive),
            adminFee: Math.max(0, Number(c.adminFee || 0)),
            adminFeePct: Math.max(0, Number(c.adminFeePct || 0)),
          },
        },
      });
    }
    return this.getPaymentConfigs();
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
