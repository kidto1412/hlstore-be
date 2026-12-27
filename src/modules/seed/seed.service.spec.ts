import { Test, TestingModule } from '@nestjs/testing';
import { SeedService } from './seed.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role, GameCode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

jest.mock('bcryptjs', () => ({
  hash: jest.fn(async (p: string) => `hashed:${p}`),
}));

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findFirst: jest.fn(),
  },
  owner: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  admin: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  reseller: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  game: {
    findUnique: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn(),
  },
  supplier: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  supplierBalance: {
    create: jest.fn(),
  },
  product: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  transaction: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
  },
  payment: {
    create: jest.fn(),
  },
};

describe('SeedService (unit)', () => {
  let service: SeedService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeedService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<SeedService>(SeedService);
  });

  describe('seedUsers', () => {
    it('should create owner, admin, reseller, and customers with profiles', async () => {
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.user.create as jest.Mock).mockImplementation((args) => {
        const email = args.data.email;
        return Promise.resolve({
          id: `id-${email}`,
          email,
          name: args.data.name,
          role: args.data.role,
        });
      });
      (mockPrisma.owner.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.owner.create as jest.Mock).mockResolvedValue({});
      (mockPrisma.admin.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.admin.create as jest.Mock).mockResolvedValue({});
      (mockPrisma.reseller.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.reseller.create as jest.Mock).mockResolvedValue({});

      const users = await service.seedUsers();

      expect(users['owner@dkstore.local'].role).toBe(Role.OWNER);
      expect(users['admin@dkstore.local'].role).toBe(Role.ADMIN);
      expect(users['reseller@dkstore.local'].role).toBe(Role.RESELLER);
      expect(users['customer@dkstore.local'].role).toBe(Role.CUSTOMER);
      expect(mockPrisma.owner.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.admin.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.reseller.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ balance: 500000 }),
        }),
      );
    });

    it('should not recreate existing users', async () => {
      const existing = { id: 'existing', email: 'owner@dkstore.local', role: Role.OWNER };
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(existing);

      await service.seedUsers();

      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('seedGames', () => {
    it('should create default games when none exist', async () => {
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.game.create as jest.Mock).mockImplementation((args) => {
        return Promise.resolve({ id: 'game-id', ...args.data });
      });

      const games = await service.seedGames();

      expect(mockPrisma.game.create).toHaveBeenCalledTimes(7);
      expect(Object.keys(games).length).toBe(7);
    });

    it('should skip existing games', async () => {
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue({
        id: 'existing',
        code: GameCode.MOBILE_LEGENDS,
        name: 'Existing',
      });

      await service.seedGames();

      expect(mockPrisma.game.create).not.toHaveBeenCalled();
    });
  });

  describe('seedSuppliers', () => {
    it('should create suppliers with balances', async () => {
      (mockPrisma.supplier.findUnique as jest.Mock).mockResolvedValue(null);
      (mockPrisma.supplier.create as jest.Mock).mockImplementation((args) => {
        return Promise.resolve({ id: 'supplier-id', ...args.data });
      });
      (mockPrisma.supplierBalance.create as jest.Mock).mockResolvedValue({});

      const suppliers = await service.seedSuppliers();

      expect(mockPrisma.supplier.create).toHaveBeenCalledTimes(4);
      expect(mockPrisma.supplierBalance.create).toHaveBeenCalledTimes(4);
      expect(Object.keys(suppliers).length).toBe(4);
    });
  });

  describe('seedProducts', () => {
    it('should create products for each game', async () => {
      const mlGame = { id: 'game-ml', code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends' };
      (mockPrisma.game.findMany as jest.Mock).mockResolvedValue([mlGame]);
      (mockPrisma.product.findFirst as jest.Mock).mockResolvedValue(null);
      (mockPrisma.product.create as jest.Mock).mockResolvedValue({});

      await service.seedProducts();

      expect(mockPrisma.product.create).toHaveBeenCalledTimes(3); // 3 ML products
    });

    it('should skip existing products', async () => {
      const mlGame = { id: 'game-ml', code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends' };
      (mockPrisma.game.findMany as jest.Mock).mockResolvedValue([mlGame]);
      (mockPrisma.product.findFirst as jest.Mock).mockResolvedValue({
        id: 'existing-product',
      });

      await service.seedProducts();

      expect(mockPrisma.product.create).not.toHaveBeenCalled();
    });
  });

  describe('seedTransactionsAndPayments', () => {
    it('should create transactions and payments for users', async () => {
      const customer = { id: 'user-1', email: 'c@test.com', role: Role.CUSTOMER };
      const mlGame = { id: 'game-ml', code: GameCode.MOBILE_LEGENDS, name: 'ML' };
      const ffGame = { id: 'game-ff', code: GameCode.FREE_FIRE, name: 'FF' };
      const pubgGame = { id: 'game-pubg', code: GameCode.PUBG_MOBILE, name: 'PUBG' };
      const mlProduct86 = {
        id: 'prod-ml-86',
        gameId: 'game-ml',
        name: 'ML 86 Diamond',
        customerPrice: 21500,
        resellerPrice: 19800,
        ownerMargin: 2100,
      };
      const mlProduct220 = {
        id: 'prod-ml-220',
        gameId: 'game-ml',
        name: 'ML 220 Diamond',
        customerPrice: 42800,
        resellerPrice: 39500,
        ownerMargin: 4200,
      };
      const mlProductWeekly = {
        id: 'prod-ml-weekly',
        gameId: 'game-ml',
        name: 'ML Weekly Pass',
        customerPrice: 15000,
        resellerPrice: 13800,
        ownerMargin: 1500,
      };
      const ffProduct100 = {
        id: 'prod-ff-100',
        gameId: 'game-ff',
        name: 'FF 100 Diamond',
        customerPrice: 13000,
        resellerPrice: 12000,
        ownerMargin: 1300,
      };
      const ffProduct220 = {
        id: 'prod-ff-220',
        gameId: 'game-ff',
        name: 'FF 220 Diamond',
        customerPrice: 26000,
        resellerPrice: 24000,
        ownerMargin: 2600,
      };
      const pubgProduct325 = {
        id: 'prod-pubg-325',
        gameId: 'game-pubg',
        name: 'PUBG 325 UC',
        customerPrice: 60000,
        resellerPrice: 55000,
        ownerMargin: 6000,
      };
      const pubgProduct660 = {
        id: 'prod-pubg-660',
        gameId: 'game-pubg',
        name: 'PUBG 660 UC',
        customerPrice: 120000,
        resellerPrice: 110000,
        ownerMargin: 12000,
      };

      (mockPrisma.user.findMany as jest.Mock).mockResolvedValue([customer]);
      (mockPrisma.user.findFirst as jest.Mock).mockResolvedValue(null);
      (mockPrisma.game.findMany as jest.Mock).mockResolvedValue([mlGame, ffGame, pubgGame]);
      (mockPrisma.product.findMany as jest.Mock).mockResolvedValue([
        mlProduct86, mlProduct220, mlProductWeekly,
        ffProduct100, ffProduct220,
        pubgProduct325, pubgProduct660,
      ]);
      (mockPrisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
      (mockPrisma.transaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-1',
        orderNumber: 'TOP-20261219-0001',
      });
      (mockPrisma.payment.create as jest.Mock).mockResolvedValue({});

      await service.seedTransactionsAndPayments();

      expect(mockPrisma.transaction.create).toHaveBeenCalledTimes(5);
      expect(mockPrisma.payment.create).toHaveBeenCalledTimes(5);
    });

    it('should skip if users or games are missing', async () => {
      (mockPrisma.user.findMany as jest.Mock).mockResolvedValue([]);
      (mockPrisma.game.findMany as jest.Mock).mockResolvedValue([]);

      await service.seedTransactionsAndPayments();

      expect(mockPrisma.transaction.create).not.toHaveBeenCalled();
    });
  });
});
