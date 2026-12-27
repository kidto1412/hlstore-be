import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SupplierApiService } from '../../common/utils/supplier-api.util';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supplierApi: SupplierApiService,
  ) {}

  findAll() {
    return this.prisma.supplier.findMany({
      include: { balances: true, apiLogs: { take: 5, orderBy: { createdAt: 'desc' } } },
      orderBy: { name: 'asc' },
    });
  }

  findOne(id: string) {
    return this.prisma.supplier.findUnique({
      where: { id },
      include: { balances: true, integrations: { include: { game: true } } },
    });
  }

  async checkBalance(supplierId: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) {
      throw new NotFoundException('Supplier tidak ditemukan');
    }

    const balance = await this.supplierApi.checkBalance(supplier.code);

    return this.prisma.supplierBalance.upsert({
      where: { supplierId },
      update: { balance: balance.balance, currency: balance.currency, updatedAt: new Date() },
      create: { supplierId, balance: balance.balance, currency: balance.currency },
    });
  }

  async ping(supplierId: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) {
      throw new NotFoundException('Supplier tidak ditemukan');
    }

    const start = Date.now();
    let status = 'SUCCESS';
    try {
      // Placeholder: panggil endpoint health check supplier
      await this.supplierApi.checkBalance(supplier.code);
    } catch {
      status = 'ERROR';
    }
    const duration = Date.now() - start;

    return this.prisma.supplier.update({
      where: { id: supplierId },
      data: {
        lastPingAt: new Date(),
        lastPingStatus: status,
      },
    });
  }
}
