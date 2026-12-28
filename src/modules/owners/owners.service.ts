import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
