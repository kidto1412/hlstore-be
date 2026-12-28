import {
  Injectable,
  Logger,
  BadGatewayException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import * as https from 'https';
import { IncomingMessage } from 'http';

export interface CreateFintarTransactionInput {
  externalId: string;
  amount: number;
  itemName: string;
  paymentMethods?: string[];
  customer: {
    name: string;
    email: string;
  };
  idempotencyKey?: string;
}

@Injectable()
export class FintarService {
  private readonly logger = new Logger(FintarService.name);

  constructor(private readonly configService: ConfigService) {}

  private get apiKey(): string {
    return this.configService.get<string>('FINTAR_API_KEY', '');
  }

  private get baseUrl(): string {
    return this.configService.get<string>(
      'FINTAR_BASE_URL',
      'https://api.fintar.id/v1',
    );
  }

  private get webhookSecret(): string {
    return this.configService.get<string>('FINTAR_WEBHOOK_SECRET', '');
  }

  async getPaymentMethods() {
    return this.request('GET', '/payment_methods');
  }

  async createTransaction(input: CreateFintarTransactionInput) {
    const body: Record<string, any> = {
      order_items: [
        {
          name: input.itemName,
          price: input.amount,
          quantity: 1,
        },
      ],
      external_id: input.externalId,
      customer: input.customer,
    };

    if (input.paymentMethods && input.paymentMethods.length > 0) {
      body.payment_methods = input.paymentMethods;
    }

    return this.request('POST', '/transactions', body, {
      ...(input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : {}),
    });
  }

  async getTransaction(paymentRequestId: string) {
    return this.request('GET', `/transactions/${encodeURIComponent(paymentRequestId)}`);
  }

  /**
   * Verifikasi header Fintar-Signature-V1: t=<unix>,v1=<hex>
   * v1 = HMAC-SHA256(webhookSecret, `${t}.${rawBody}`)
   */
  verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
    if (!this.webhookSecret) {
      return true;
    }
    if (!signatureHeader) {
      throw new UnauthorizedException('Header Fintar-Signature-V1 tidak ditemukan');
    }

    const parts = Object.fromEntries(
      signatureHeader.split(',').map((p) => {
        const [k, ...v] = p.trim().split('=');
        return [k, v.join('=')];
      }),
    );

    const timestamp = parts['t'];
    const v1 = parts['v1'];
    if (!timestamp || !v1) {
      throw new UnauthorizedException('Format Fintar-Signature-V1 tidak valid');
    }

    const expected = createHmac('sha256', this.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(v1, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Signature webhook Fintar tidak valid');
    }
    return true;
  }

  private request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<any> {
    if (!this.apiKey) {
      throw new BadGatewayException('FINTAR_API_KEY belum dikonfigurasi');
    }

    return new Promise((resolve, reject) => {
      const url = new URL(`${this.baseUrl}${path}`);
      const payload = body ? JSON.stringify(body) : undefined;

      const req = https.request(
        {
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method,
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
            ...(payload
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(payload),
                }
              : {}),
            ...(extraHeaders || {}),
          },
          timeout: 15000,
        },
        (res: IncomingMessage) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              if ((res.statusCode || 500) >= 400) {
                this.logger.warn(`Fintar ${method} ${path} -> ${res.statusCode}: ${data.slice(0, 300)}`);
                reject(
                  new BadGatewayException(
                    parsed?.message || parsed?.error?.message || `Fintar error (${res.statusCode})`,
                  ),
                );
                return;
              }
              resolve(parsed);
            } catch {
              reject(
                new BadGatewayException(
                  `Invalid JSON response from Fintar (${res.statusCode}): ${data.slice(0, 200)}`,
                ),
              );
            }
          });
        },
      );

      req.on('error', (err) => reject(new BadGatewayException(err.message)));
      req.on('timeout', () => {
        req.destroy();
        reject(new BadGatewayException('Fintar API request timeout'));
      });
      if (payload) req.write(payload);
      req.end();
    });
  }
}
