import { Test, TestingModule } from '@nestjs/testing';
import { TransactionsService } from './transactions.service';
import { PrismaService } from '../prisma/prisma.service';
import { SupplierApiService } from '../../common/utils/supplier-api.util';
import { NotFoundException } from '@nestjs/common';
import {
  TransactionStatus,
  PaymentStatus,
  GameCode,
} from '@prisma/client';

const mockPrisma = {
  transaction: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  product: {
    findUnique: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
  reseller: {
    findUnique: jest.fn(),
  },
  game: {
    findUnique: jest.fn(),
  },
  payment: {
    update: jest.fn(),
  },
  notification: {
    create: jest.fn(),
  },
};

const mockSupplierApi = {
  topUp: jest.fn(),
};

const validDto = {
  gameId: 'game-id-1',
  productId: 'product-id-1',
  userGameId: '88219044',
  userServerId: '2145',
  idempotencyKey: undefined,
};

describe('TransactionsService (unit)', () => {
  let service: TransactionsService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: SupplierApiService, useValue: mockSupplierApi },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  describe('create', () => {
    it('should create a pending transaction for a customer', async () => {
      const product = {
        id: 'product-id-1',
        gameId: 'game-id-1',
        isActive: true,
        customerPrice: 21500,
        ownerMargin: 2100,
        game: { id: 'game-id-1' },
      };
      const user = { id: 'user-1', role: 'CUSTOMER' };
      const created = { id: 'tx-1', orderNumber: 'TOP-20261219-0001', ...validDto };

      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(product);
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(user);
      (mockPrisma.transaction.create as jest.Mock).mockResolvedValue(created);

      const result = await service.create('user-1', validDto);

      expect(mockPrisma.transaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            gameId: 'game-id-1',
            productId: 'product-id-1',
            status: TransactionStatus.PENDING,
            paymentStatus: PaymentStatus.PENDING,
          }),
        }),
      );
      expect(result).toEqual(created);
    });

    it('should return existing transaction when idempotencyKey matches', async () => {
      const existing = { id: 'tx-existing', orderNumber: 'TOP-OLD' };
      (mockPrisma.transaction.findFirst as jest.Mock).mockResolvedValue(existing);

      const result = await service.create('user-1', { ...validDto, idempotencyKey: 'key-1' });

      expect(mockPrisma.transaction.findFirst).toHaveBeenCalledWith({
        where: { idempotencyKey: 'key-1' },
      });
      expect(mockPrisma.transaction.create).not.toHaveBeenCalled();
      expect(result).toEqual(existing);
    });

    it('should throw NotFoundException when product not found', async () => {
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.create('user-1', validDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should apply reseller price when user is reseller', async () => {
      const product = {
        id: 'product-id-1',
        gameId: 'game-id-1',
        isActive: true,
        customerPrice: 21500,
        resellerPrice: 19800,
        ownerMargin: 2100,
        game: { id: 'game-id-1' },
      };
      const user = { id: 'user-1', role: 'RESELLER' };
      const reseller = { id: 'reseller-1', userId: 'user-1' };
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(product);
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(user);
      (mockPrisma.reseller.findUnique as jest.Mock).mockResolvedValue(reseller);
      (mockPrisma.transaction.create as jest.Mock).mockResolvedValue({});

      await service.create('user-1', validDto);

      expect(mockPrisma.transaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            resellerId: 'reseller-1',
            resellerPrice: 19800,
            customerPrice: 19800,
          }),
        }),
      );
    });
  });

  describe('findAll', () => {
    it('should return all transactions when no filters', async () => {
      const transactions = [{ id: '1' }];
      (mockPrisma.transaction.findMany as jest.Mock).mockResolvedValue(transactions);

      const result = await service.findAll();

      expect(mockPrisma.transaction.findMany).toHaveBeenCalledWith({
        where: {},
        include: {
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
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(result).toEqual(transactions);
    });

    it('should filter by userId when customer role', async () => {
      const transactions = [{ id: '1' }];
      (mockPrisma.transaction.findMany as jest.Mock).mockResolvedValue(transactions);

      const result = await service.findAll('user-1', 'CUSTOMER');

      expect(mockPrisma.transaction.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        include: {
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
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(result).toEqual(transactions);
    });
  });

  describe('findOne', () => {
    it('should return transaction with relations', async () => {
      const tx = { id: '1', orderNumber: 'TOP-1' };
      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValue(tx);

      const result = await service.findOne('1');

      expect(mockPrisma.transaction.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: { user: true, game: true, product: true, payments: true },
      });
      expect(result).toEqual(tx);
    });
  });

  describe('updateStatus', () => {
    it('should update transaction status', async () => {
      const updated = { id: '1', status: TransactionStatus.SUCCESS };
      (mockPrisma.transaction.update as jest.Mock).mockResolvedValue(updated);

      const result = await service.updateStatus('1', TransactionStatus.SUCCESS);

      expect(mockPrisma.transaction.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: {
          status: TransactionStatus.SUCCESS,
          failedReason: undefined,
          processedAt: expect.any(Date),
        },
      });
      expect(result).toEqual(updated);
    });
  });

  describe('processPayment', () => {
    it('should process successful payment and call supplier', async () => {
      const tx = {
        id: 'tx-1',
        orderNumber: 'TOP-1',
        gameId: 'game-1',
        userGameId: '88219044',
        userServerId: '2145',
        productId: 'prod-1',
        customerPrice: 21500,
      };
      const payment = { id: 'pay-1' };
      const supplierResult = {
        status: 'SUCCESS',
        supplierTransactionId: 'sup-1',
        rawResponse: { ok: true },
      };

      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValue(tx);
      (mockPrisma.payment.update as jest.Mock).mockResolvedValue(payment);
      (mockPrisma.transaction.update as jest.Mock).mockResolvedValue({});
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue({
        code: GameCode.MOBILE_LEGENDS,
      });
      (mockSupplierApi.topUp as jest.Mock).mockResolvedValue(supplierResult);
      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValueOnce(tx).mockResolvedValueOnce({
        id: 'tx-1',
        orderNumber: 'TOP-1',
        status: TransactionStatus.SUCCESS,
      });

      const result = await service.processPayment('tx-1', 'pay-1');

      expect(mockPrisma.payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: { status: PaymentStatus.SUCCESS, verifiedAt: expect.any(Date) },
      });
      expect(mockSupplierApi.topUp).toHaveBeenCalledWith(
        expect.objectContaining({ supplierCode: 'MOBILELEGENDS' }),
      );
      expect(result?.id).toBe('tx-1');
    });

    it('should throw NotFoundException when transaction not found', async () => {
      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.processPayment('tx-1', 'pay-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should mark transaction failed when supplier errors', async () => {
      const tx = {
        id: 'tx-1',
        orderNumber: 'TOP-1',
        gameId: 'game-1',
        userGameId: '88219044',
        productId: 'prod-1',
        customerPrice: 21500,
      };
      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValue(tx);
      (mockPrisma.payment.update as jest.Mock).mockResolvedValue({});
      (mockPrisma.transaction.update as jest.Mock).mockResolvedValue({});
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue({ code: GameCode.MOBILE_LEGENDS });
      (mockSupplierApi.topUp as jest.Mock).mockRejectedValue(new Error('Supplier down'));
      (mockPrisma.transaction.findUnique as jest.Mock).mockResolvedValue({
        id: 'tx-1',
        status: TransactionStatus.FAILED,
      });

      const result = await service.processPayment('tx-1', 'pay-1');

      expect(mockPrisma.transaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'tx-1' },
          data: expect.objectContaining({
            status: TransactionStatus.FAILED,
            failedReason: 'Supplier down',
          }),
        }),
      );
      expect(result?.status).toBe(TransactionStatus.FAILED);
    });
  });
});
