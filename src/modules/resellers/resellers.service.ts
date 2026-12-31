import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';
import { FintarService } from '../fintar/fintar.service';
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
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly fintarService?: FintarService,
  ) {}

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

    return {
      status: 'PENDING_APPROVAL',
      message: 'Pendaftaran reseller berhasil. Akun Anda menunggu verifikasi Owner.',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        role: user.role,
      },
      reseller,
    };
  }

  async findAll(query?: {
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
        ],
      };
    }
    if (!hasPaginationParams(query)) {
      return this.prisma.reseller.findMany({
        where,
        include: { user: true },
        orderBy: { createdAt: 'desc' },
      });
    }
    const { page, limit, skip, take } = parsePagination(query, 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.reseller.findMany({
        where,
        include: { user: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.reseller.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, page, limit);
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

  async getDashboard(userId: string) {
    let reseller = await this.prisma.reseller.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, role: true } },
        resellerDeposits: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });

    if (!reseller) {
      reseller = await this.prisma.reseller.create({
        data: { userId },
        include: {
          user: { select: { id: true, name: true, email: true, phone: true, role: true } },
          resellerDeposits: { orderBy: { createdAt: 'desc' }, take: 50 },
        },
      });
    }

    const transactions = await this.prisma.transaction.findMany({
      where: { userId },
      include: {
        game: true,
        product: true,
        payments: { select: { method: true, status: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });

    const successTxs = transactions.filter((t) => t.status === 'SUCCESS');
    const totalSpent = successTxs.reduce((s, t) => s + Number(t.customerPrice || 0), 0);
    // Estimasi keuntungan reseller jika menjual dengan margin tambahan ~3% di atas harga reseller
    const estimatedProfit = successTxs.reduce(
      (s, t) => s + Math.round(Number(t.customerPrice || 0) * 0.03),
      0,
    );

    return {
      id: reseller.id,
      balance: reseller.balance,
      totalProfit: reseller.totalProfit || estimatedProfit,
      estimatedProfit,
      totalTransactions: transactions.length,
      successTransactions: successTxs.length,
      totalSpent,
      user: reseller.user,
      deposits: reseller.resellerDeposits,
      transactions,
    };
  }

  async createFintarDeposit(userId: string, amount: number, paymentMethod = 'qris') {
    const cleanAmount = Math.round(Number(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 10000) {
      throw new BadRequestException('Minimal deposit reseller adalah Rp 10.000');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    let reseller = await this.prisma.reseller.findUnique({ where: { userId } });
    if (!reseller) {
      reseller = await this.prisma.reseller.create({ data: { userId } });
    }

    const deposit = await this.prisma.resellerDeposit.create({
      data: {
        resellerId: reseller.id,
        amount: cleanAmount,
        status: 'PENDING',
      },
    });

    if (!this.fintarService) {
      return { deposit, paymentGateway: null };
    }

    const isCheckout = paymentMethod.toLowerCase() === 'checkout';
    const fintarRes = await this.fintarService.createTransaction({
      externalId: deposit.id,
      amount: cleanAmount,
      itemName: `Deposit Saldo Reseller (${formatIdrSimple(cleanAmount)})`,
      paymentMethods: isCheckout ? undefined : [paymentMethod.toLowerCase()],
      customer: {
        name: user.name || 'Reseller',
        email: user.email,
      },
      idempotencyKey: `DEP-${deposit.id}`,
    });

    const updatedDeposit = await this.prisma.resellerDeposit.update({
      where: { id: deposit.id },
      data: { proofImage: fintarRes?.id || deposit.id },
    });

    return {
      deposit: updatedDeposit,
      paymentGateway: {
        provider: 'FINTAR',
        paymentRequestId: fintarRes?.id,
        status: fintarRes?.status || 'pending',
        paymentMethod: fintarRes?.payment_method || paymentMethod,
        payment: fintarRes?.payment ?? null,
        checkoutUrl: fintarRes?.checkout_url || fintarRes?.payment?.redirect_url || null,
        instructions: fintarRes?.instructions ?? null,
        expiresAt: fintarRes?.expires_at ?? null,
        amount: cleanAmount,
      },
    };
  }

  async syncFintarDeposit(depositId: string) {
    const deposit = await this.prisma.resellerDeposit.findUnique({
      where: { id: depositId },
      include: { reseller: true },
    });
    if (!deposit) {
      throw new NotFoundException('Deposit tidak ditemukan');
    }
    if (deposit.status === 'SUCCESS') {
      return { deposit, balance: deposit.reseller.balance, fintarStatus: 'succeeded' };
    }
    if (!this.fintarService || !deposit.proofImage) {
      return { deposit, balance: deposit.reseller.balance, fintarStatus: 'pending' };
    }

    const fintarTx = await this.fintarService.getTransaction(deposit.proofImage);
    const status = String(fintarTx?.status || '').toLowerCase();

    if (status === 'succeeded' || status === 'paid') {
      const [updatedDeposit, updatedReseller] = await this.prisma.$transaction([
        this.prisma.resellerDeposit.update({
          where: { id: deposit.id },
          data: { status: 'SUCCESS' },
        }),
        this.prisma.reseller.update({
          where: { id: deposit.resellerId },
          data: { balance: { increment: deposit.amount } },
        }),
      ]);
      return {
        fintarStatus: status,
        deposit: updatedDeposit,
        balance: updatedReseller.balance,
      };
    }

    if (status === 'expired' || status === 'failed') {
      await this.prisma.resellerDeposit.update({
        where: { id: deposit.id },
        data: { status: 'REJECTED' },
      });
    }

    return {
      fintarStatus: status,
      deposit,
      balance: deposit.reseller.balance,
    };
  }

  async completeDepositByFintar(
    paymentRequestId?: string,
    externalId?: string,
    eventType?: string,
    dataStatus?: string,
  ) {
    const deposit = await this.prisma.resellerDeposit.findFirst({
      where: {
        OR: [
          ...(externalId ? [{ id: String(externalId) }] : []),
          ...(paymentRequestId ? [{ proofImage: String(paymentRequestId) }] : []),
        ],
      },
    });
    if (!deposit) return null;

    if (deposit.status === 'SUCCESS') {
      return { received: true, idempotent: true, status: 'SUCCESS' };
    }

    if (
      eventType === 'payment.paid' ||
      dataStatus === 'succeeded' ||
      dataStatus === 'paid' ||
      dataStatus === 'success'
    ) {
      await this.prisma.$transaction([
        this.prisma.resellerDeposit.update({
          where: { id: deposit.id },
          data: { status: 'SUCCESS' },
        }),
        this.prisma.reseller.update({
          where: { id: deposit.resellerId },
          data: { balance: { increment: deposit.amount } },
        }),
      ]);
      return { received: true, status: 'SUCCESS', type: 'RESELLER_DEPOSIT' };
    }

    await this.prisma.resellerDeposit.update({
      where: { id: deposit.id },
      data: { status: 'REJECTED' },
    });
    return { received: true, status: 'REJECTED', type: 'RESELLER_DEPOSIT' };
  }
}

function formatIdrSimple(n: number) {
  return `Rp ${n.toLocaleString('id-ID')}`;
}
