import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SupplierApiService } from '../../common/utils/supplier-api.util';
import { FintarService } from '../fintar/fintar.service';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';
import {
  TransactionStatus,
  PaymentStatus,
  PaymentMethodCode,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';

export const CreateTransactionSchema = z.object({
  gameId: z.string().uuid(),
  productId: z.string().uuid(),
  userGameId: z.string().min(1, 'User ID game wajib diisi'),
  userServerId: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const CreateTokovoucherOrderSchema = z.object({
  supplierProductCode: z.string().min(1, 'Kode produk Tokovoucher wajib diisi'),
  productName: z.string().min(1).optional(),
  brand: z.string().optional(),
  price: z.number().int().nonnegative(),
  supplierPrice: z.number().int().nonnegative().optional(),
  userGameId: z.string().min(1, 'User ID game wajib diisi'),
  userServerId: z.string().optional(),
  paymentMethod: z.string().min(1).default('qris'),
  customerName: z.string().optional(),
  customerEmail: z.string().email().optional().or(z.literal('')),
  idempotencyKey: z.string().optional(),
});

export type CreateTokovoucherOrderDto = z.infer<typeof CreateTokovoucherOrderSchema>;

export type CreateTransactionDto = z.infer<typeof CreateTransactionSchema>;

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly supplierApi: SupplierApiService,
    @Optional() private readonly fintarService?: FintarService,
  ) {}

  private mapPaymentMethodCode(method: string): PaymentMethodCode {
    const m = method.toLowerCase();
    if (m === 'reseller_balance') return PaymentMethodCode.RESELLER_BALANCE;
    if (m === 'qris') return PaymentMethodCode.QRIS;
    if (m.startsWith('va_') || m === 'bank_transfer') return PaymentMethodCode.BANK_TRANSFER;
    if (m === 'card') return PaymentMethodCode.CREDIT_CARD;
    return PaymentMethodCode.E_WALLET;
  }

  async create(userId: string, dto: CreateTransactionDto) {
    // Pencegahan transaksi ganda (idempotency)
    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findFirst({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        return existing;
      }
    }

    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      include: { game: true },
    });
    if (!product || !product.isActive) {
      throw new NotFoundException('Produk tidak ditemukan atau tidak aktif');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User tidak ditemukan');
    }

    // Tentukan harga (reseller atau customer)
    let finalPrice = product.customerPrice;
    let resellerId: string | undefined;
    let resellerPrice: number | undefined;
    let ownerProfit = product.ownerMargin;

    if (user.role === 'RESELLER') {
      const reseller = await this.prisma.reseller.findUnique({ where: { userId } });
      if (reseller && product.resellerPrice) {
        resellerId = reseller.id;
        resellerPrice = product.resellerPrice;
        finalPrice = product.resellerPrice;
        ownerProfit = product.customerPrice - product.resellerPrice;
      }
    }

    const orderNumber = `TOP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const transaction = await this.prisma.transaction.create({
      data: {
        orderNumber,
        userId,
        gameId: dto.gameId,
        productId: dto.productId,
        userGameId: dto.userGameId,
        userServerId: dto.userServerId,
        customerPrice: finalPrice,
        resellerId,
        resellerPrice,
        ownerProfit,
        idempotencyKey: dto.idempotencyKey,
        status: TransactionStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
      },
      include: { game: true, product: true },
    });

    return transaction;
  }

  async findAll(
    userId?: string,
    role?: string,
    query?: {
      page?: string;
      limit?: string;
      search?: string;
      status?: string;
      gameId?: string;
    },
  ) {
    const where: any = {};
    if (userId) {
      where.userId = userId;
    } else if (role === 'CUSTOMER') {
      return hasPaginationParams(query)
        ? buildPaginatedResponse([], 0, 1, Number(query?.limit) || 20)
        : [];
    }
    if (query?.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query?.gameId && query.gameId !== 'ALL') {
      where.gameId = query.gameId;
    }
    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { userGameId: { contains: q, mode: 'insensitive' } },
        { user: { name: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
        { game: { name: { contains: q, mode: 'insensitive' } } },
        { product: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const include = {
      user: true,
      game: true,
      product: true,
      payments: {
        select: {
          id: true,
          method: true,
          methodDetail: true,
          status: true,
          externalReference: true,
        },
        orderBy: { createdAt: 'desc' as const },
        take: 1,
      },
    };

    if (!hasPaginationParams(query)) {
      return this.prisma.transaction.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
      });
    }

    const { page, limit, skip, take } = parsePagination(query, 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  findOne(id: string) {
    return this.prisma.transaction.findUnique({
      where: { id },
      include: { user: true, game: true, product: true, payments: true },
    });
  }

  async trackByOrderNumber(orderNumber: string) {
    const existing = await this.prisma.transaction.findFirst({
      where: { orderNumber: orderNumber.trim() },
      select: { id: true, status: true, supplierTransactionId: true },
    });
    if (!existing) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    if (existing.status === TransactionStatus.PROCESSING && existing.supplierTransactionId) {
      try {
        await this.syncSupplierStatus(existing.id);
      } catch (err: any) {
        this.logger.warn(`Auto-sync status supplier gagal untuk ${orderNumber}: ${err.message}`);
      }
    }

    const tx = await this.prisma.transaction.findFirst({
      where: { id: existing.id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        customerPrice: true,
        userGameId: true,
        userServerId: true,
        failedReason: true,
        createdAt: true,
        processedAt: true,
        game: { select: { name: true, code: true } },
        product: { select: { name: true } },
        payments: {
          select: {
            id: true,
            status: true,
            methodDetail: true,
            externalReference: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }
    return tx;
  }

  async updateStatus(id: string, status: TransactionStatus, failedReason?: string) {
    const existing = await this.prisma.transaction.findUnique({
      where: { id },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!existing) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    const isFinal =
      status === TransactionStatus.SUCCESS ||
      status === TransactionStatus.FAILED ||
      status === TransactionStatus.REFUNDED;

    // Jika refund pada transaksi RESELLER_BALANCE yang belum pernah REFUNDED, kembalikan saldo reseller
    if (
      status === TransactionStatus.REFUNDED &&
      existing.status !== TransactionStatus.REFUNDED &&
      existing.payments?.[0]?.method === PaymentMethodCode.RESELLER_BALANCE
    ) {
      const reseller = await this.prisma.reseller.findUnique({
        where: { userId: existing.userId },
      });
      if (reseller) {
        await this.prisma.$transaction([
          this.prisma.reseller.update({
            where: { id: reseller.id },
            data: { balance: { increment: existing.customerPrice } },
          }),
          this.prisma.resellerDeposit.create({
            data: {
              resellerId: reseller.id,
              amount: existing.customerPrice,
              status: 'SUCCESS',
            },
          }),
        ]);
      }
    }

    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        status,
        ...(failedReason !== undefined && { failedReason }),
        processedAt: isFinal ? new Date() : null,
      },
    });

    if (status === TransactionStatus.REFUNDED && existing.userId) {
      await this.prisma.notification.create({
        data: {
          userId: existing.userId,
          transactionId: existing.id,
          type: 'TRANSACTION',
          title: `Refund Diproses (${existing.orderNumber})`,
          message: failedReason || `Dana pesanan ${existing.orderNumber} telah direfund.`,
        },
      });
    }

    return updated;
  }

  async createTokovoucherOrder(userId: string | undefined, dto: CreateTokovoucherOrderDto) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findFirst({
        where: { idempotencyKey: dto.idempotencyKey },
        include: { game: true, product: true, payments: true },
      });
      if (existing) {
        return {
          transaction: existing,
          payment: existing.payments[0] ?? null,
          paymentGateway: {
            provider: 'FINTAR',
            status: existing.paymentStatus,
            externalReference: existing.orderNumber,
            amount: existing.customerPrice,
          },
        };
      }
    }

    let user = userId
      ? await this.prisma.user.findUnique({ where: { id: userId } })
      : null;

    if (!user) {
      user = await this.prisma.user.findUnique({
        where: { email: 'guest@hlstore.local' },
      });
      if (!user) {
        user = await this.prisma.user.create({
          data: {
            email: 'guest@hlstore.local',
            password: 'guest_account_no_login',
            name: 'Pelanggan Guest',
            role: 'CUSTOMER',
            isActive: true,
          },
        });
      }
    }

    // Cari game yang cocok di database lokal berdasarkan brand/nama
    const allGames = await this.prisma.game.findMany({ where: { isActive: true } });
    const normBrand = (dto.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const game =
      allGames.find((g) => {
        const normName = g.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const normCode = g.code.toLowerCase().replace(/[^a-z0-9]/g, '');
        return (
          normBrand &&
          (normName === normBrand || normCode === normBrand || normName.includes(normBrand) || normBrand.includes(normName))
        );
      }) || allGames[0];

    if (!game) {
      throw new NotFoundException('Belum ada game aktif di database');
    }

    // Cari atau buat record Product lokal berdasarkan kode SKU Tokovoucher
    let product = await this.prisma.product.findFirst({
      where: { supplierProductId: dto.supplierProductCode, gameId: game.id },
    });

    if (!product) {
      const nominalMatch = (dto.productName || dto.supplierProductCode).match(/\d+/);
      const nominal = nominalMatch ? parseInt(nominalMatch[0], 10) : 1;
      product = await this.prisma.product.create({
        data: {
          gameId: game.id,
          supplierProductId: dto.supplierProductCode,
          name: dto.productName || dto.supplierProductCode,
          type: 'DIAMOND',
          nominal: Number.isFinite(nominal) && nominal > 0 ? nominal : 1,
          customerPrice: dto.price,
          ownerMargin: 0,
          isActive: true,
        },
      });
    } else if (product.customerPrice !== dto.price && dto.price > 0) {
      product = await this.prisma.product.update({
        where: { id: product.id },
        data: { customerPrice: dto.price },
      });
    }

    const baseSellingPrice = dto.price > 0 ? dto.price : product.customerPrice;
    const baseCost = dto.supplierPrice && dto.supplierPrice > 0 ? dto.supplierPrice : baseSellingPrice;
    const mappedMethod = this.mapPaymentMethodCode(dto.paymentMethod);

    // Cek konfigurasi channel pembayaran (aktif/nonaktif & biaya admin)
    let channelAdminFee = 0;
    const methodKey = String(dto.paymentMethod || '').trim().toLowerCase();
    if (methodKey && mappedMethod !== PaymentMethodCode.RESELLER_BALANCE) {
      const cfgLog = await this.prisma.auditLog.findFirst({
        where: { entity: 'PaymentConfig', entityId: methodKey },
        orderBy: { createdAt: 'desc' },
      });
      if (cfgLog?.newValues) {
        const cfg: any = cfgLog.newValues;
        if (cfg.isActive === false) {
          throw new BadRequestException('Metode pembayaran yang dipilih sedang dinonaktifkan');
        }
        const flat = Math.max(0, Number(cfg.adminFee || 0));
        const pct = Math.max(0, Number(cfg.adminFeePct || 0));
        channelAdminFee = flat + Math.ceil(baseSellingPrice * (pct / 100));
      }
    }

    const finalPrice = baseSellingPrice + channelAdminFee;
    const computedProfit = Math.max(0, baseSellingPrice - baseCost);

    if (mappedMethod === PaymentMethodCode.RESELLER_BALANCE) {
      if (user.role !== 'RESELLER') {
        throw new BadRequestException('Metode Saldo Reseller hanya untuk akun Reseller');
      }
      const reseller = await this.prisma.reseller.findUnique({ where: { userId: user.id } });
      if (!reseller || !reseller.isActive || reseller.balance < finalPrice) {
        throw new BadRequestException('Saldo reseller tidak mencukupi');
      }
    }

    const orderNumber = `TOP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const transaction = await this.prisma.transaction.create({
      data: {
        orderNumber,
        userId: user.id,
        gameId: game.id,
        productId: product.id,
        userGameId: dto.userGameId,
        userServerId: dto.userServerId,
        customerPrice: finalPrice,
        ownerProfit: computedProfit || product.ownerMargin,
        idempotencyKey: dto.idempotencyKey,
        status: TransactionStatus.PAYMENT_PENDING,
        paymentStatus: PaymentStatus.PENDING,
      },
      include: { game: true, product: true },
    });

    const payment = await this.prisma.payment.create({
      data: {
        transactionId: transaction.id,
        method: mappedMethod,
        methodDetail:
          mappedMethod === PaymentMethodCode.RESELLER_BALANCE
            ? 'Saldo Reseller'
            : `FINTAR - ${dto.paymentMethod}`,
        amount: finalPrice,
        externalReference: orderNumber,
        status: PaymentStatus.PENDING,
      },
    });

    // Jika reseller membayar dengan saldo deposit, potong saldo secara atomik & proses ke Tokovoucher
    if (user.role === 'RESELLER' && mappedMethod === PaymentMethodCode.RESELLER_BALANCE) {
      const deducted = await this.prisma.reseller.updateMany({
        where: { userId: user.id, isActive: true, balance: { gte: finalPrice } },
        data: { balance: { decrement: finalPrice } },
      });
      if (deducted.count === 0) {
        await this.prisma.transaction.update({
          where: { id: transaction.id },
          data: { status: TransactionStatus.FAILED, failedReason: 'Saldo reseller tidak mencukupi' },
        });
        throw new BadRequestException('Saldo reseller tidak mencukupi');
      }
      const processedTx = await this.processPayment(transaction.id, payment.id);
      return {
        transaction: processedTx,
        payment: { ...payment, status: PaymentStatus.SUCCESS },
        paymentGateway: {
          provider: 'RESELLER_BALANCE',
          status: 'PAID',
          externalReference: orderNumber,
          amount: finalPrice,
        },
      };
    }

    // Buat permintaan pembayaran ke Fintar (Direct API atau Fintar Checkout)
    if (this.fintarService) {
      const isCheckout = dto.paymentMethod.toLowerCase() === 'checkout';
      const fintarRes = await this.fintarService.createTransaction({
        externalId: orderNumber,
        amount: finalPrice,
        itemName: dto.productName || dto.supplierProductCode,
        paymentMethods: isCheckout ? undefined : [dto.paymentMethod.toLowerCase()],
        customer: {
          name: dto.customerName?.trim() || user.name || 'Pelanggan Guest',
          email: dto.customerEmail?.trim() || user.email,
        },
        idempotencyKey: dto.idempotencyKey || orderNumber,
      });

      const updatedPayment = await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          externalReference: fintarRes?.id || orderNumber,
          callbackPayload: fintarRes,
        },
      });

      return {
        transaction,
        payment: updatedPayment,
        paymentGateway: {
          provider: 'FINTAR',
          paymentRequestId: fintarRes?.id,
          status: fintarRes?.status || 'pending',
          paymentMethod: fintarRes?.payment_method || dto.paymentMethod,
          payment: fintarRes?.payment ?? null,
          checkoutUrl: fintarRes?.checkout_url || fintarRes?.payment?.redirect_url || null,
          instructions: fintarRes?.instructions ?? null,
          expiresAt: fintarRes?.expires_at ?? null,
          externalReference: orderNumber,
          amount: finalPrice,
        },
      };
    }

    return {
      transaction,
      payment,
      paymentGateway: {
        provider: 'FINTAR',
        status: 'AWAITING_PAYMENT',
        externalReference: orderNumber,
        amount: finalPrice,
      },
    };
  }

  async syncSupplierStatus(transactionId: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    const check = await this.supplierApi.checkTransactionStatus?.('TOKOVOUCHER', tx.orderNumber);
    if (!check) {
      return this.findOne(transactionId);
    }

    const nextStatus =
      check.status === 'SUCCESS'
        ? TransactionStatus.SUCCESS
        : check.status === 'PENDING'
          ? TransactionStatus.PROCESSING
          : TransactionStatus.FAILED;

    await this.prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: nextStatus,
        supplierTransactionId: check.rawResponse?.trx_id || tx.supplierTransactionId,
        supplierResponse: check.rawResponse,
        failedReason:
          nextStatus === TransactionStatus.FAILED
            ? check.rawResponse?.sn || check.rawResponse?.message || 'Supplier gagal memproses'
            : null,
        processedAt: nextStatus === TransactionStatus.PROCESSING ? null : new Date(),
      },
    });

    return this.findOne(transactionId);
  }

  async confirmPaymentAndProcess(transactionId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { transactionId },
      orderBy: { createdAt: 'desc' },
    });
    if (!payment) {
      throw new NotFoundException('Pembayaran untuk transaksi ini tidak ditemukan');
    }
    return this.processPayment(transactionId, payment.id);
  }

  async processPayment(transactionId: string, paymentId: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: true, game: true },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    // Verifikasi pembayaran sebelum diproses ke supplier
    await this.prisma.payment.update({
      where: { id: paymentId },
      data: { status: PaymentStatus.SUCCESS, verifiedAt: new Date() },
    });

    await this.prisma.transaction.update({
      where: { id: transactionId },
      data: { paymentStatus: PaymentStatus.SUCCESS, status: TransactionStatus.PROCESSING },
    });

    // Jika sudah pernah dikirim ke supplier, cek status terakhir di Tokovoucher dulu
    if (tx.supplierTransactionId) {
      try {
        const existingCheck = await this.supplierApi.checkTransactionStatus?.('TOKOVOUCHER', tx.orderNumber);
        if (existingCheck && (existingCheck.status === 'SUCCESS' || existingCheck.status === 'PENDING')) {
          const nextStatus =
            existingCheck.status === 'SUCCESS'
              ? TransactionStatus.SUCCESS
              : TransactionStatus.PROCESSING;
          await this.prisma.transaction.update({
            where: { id: transactionId },
            data: {
              status: nextStatus,
              supplierTransactionId: existingCheck.rawResponse?.trx_id || tx.supplierTransactionId,
              supplierResponse: existingCheck.rawResponse,
              failedReason: null,
              processedAt: nextStatus === TransactionStatus.SUCCESS ? new Date() : null,
            },
          });
          return this.findOne(transactionId);
        }
      } catch (err: any) {
        this.logger.warn(`Cek status supplier sebelum retry gagal: ${err.message}`);
      }
    }

    // Kirim ke supplier API (Tokovoucher)
    try {
      const game = tx.game ?? (await this.prisma.game.findUnique({ where: { id: tx.gameId } }));
      const supplierCode = game?.code?.toString().replace('_', '') || 'ML';
      const supplierProductCode = tx.product?.supplierProductId || tx.productId;

      const result = await this.supplierApi.topUp({
        supplierCode,
        userGameId: tx.userGameId,
        userServerId: tx.userServerId ?? undefined,
        productId: supplierProductCode,
        amount: tx.customerPrice,
        idempotencyKey: tx.orderNumber,
      });

      const nextStatus =
        result.status === 'SUCCESS'
          ? TransactionStatus.SUCCESS
          : result.status === 'PENDING'
            ? TransactionStatus.PROCESSING
            : TransactionStatus.FAILED;

      await this.prisma.transaction.update({
        where: { id: transactionId },
        data: {
          status: nextStatus,
          supplierTransactionId: result.supplierTransactionId,
          supplierResponse: result.rawResponse,
          failedReason:
            result.status === 'FAILED'
              ? result.rawResponse?.sn || result.rawResponse?.message || 'Supplier gagal memproses'
              : null,
          processedAt: nextStatus === TransactionStatus.PROCESSING ? null : new Date(),
        },
      });

      await this.prisma.notification.create({
        data: {
          userId: tx.userId,
          transactionId: tx.id,
          type: 'TRANSACTION',
          title:
            nextStatus === TransactionStatus.SUCCESS
              ? 'Top-Up Berhasil'
              : nextStatus === TransactionStatus.PROCESSING
                ? 'Top-Up Sedang Diproses'
                : 'Top-Up Gagal',
          message: `Pesanan ${tx.orderNumber} berstatus ${nextStatus}.`,
        },
      });
    } catch (err: any) {
      this.logger.error(err);
      await this.prisma.transaction.update({
        where: { id: transactionId },
        data: {
          status: TransactionStatus.FAILED,
          failedReason: err.message || 'Error memproses ke supplier',
          processedAt: new Date(),
        },
      });
      await this.prisma.notification.create({
        data: {
          userId: tx.userId,
          transactionId: tx.id,
          type: 'TRANSACTION',
          title: 'Top-Up Gagal',
          message: `Pesanan ${tx.orderNumber} gagal diproses: ${err.message || 'Supplier error'}`,
        },
      });
    }

    return this.findOne(transactionId);
  }
}
