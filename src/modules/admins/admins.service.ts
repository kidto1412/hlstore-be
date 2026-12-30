import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminsService {
  constructor(private readonly prisma: PrismaService) {}

  findAllTransactions() {
    return this.prisma.transaction.findMany({
      include: { user: true, game: true, product: true, payments: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOneTransaction(id: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id },
      include: { user: true, game: true, product: true, payments: true },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }
    const auditLogs = await this.prisma.auditLog.findMany({
      where: { entity: 'Transaction', entityId: id },
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return { ...tx, auditLogs };
  }

  async updateTransactionStatus(
    id: string,
    status: string,
    adminId: string,
    failedReason?: string,
  ) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    if (
      status === 'REFUNDED' &&
      tx.status !== 'REFUNDED' &&
      tx.payments?.[0]?.method === 'RESELLER_BALANCE'
    ) {
      const reseller = await this.prisma.reseller.findUnique({
        where: { userId: tx.userId },
      });
      if (reseller) {
        await this.prisma.$transaction([
          this.prisma.reseller.update({
            where: { id: reseller.id },
            data: { balance: { increment: tx.customerPrice } },
          }),
          this.prisma.resellerDeposit.create({
            data: {
              resellerId: reseller.id,
              amount: tx.customerPrice,
              status: 'SUCCESS',
            },
          }),
        ]);
      }
    }

    const isFinal = status === 'SUCCESS' || status === 'FAILED' || status === 'REFUNDED';

    return this.prisma.$transaction([
      this.prisma.transaction.update({
        where: { id },
        data: {
          status: status as any,
          ...(failedReason !== undefined && { failedReason }),
          ...(isFinal ? { processedAt: new Date() } : {}),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          userId: adminId,
          action: 'STATUS_CHANGE',
          entity: 'Transaction',
          entityId: id,
          newValues: { status, ...(failedReason ? { failedReason } : {}) },
        },
      }),
    ]);
  }

  findAllCustomers() {
    return this.prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      select: { id: true, email: true, name: true, phone: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateCustomer(
    id: string,
    dto: { name?: string; phone?: string; isActive?: boolean },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('Pelanggan tidak ditemukan');
    }
    if (user.role === Role.OWNER || user.role === Role.ADMIN) {
      throw new ForbiddenException('Admin tidak diizinkan mengubah data akun Owner atau Admin');
    }
    return this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.phone !== undefined && { phone: dto.phone.trim() || null }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      select: { id: true, email: true, name: true, phone: true, role: true, isActive: true, createdAt: true },
    });
  }

  async handleComplaint(transactionId: string, message: string, adminId: string) {
    const tx = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    await this.prisma.auditLog.create({
      data: {
        userId: adminId || null,
        action: 'UPDATE',
        entity: 'Transaction',
        entityId: transactionId,
        newValues: { type: 'ESCALATE', note: message, status: tx.status },
      },
    });

    return this.prisma.notification.create({
      data: {
        userId: tx.userId,
        transactionId,
        type: 'SYSTEM',
        title: 'Komplain / Eskalasi Diproses',
        message: `Admin mencatat tindak lanjut: ${message}`,
      },
    });
  }

  async submitCustomerComplaint(dto: {
    orderNumber?: string;
    whatsapp?: string;
    message: string;
  }) {
    const orderNumber = dto.orderNumber?.trim() || undefined;
    const tx = orderNumber
      ? await this.prisma.transaction.findFirst({ where: { orderNumber } })
      : null;

    return this.prisma.auditLog.create({
      data: {
        userId: tx?.userId ?? null,
        action: 'CREATE',
        entity: 'Complaint',
        entityId: tx?.id ?? orderNumber ?? null,
        newValues: {
          orderNumber: orderNumber || '-',
          whatsapp: dto.whatsapp?.trim() || '-',
          message: dto.message.trim(),
          status: 'OPEN',
          reply: null,
        },
      },
    });
  }

  async listComplaints() {
    return this.prisma.auditLog.findMany({
      where: { entity: 'Complaint' },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async replyComplaint(
    id: string,
    reply: string,
    adminId: string,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' = 'RESOLVED',
  ) {
    const log = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!log || log.entity !== 'Complaint') {
      throw new NotFoundException('Tiket komplain tidak ditemukan');
    }

    const prev = (log.newValues as Record<string, any>) || {};
    const nextStatus = status === 'IN_PROGRESS' || status === 'OPEN' ? status : 'RESOLVED';
    const updated = await this.prisma.auditLog.update({
      where: { id },
      data: {
        newValues: {
          ...prev,
          status: nextStatus,
          reply: reply.trim(),
          repliedBy: adminId,
          repliedAt: new Date().toISOString(),
          ...(nextStatus === 'RESOLVED' ? { resolvedAt: new Date().toISOString() } : {}),
        },
      },
    });

    if (log.userId) {
      await this.prisma.notification.create({
        data: {
          userId: log.userId,
          transactionId:
            log.entityId && /^[0-9a-f-]{36}$/i.test(log.entityId) ? log.entityId : null,
          type: 'SYSTEM',
          title:
            nextStatus === 'RESOLVED'
              ? `Komplain Selesai (${prev.orderNumber || '-'})`
              : `Tindak Lanjut Komplain (${prev.orderNumber || '-'})`,
          message: reply.trim(),
        },
      });
    }

    return updated;
  }
}
