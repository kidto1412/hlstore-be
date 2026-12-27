import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException } from '@nestjs/common';
import { ProductType } from '@prisma/client';

const mockPrisma = {
  game: {
    findUnique: jest.fn(),
  },
  product: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

const validDto = {
  gameId: 'game-id-1',
  name: 'ML 86 Diamond',
  type: ProductType.DIAMOND,
  nominal: 86,
  customerPrice: 21500,
  resellerPrice: 19800,
  ownerMargin: 2100,
  isActive: true,
};

describe('ProductsService (unit)', () => {
  let service: ProductsService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  describe('findAll', () => {
    it('should return products filtered by game and active status', async () => {
      const products = [{ id: '1', name: 'ML 86 Diamond' }];
      (mockPrisma.product.findMany as jest.Mock).mockResolvedValue(products);

      const result = await service.findAll('game-id-1', true);

      expect(mockPrisma.product.findMany).toHaveBeenCalledWith({
        where: { gameId: 'game-id-1', isActive: true },
        include: { game: true },
        orderBy: { isPopular: 'desc', createdAt: 'desc' },
      });
      expect(result).toEqual(products);
    });
  });

  describe('findOne', () => {
    it('should return a single product with game info', async () => {
      const product = { id: '1', name: 'ML 86 Diamond' };
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(product);

      const result = await service.findOne('1');

      expect(mockPrisma.product.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: { game: true },
      });
      expect(result).toEqual(product);
    });

    it('should return null when product not found', async () => {
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.findOne('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('should create product when game exists', async () => {
      const game = { id: 'game-id-1', name: 'Mobile Legends' };
      const created = { id: 'prod-1', ...validDto };
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue(game);
      (mockPrisma.product.create as jest.Mock).mockResolvedValue(created);

      const result = await service.create(validDto);

      expect(mockPrisma.game.findUnique).toHaveBeenCalledWith({
        where: { id: 'game-id-1' },
      });
      expect(mockPrisma.product.create).toHaveBeenCalledWith({
        data: validDto,
        include: { game: true },
      });
      expect(result).toEqual(created);
    });

    it('should throw NotFoundException when game does not exist', async () => {
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.create(validDto)).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('should update existing product', async () => {
      const existing = { id: '1', name: 'Old Name' };
      const updated = { id: '1', name: 'New Name' };
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(existing);
      (mockPrisma.product.update as jest.Mock).mockResolvedValue(updated);

      const result = await service.update('1', { name: 'New Name' });

      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { name: 'New Name' },
      });
      expect(result).toEqual(updated);
    });

    it('should throw NotFoundException when product does not exist', async () => {
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.update('1', { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('should soft delete product by setting isActive false', async () => {
      const existing = { id: '1', name: 'Product' };
      const softDeleted = { id: '1', name: 'Product', isActive: false };
      (mockPrisma.product.findUnique as jest.Mock).mockResolvedValue(existing);
      (mockPrisma.product.update as jest.Mock).mockResolvedValue(softDeleted);

      const result = await service.remove('1');

      expect(mockPrisma.product.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { isActive: false },
      });
      expect(result.isActive).toBe(false);
    });
  });
});
