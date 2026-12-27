import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentStatus } from '@prisma/client';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(transactionId?: string) {
    return this.prisma.payment.findMany({
      where: { transactionId },
      include: { transaction: true, verifier: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(id: string) {
    return this.prisma.payment.findUnique({
      where: { id },
      include: { transaction: true, verifier: true },
    });
  }

  async verify(id: string, verifiedBy: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) {
      throw new NotFoundException('Pembayaran tidak ditemukan');
    }

    return this.prisma.payment.update({
      where: { id },
      data: {
        status: PaymentStatus.SUCCESS,
        verifiedAt: new Date(),
        verifiedBy,
      },
      include: { transaction: true },
    });
  }

  async webhook(payload: any) {
    // Placeholder untuk webhook gateway pembayaran
    const { externalReference, status } = payload;
    if (!externalReference) {
      throw new Error('externalReference wajib ada');
    }

    const payment = await this.prisma.payment.findFirst({ where: { externalReference } });
    if (!payment) {
      throw new NotFoundException('Pembayaran tidak ditemukan');
    }

    return this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: status === 'success' ? PaymentStatus.SUCCESS : PaymentStatus.FAILED,
        callbackPayload: payload,
      },
    });
  }
}
