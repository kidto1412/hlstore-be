import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { TransactionStatus } from '@prisma/client';
import { createHash } from 'crypto';
import { TokovoucherService } from './tokovoucher.service';
import { PrismaService } from '../prisma/prisma.service';

const MEMBER_CODE = 'M261223NANO7549HH';
const SECRET_KEY = '5eac0cea7a04f5028d3f95ced493452d61a0765d34a819980b693a5ae041368f';
const DEFAULT_SIG = 'baa2d33c4e81e1137e869ad6af185fac';

const mockConfigService = {
  get: jest.fn((key: string, defaultValue = '') => {
    const map: Record<string, string> = {
      TOKOVOUCHER_MEMBER_CODE: MEMBER_CODE,
      TOKOVOUCHER_SECRET_KEY: SECRET_KEY,
      TOKOVOUCHER_DEFAULT_SIGNATURE: DEFAULT_SIG,
      TOKOVOUCHER_BASE_URL: 'https://api.tokovoucher.net',
    };
    return map[key] ?? defaultValue;
  }),
};

const mockPrisma = {
  transaction: {
    findFirst: jest.fn(),
    update: jest.fn(),
  },
};

describe('TokovoucherService (unit)', () => {
  let service: TokovoucherService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TokovoucherService,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<TokovoucherService>(TokovoucherService);
  });

  it('should generate md5(MEMBER_CODE:SECRET:REF_ID) signature and call POST /v1/transaksi', async () => {
    const refId = 'TOP-261226-ABC123';
    const expectedSig = createHash('md5')
      .update(`${MEMBER_CODE}:${SECRET_KEY}:${refId}`)
      .digest('hex');

    const postSpy = jest
      .spyOn(service as any, 'postToTokovoucher')
      .mockResolvedValue({
        status: 'pending',
        ref_id: refId,
        trx_id: 'T261226001',
      });

    const result = await service.createTransaction({
      ref_id: refId,
      produk: 'ML5',
      tujuan: '12345678',
      server_id: '2001',
    });

    expect(postSpy).toHaveBeenCalledWith('/v1/transaksi', {
      ref_id: refId,
      produk: 'ML5',
      tujuan: '12345678',
      server_id: '2001',
      member_code: MEMBER_CODE,
      signature: expectedSig,
    });
    expect(result.status).toBe('pending');
  });

  it('should generate md5(MEMBER_CODE:SECRET:REF_ID) signature and call GET /v1/transaksi/status', async () => {
    const refId = 'TOP-261226-XYZ999';
    const expectedSig = createHash('md5')
      .update(`${MEMBER_CODE}:${SECRET_KEY}:${refId}`)
      .digest('hex');

    const getSpy = jest
      .spyOn(service as any, 'getFromTokovoucher')
      .mockResolvedValue({
        status: 'sukses',
        ref_id: refId,
        trx_id: 'T261226002',
      });

    const result = await service.checkTransactionStatus(refId);

    expect(getSpy).toHaveBeenCalledWith('/v1/transaksi/status', {
      ref_id: refId,
      member_code: MEMBER_CODE,
      signature: expectedSig,
    });
    expect(result.status).toBe('sukses');
  });

  it('should validate X-TokoVoucher-Authorization and update transaction on webhook', async () => {
    const refId = 'TOP-261226-HOOK1';
    const validSig = createHash('md5')
      .update(`${MEMBER_CODE}:${SECRET_KEY}:${refId}`)
      .digest('hex');

    mockPrisma.transaction.findFirst.mockResolvedValue({
      id: 'tx-1',
      orderNumber: refId,
      status: TransactionStatus.PROCESSING,
      supplierTransactionId: null,
    });
    mockPrisma.transaction.update.mockResolvedValue({});

    const res = await service.handleWebhook(
      { ref_id: refId, trx_id: 'T-999', status: 'sukses', sn: 'SN123' },
      validSig,
    );

    expect(res).toEqual({ ok: true, status: TransactionStatus.SUCCESS });
    expect(mockPrisma.transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'tx-1' },
        data: expect.objectContaining({
          status: TransactionStatus.SUCCESS,
          supplierTransactionId: 'T-999',
        }),
      }),
    );

    await expect(
      service.handleWebhook({ ref_id: refId, status: 'sukses' }, 'invalid-sig'),
    ).rejects.toThrow(UnauthorizedException);
  });
});
