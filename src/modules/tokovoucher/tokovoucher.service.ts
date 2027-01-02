import { Injectable, Logger, BadGatewayException, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TransactionStatus } from '@prisma/client';
import { createHash } from 'crypto';
import * as https from 'https';
import { IncomingMessage } from 'http';
import { PrismaService } from '../prisma/prisma.service';
import { TokovoucherTransaksiDto, TokovoucherDepositDto } from './dto/tokovoucher.dto';

interface CacheEntry {
  data: any;
  expiry: number;
}

@Injectable()
export class TokovoucherService {
  private readonly logger = new Logger(TokovoucherService.name);

  // Cache TTL 5 menit untuk list produk penuh agar tidak membebani API
  private readonly CACHE_TTL_MS = 5 * 60 * 1000;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private get memberCode(): string {
    return this.configService.get<string>('TOKOVOUCHER_MEMBER_CODE', '');
  }

  private get secretKey(): string {
    return this.configService.get<string>('TOKOVOUCHER_SECRET_KEY', '');
  }

  private get baseUrl(): string {
    return this.configService.get<string>(
      'TOKOVOUCHER_BASE_URL',
      'https://api.tokovoucher.net',
    );
  }

  /**
   * Signature default untuk endpoint informasi/katalog (member, list produk, kategori, operator, jenis).
   * Menggunakan TOKOVOUCHER_DEFAULT_SIGNATURE jika diset, atau fallback md5(MEMBER_CODE:SECRET_KEY).
   */
  private getDefaultSignature(): string {
    const configured = this.configService.get<string>('TOKOVOUCHER_DEFAULT_SIGNATURE', '');
    if (configured) return configured;
    return createHash('md5')
      .update(`${this.memberCode}:${this.secretKey}`)
      .digest('hex');
  }

  /**
   * Signature transaksi & cek status per docs.tokovoucher.net:
   * md5(MEMBER_CODE:SECRET_KEY:REF_ID)
   */
  private generateTransactionSignature(refId: string): string {
    const raw = `${this.memberCode}:${this.secretKey}:${refId}`;
    return createHash('md5').update(raw).digest('hex');
  }

  /**
   * Cek saldo & informasi member:
   * GET https://api.tokovoucher.net/member?member_code=...&signature=...
   */
  async getMemberInfo() {
    return this.getFromTokovoucher('/member', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
    });
  }

  /**
   * Buat tiket deposit saldo supplier Tokovoucher (docs.tokovoucher.net):
   * GET https://api.tokovoucher.net/v1/deposit?member_code=...&secret=...&nominal=...&kode=...
   */
  async createDeposit(dto: TokovoucherDepositDto) {
    if (!this.memberCode || !this.secretKey) {
      throw new BadGatewayException(
        'Konfigurasi Tokovoucher (TOKOVOUCHER_MEMBER_CODE / TOKOVOUCHER_SECRET_KEY) belum diset',
      );
    }

    const res = await this.getFromTokovoucher('/v1/deposit', {
      member_code: this.memberCode,
      secret: this.secretKey,
      nominal: String(dto.nominal),
      kode: dto.kode.trim(),
    });

    if (res?.status === 0 || !res?.data) {
      throw new BadGatewayException(
        res?.error_msg || res?.message || 'Gagal membuat tiket deposit Tokovoucher',
      );
    }

    return res;
  }

  /**
   * List Produk Full (docs.tokovoucher.net/produk):
   * GET https://api.tokovoucher.net/member/produk/full?member_code=...&signature=...
   */
  async getFullProductList() {
    const cacheKey = 'produk_full';
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiry > now) {
      this.logger.log('Cache HIT: tokovoucher produk_full');
      return {
        status: true,
        message: 'Data produk Tokovoucher (cache)',
        data: cached.data,
        cached: true,
      };
    }

    const response = await this.getFromTokovoucher('/member/produk/full', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
    });

    if (response?.status === 1 && Array.isArray(response?.data)) {
      this.cache.set(cacheKey, {
        data: response,
        expiry: now + this.CACHE_TTL_MS,
      });
    }

    return {
      status: response?.status === 1,
      message: response?.message || response?.error_msg || 'Berhasil mengambil daftar produk Tokovoucher',
      data: response,
      cached: false,
    };
  }

  /**
   * List Produk Spesifik Berdasarkan Kode/Prefix (docs.tokovoucher.net/produk):
   * GET https://api.tokovoucher.net/produk/code?member_code=...&signature=...&kode=...
   */
  async getProductByCode(kode: string) {
    const response = await this.getFromTokovoucher('/produk/code', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
      kode,
    });

    return {
      status: response?.status === 1,
      message: response?.message || response?.error_msg || 'Berhasil mengambil produk berdasarkan kode',
      data: response,
    };
  }

  /**
   * List Kategori Produk:
   * GET https://api.tokovoucher.net/member/produk/category/list
   */
  async getCategories() {
    return this.getFromTokovoucher('/member/produk/category/list', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
    });
  }

  /**
   * List Operator Produk berdasarkan ID Kategori:
   * GET https://api.tokovoucher.net/member/produk/operator/list
   */
  async getOperators(categoryId: string) {
    return this.getFromTokovoucher('/member/produk/operator/list', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
      id: categoryId,
    });
  }

  /**
   * List Jenis Produk berdasarkan ID Operator:
   * GET https://api.tokovoucher.net/member/produk/jenis/list
   */
  async getJenis(operatorId: string) {
    return this.getFromTokovoucher('/member/produk/jenis/list', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
      id: operatorId,
    });
  }

  /**
   * List Produk berdasarkan ID Jenis:
   * GET https://api.tokovoucher.net/member/produk/list
   */
  async getProductsByJenis(idJenis: string) {
    return this.getFromTokovoucher('/member/produk/list', {
      member_code: this.memberCode,
      signature: this.getDefaultSignature(),
      id_jenis: idJenis,
    });
  }

  /**
   * Create Transaksi Top-Up:
   * POST https://api.tokovoucher.net/v1/transaksi
   */
  async createTransaction(dto: TokovoucherTransaksiDto) {
    const signature = this.generateTransactionSignature(dto.ref_id);
    const payload = {
      ref_id: dto.ref_id,
      produk: dto.produk,
      tujuan: dto.tujuan,
      server_id: dto.server_id || '',
      member_code: this.memberCode,
      signature,
    };

    return this.postToTokovoucher('/v1/transaksi', payload);
  }

  /**
   * Cek Status Transaksi:
   * GET https://api.tokovoucher.net/v1/transaksi/status?ref_id=...&member_code=...&signature=...
   */
  async checkTransactionStatus(refId: string) {
    const signature = this.generateTransactionSignature(refId);
    return this.getFromTokovoucher('/v1/transaksi/status', {
      ref_id: refId,
      member_code: this.memberCode,
      signature,
    });
  }

  /**
   * Webhook callback dari Tokovoucher (docs.tokovoucher.net).
   * Header: X-TokoVoucher-Authorization = md5(MEMBER_CODE:SECRET_KEY:REF_ID)
   */
  async handleWebhook(payload: any, authHeader?: string) {
    const refId = payload?.ref_id;
    if (!refId) {
      throw new NotFoundException('ref_id tidak ditemukan di payload webhook');
    }

    const expectedSig = this.generateTransactionSignature(String(refId));
    if (authHeader && authHeader.toLowerCase() !== expectedSig.toLowerCase()) {
      throw new UnauthorizedException('X-TokoVoucher-Authorization tidak valid');
    }

    const tx = await this.prisma.transaction.findFirst({
      where: { orderNumber: String(refId) },
    });
    if (!tx) {
      throw new NotFoundException(`Transaksi ${refId} tidak ditemukan`);
    }

    // Idempotency: jika sudah SUCCESS atau FAILED, abaikan retry
    if (
      tx.status === TransactionStatus.SUCCESS ||
      tx.status === TransactionStatus.FAILED
    ) {
      return { ok: true, status: tx.status, idempotent: true };
    }

    const rawStatus = String(payload?.status || '').toLowerCase();
    const nextStatus =
      rawStatus === 'sukses'
        ? TransactionStatus.SUCCESS
        : rawStatus === 'pending'
          ? TransactionStatus.PROCESSING
          : TransactionStatus.FAILED;

    await this.prisma.transaction.update({
      where: { id: tx.id },
      data: {
        status: nextStatus,
        supplierTransactionId: payload?.trx_id || tx.supplierTransactionId,
        supplierResponse: payload,
        failedReason:
          nextStatus === TransactionStatus.FAILED
            ? payload?.sn || payload?.message || 'Transaksi gagal di Tokovoucher'
            : null,
        processedAt: nextStatus === TransactionStatus.PROCESSING ? null : new Date(),
      },
    });

    return { ok: true, status: nextStatus };
  }

  private getFromTokovoucher(
    path: string,
    query: Record<string, string>,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const url = new URL(`${this.baseUrl}${path}`);
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) {
          url.searchParams.set(k, v);
        }
      }

      const options: https.RequestOptions = {
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        timeout: 15000,
      };

      const req = https.request(options, (res: IncomingMessage) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed);
          } catch {
            reject(
              new BadGatewayException(
                `Invalid JSON response from Tokovoucher (${res.statusCode}): ${data.slice(0, 200)}`,
              ),
            );
          }
        });
      });

      req.on('error', (err) => reject(new BadGatewayException(err.message)));
      req.on('timeout', () => {
        req.destroy();
        reject(new BadGatewayException('Tokovoucher API request timeout'));
      });
      req.end();
    });
  }

  private postToTokovoucher(path: string, body: unknown): Promise<any> {
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify(body);
      const url = new URL(`${this.baseUrl}${path}`);

      const options: https.RequestOptions = {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        timeout: 15000,
      };

      const req = https.request(options, (res: IncomingMessage) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed);
          } catch {
            reject(
              new BadGatewayException(
                `Invalid JSON response from Tokovoucher (${res.statusCode}): ${data.slice(0, 200)}`,
              ),
            );
          }
        });
      });

      req.on('error', (err) => reject(new BadGatewayException(err.message)));
      req.on('timeout', () => {
        req.destroy();
        reject(new BadGatewayException('Tokovoucher API request timeout'));
      });
      req.write(payload);
      req.end();
    });
  }
}
