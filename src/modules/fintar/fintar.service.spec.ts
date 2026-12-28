import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { FintarService } from './fintar.service';

const API_KEY = 'ft_live_test_key';
const WEBHOOK_SECRET = 'whsec_test_12345';

const mockConfigService = {
  get: jest.fn((key: string, defaultValue = '') => {
    const map: Record<string, string> = {
      FINTAR_API_KEY: API_KEY,
      FINTAR_BASE_URL: 'https://api.fintar.id/v1',
      FINTAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
    };
    return map[key] ?? defaultValue;
  }),
};

describe('FintarService (unit)', () => {
  let service: FintarService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FintarService,
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<FintarService>(FintarService);
  });

  it('should call POST /transactions with Bearer token and Idempotency-Key', async () => {
    const reqSpy = jest.spyOn(service as any, 'request').mockResolvedValue({
      id: 'payreq_123',
      status: 'pending',
      payment_method: 'qris',
      payment: { type: 'qr', qr_string: '00020101...' },
    });

    const res = await service.createTransaction({
      externalId: 'TOP-261228-001',
      amount: 15000,
      itemName: 'ML 86 Diamonds',
      paymentMethods: ['qris'],
      customer: { name: 'Rizky', email: 'rizky@example.com' },
      idempotencyKey: 'TOP-261228-001',
    });

    expect(reqSpy).toHaveBeenCalledWith(
      'POST',
      '/transactions',
      {
        order_items: [{ name: 'ML 86 Diamonds', price: 15000, quantity: 1 }],
        external_id: 'TOP-261228-001',
        customer: { name: 'Rizky', email: 'rizky@example.com' },
        payment_methods: ['qris'],
      },
      { 'Idempotency-Key': 'TOP-261228-001' },
    );
    expect(res.id).toBe('payreq_123');
  });

  it('should verify valid Fintar-Signature-V1 and reject invalid signature', () => {
    const rawBody = JSON.stringify({ id: 'evt_1', type: 'payment.paid' });
    const ts = '1766880000';
    const v1 = createHmac('sha256', WEBHOOK_SECRET)
      .update(`${ts}.${rawBody}`)
      .digest('hex');

    expect(service.verifyWebhookSignature(rawBody, `t=${ts},v1=${v1}`)).toBe(true);
    expect(() =>
      service.verifyWebhookSignature(rawBody, `t=${ts},v1=${'0'.repeat(64)}`),
    ).toThrow(UnauthorizedException);
  });
});
