import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import * as https from 'https';
import { EncryptionService } from './encryption.util';

@Injectable()
export class SupplierApiService {
  private readonly logger = new Logger(SupplierApiService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly encryptionService: EncryptionService,
  ) {}

  private getTokovoucherConfig() {
    const memberCode = this.configService.get<string>('TOKOVOUCHER_MEMBER_CODE');
    const secretKey = this.configService.get<string>('TOKOVOUCHER_SECRET_KEY');
    const baseUrl = this.configService.get<string>(
      'TOKOVOUCHER_BASE_URL',
      'https://api.tokovoucher.net',
    );
    const defaultSignature = this.configService.get<string>('TOKOVOUCHER_DEFAULT_SIGNATURE');

    if (!memberCode || !secretKey) return null;
    return { memberCode, secretKey, baseUrl, defaultSignature };
  }

  private getSupplierConfig(supplierCode: string) {
    const apiKey = this.configService.get<string>(`SUPPLIER_${supplierCode}_API_KEY`);
    const apiSecret = this.configService.get<string>(`SUPPLIER_${supplierCode}_API_SECRET`);
    const baseUrl = this.configService.get<string>(`SUPPLIER_${supplierCode}_BASE_URL`);

    if (!apiKey || !baseUrl) {
      throw new NotFoundException(`Supplier config not found for ${supplierCode}`);
    }

    return {
      apiKey: this.encryptionService.decrypt(apiKey),
      apiSecret: apiSecret ? this.encryptionService.decrypt(apiSecret) : undefined,
      baseUrl,
    };
  }

  private requestJson(
    method: 'GET' | 'POST',
    fullUrl: string,
    body?: unknown,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const url = new URL(fullUrl);
      const payload = body ? JSON.stringify(body) : undefined;
      const req = https.request(
        {
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method,
          headers: {
            Accept: 'application/json',
            ...(payload
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(payload),
                }
              : {}),
          },
          timeout: 15000,
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            try {
              resolve(JSON.parse(data));
            } catch {
              reject(new Error(`Invalid JSON from supplier: ${data.slice(0, 200)}`));
            }
          });
        },
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Supplier API timeout'));
      });
      if (payload) req.write(payload);
      req.end();
    });
  }

  async checkBalance(supplierCode: string): Promise<{ balance: number; currency: string }> {
    const tv = this.getTokovoucherConfig();
    if (tv) {
      const signature =
        tv.defaultSignature ||
        createHash('md5').update(`${tv.memberCode}:${tv.secretKey}`).digest('hex');
      const res = await this.requestJson(
        'GET',
        `${tv.baseUrl}/member?member_code=${encodeURIComponent(tv.memberCode)}&signature=${encodeURIComponent(signature)}`,
      );
      const saldo = Number(res?.data?.saldo ?? res?.saldo ?? 0);
      return { balance: Number.isFinite(saldo) ? saldo : 0, currency: 'IDR' };
    }

    this.getSupplierConfig(supplierCode);
    this.logger.log(`Checking balance for supplier ${supplierCode}`);
    return { balance: 0, currency: 'IDR' };
  }

  async topUp(payload: {
    supplierCode: string;
    userGameId: string;
    userServerId?: string;
    productId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<{
    supplierTransactionId: string;
    status: 'SUCCESS' | 'FAILED' | 'PENDING';
    rawResponse: any;
  }> {
    const tv = this.getTokovoucherConfig();
    if (tv) {
      const signature = createHash('md5')
        .update(`${tv.memberCode}:${tv.secretKey}:${payload.idempotencyKey}`)
        .digest('hex');
      this.logger.log(`Top-up via Tokovoucher for ${payload.userGameId} (${payload.productId})`);

      const raw = await this.requestJson('POST', `${tv.baseUrl}/v1/transaksi`, {
        ref_id: payload.idempotencyKey,
        produk: payload.productId,
        tujuan: payload.userGameId,
        server_id: payload.userServerId || '',
        member_code: tv.memberCode,
        signature,
      });

      const tvStatus = String(raw?.status || '').toLowerCase();
      const status: 'SUCCESS' | 'FAILED' | 'PENDING' =
        tvStatus === 'sukses'
          ? 'SUCCESS'
          : tvStatus === 'pending'
            ? 'PENDING'
            : 'FAILED';

      return {
        supplierTransactionId: raw?.trx_id || payload.idempotencyKey,
        status,
        rawResponse: raw,
      };
    }

    this.getSupplierConfig(payload.supplierCode);
    this.logger.log(`Top-up request to ${payload.supplierCode} for ${payload.userGameId}`);

    return {
      supplierTransactionId: `SUP-${Date.now()}`,
      status: 'SUCCESS',
      rawResponse: { message: 'placeholder success' },
    };
  }

  async checkTransactionStatus(supplierCode: string, supplierTransactionId: string): Promise<{
    status: 'SUCCESS' | 'FAILED' | 'PENDING';
    rawResponse: any;
  }> {
    const tv = this.getTokovoucherConfig();
    if (tv) {
      const signature = createHash('md5')
        .update(`${tv.memberCode}:${tv.secretKey}:${supplierTransactionId}`)
        .digest('hex');
      const raw = await this.requestJson(
        'GET',
        `${tv.baseUrl}/v1/transaksi/status?ref_id=${encodeURIComponent(supplierTransactionId)}&member_code=${encodeURIComponent(tv.memberCode)}&signature=${encodeURIComponent(signature)}`,
      );
      const tvStatus = String(raw?.status || '').toLowerCase();
      const status: 'SUCCESS' | 'FAILED' | 'PENDING' =
        tvStatus === 'sukses'
          ? 'SUCCESS'
          : tvStatus === 'pending'
            ? 'PENDING'
            : 'FAILED';
      return { status, rawResponse: raw };
    }

    this.logger.log(`Checking status ${supplierTransactionId} from ${supplierCode}`);
    return { status: 'SUCCESS', rawResponse: {} };
  }
}
