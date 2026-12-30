import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { PaymentStatus, TransactionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FintarService } from '../fintar/fintar.service';
import { TransactionsService } from './transactions.service';

@Injectable()
export class TransactionWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TransactionWorkerService.name);
  private intervalHandle: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly transactionsService: TransactionsService,
    @Optional() private readonly fintarService?: FintarService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    this.intervalHandle = setInterval(() => {
      void this.runTick();
    }, 60_000);
    this.intervalHandle.unref?.();
    this.logger.log('Transaction background worker aktif (interval 60 detik)');
  }

  onModuleDestroy() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  async runTick() {
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

      // 1. Cek order PAYMENT_PENDING ke Fintar
      if (this.fintarService) {
        const pendingTxs = await this.prisma.transaction.findMany({
          where: {
            status: TransactionStatus.PAYMENT_PENDING,
            paymentStatus: PaymentStatus.PENDING,
            createdAt: { gte: since24h },
          },
          include: {
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
          take: 20,
          orderBy: { createdAt: 'asc' },
        });

        for (const tx of pendingTxs) {
          const payment = tx.payments[0];
          if (!payment?.externalReference || payment.method === 'RESELLER_BALANCE') {
            continue;
          }
          try {
            const fintarTx = await this.fintarService.getTransaction(payment.externalReference);
            const status = String(fintarTx?.status || '').toLowerCase();
            if (status === 'succeeded' || status === 'paid') {
              await this.transactionsService.processPayment(tx.id, payment.id);
              this.logger.log(`Worker memproses order lunas ${tx.orderNumber}`);
            } else if (status === 'expired' || status === 'failed') {
              const nextPayStatus = status === 'expired' ? PaymentStatus.EXPIRED : PaymentStatus.FAILED;
              await this.prisma.payment.update({
                where: { id: payment.id },
                data: { status: nextPayStatus, callbackPayload: fintarTx },
              });
              await this.prisma.transaction.update({
                where: { id: tx.id },
                data: {
                  paymentStatus: nextPayStatus,
                  status: TransactionStatus.FAILED,
                  failedReason: `Pembayaran ${status} di payment gateway`,
                  processedAt: new Date(),
                },
              });
            }
          } catch (err: any) {
            this.logger.warn(`Worker cek Fintar gagal untuk ${tx.orderNumber}: ${err.message}`);
          }
        }
      }

      // 2. Sinkronkan order PROCESSING ke Tokovoucher (/v1/transaksi/status)
      const processingTxs = await this.prisma.transaction.findMany({
        where: {
          status: TransactionStatus.PROCESSING,
          supplierTransactionId: { not: null },
          createdAt: { gte: since24h },
        },
        take: 20,
        orderBy: { createdAt: 'asc' },
      });

      for (const tx of processingTxs) {
        try {
          await this.transactionsService.syncSupplierStatus(tx.id);
        } catch (err: any) {
          this.logger.warn(`Worker sync Tokovoucher gagal untuk ${tx.orderNumber}: ${err.message}`);
        }
      }
    } catch (err: any) {
      this.logger.error(`Transaction worker error: ${err.message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
