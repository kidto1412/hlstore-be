import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FintarService } from '../fintar/fintar.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ResellersService } from '../resellers/resellers.service';
import { PaymentStatus } from '@prisma/client';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fintarService: FintarService,
    private readonly transactionsService: TransactionsService,
    private readonly resellersService: ResellersService,
  ) {}

  async findAll(
    transactionId?: string,
    query?: { page?: string; limit?: string; status?: string },
  ) {
    const where: any = {};
    if (transactionId) where.transactionId = transactionId;
    if (query?.status && query.status !== 'ALL') where.status = query.status;

    const include = { transaction: true, verifier: true };
    if (!hasPaginationParams(query)) {
      return this.prisma.payment.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
      });
    }

    const { page, limit, skip, take } = parsePagination(query, 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, page, limit);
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

  async syncFintarStatus(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { transaction: true },
    });
    if (!payment) {
      throw new NotFoundException('Pembayaran tidak ditemukan');
    }
    if (!payment.externalReference) {
      return { payment, transaction: payment.transaction };
    }

    if (payment.status === PaymentStatus.SUCCESS) {
      return { payment, transaction: payment.transaction };
    }

    const fintarTx = await this.fintarService.getTransaction(payment.externalReference);
    const status = String(fintarTx?.status || '').toLowerCase();

    if (status === 'succeeded' || status === 'paid') {
      const processedTx = await this.transactionsService.processPayment(
        payment.transactionId,
        payment.id,
      );
      return {
        fintarStatus: status,
        payment: { ...payment, status: PaymentStatus.SUCCESS },
        transaction: processedTx,
      };
    }

    if (status === 'expired' || status === 'failed') {
      const nextStatus = status === 'expired' ? PaymentStatus.EXPIRED : PaymentStatus.FAILED;
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: nextStatus, callbackPayload: fintarTx },
      });
    }

    return {
      fintarStatus: status,
      payment,
      transaction: payment.transaction,
    };
  }

  async webhook(payload: any, rawBody?: string, fintarSignature?: string) {
    if (fintarSignature || rawBody) {
      this.fintarService.verifyWebhookSignature(
        rawBody || JSON.stringify(payload),
        fintarSignature,
      );
    }

    // Format webhook resmi Fintar: { id, type, data: { payment_request_id, external_id, status } }
    const eventType = String(payload?.type || '').toLowerCase();
    const data = payload?.data || payload;
    const paymentRequestId = data?.payment_request_id || data?.id;
    const externalId = data?.external_id || payload?.externalReference;
    const dataStatus = String(data?.status || payload?.status || '').toLowerCase();

    const payment = await this.prisma.payment.findFirst({
      where: {
        OR: [
          ...(paymentRequestId ? [{ externalReference: String(paymentRequestId) }] : []),
          ...(externalId ? [{ externalReference: String(externalId) }] : []),
          ...(externalId ? [{ transaction: { orderNumber: String(externalId) } }] : []),
        ],
      },
    });

    if (!payment) {
      const depositHandled = await this.resellersService.completeDepositByFintar(
        paymentRequestId,
        externalId,
        eventType,
        dataStatus,
      );
      if (depositHandled) {
        return depositHandled;
      }
      throw new NotFoundException('Pembayaran tidak ditemukan');
    }

    // Idempotency: jika sudah SUCCESS, abaikan retry
    if (payment.status === PaymentStatus.SUCCESS) {
      return { received: true, idempotent: true, status: PaymentStatus.SUCCESS };
    }

    if (
      eventType === 'payment.paid' ||
      dataStatus === 'succeeded' ||
      dataStatus === 'paid' ||
      dataStatus === 'success'
    ) {
      // Atomic claim agar callback ganda di milidetik yang sama tidak memicu processPayment 2x
      const claimed = await this.prisma.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.SUCCESS } },
        data: {
          status: PaymentStatus.SUCCESS,
          verifiedAt: new Date(),
          callbackPayload: payload,
        },
      });
      if (claimed.count === 0) {
        return { received: true, idempotent: true, status: PaymentStatus.SUCCESS };
      }
      const processedTx = await this.transactionsService.processPayment(
        payment.transactionId,
        payment.id,
      );
      this.logger.log(`Fintar payment.paid diproses untuk transaksi ${payment.transactionId}`);
      return { received: true, status: PaymentStatus.SUCCESS, transaction: processedTx };
    }

    const nextStatus =
      eventType === 'payment.expired' || dataStatus === 'expired'
        ? PaymentStatus.EXPIRED
        : PaymentStatus.FAILED;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: nextStatus,
        callbackPayload: payload,
      },
    });

    return { received: true, status: nextStatus };
  }
}
