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
}
