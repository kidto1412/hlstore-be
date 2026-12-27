import { Test, TestingModule } from '@nestjs/testing';
import { GamesService } from './games.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException } from '@nestjs/common';
import { GameCode } from '@prisma/client';

const mockPrisma = {
  game: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
};

describe('GamesService (unit)', () => {
  let service: GamesService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GamesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<GamesService>(GamesService);
  });

  describe('findAll', () => {
    it('should return active games with active products', async () => {
      const games = [
        { id: '1', code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends', isActive: true },
      ];
      (mockPrisma.game.findMany as jest.Mock).mockResolvedValue(games);

      const result = await service.findAll();

      expect(mockPrisma.game.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        include: { products: { where: { isActive: true } } },
      });
      expect(result).toEqual(games);
    });
  });

  describe('findOne', () => {
    it('should return a game by code with products', async () => {
      const game = { id: '1', code: GameCode.FREE_FIRE, name: 'Free Fire' };
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue(game);

      const result = await service.findOne(GameCode.FREE_FIRE);

      expect(mockPrisma.game.findUnique).toHaveBeenCalledWith({
        where: { code: GameCode.FREE_FIRE },
        include: { products: { where: { isActive: true } } },
      });
      expect(result).toEqual(game);
    });

    it('should return null when game not found', async () => {
      (mockPrisma.game.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.findOne(GameCode.PUBG_MOBILE);

      expect(result).toBeNull();
    });
  });

  describe('seedDefaultGames', () => {
    it('should upsert default games', async () => {
      (mockPrisma.game.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.seedDefaultGames();

      expect(mockPrisma.game.upsert).toHaveBeenCalledTimes(7);
      expect(mockPrisma.game.upsert).toHaveBeenCalledWith({
        where: { code: GameCode.MOBILE_LEGENDS },
        update: { name: 'Mobile Legends', slug: 'mobile-legends' },
        create: { code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends', slug: 'mobile-legends' },
      });
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBe(7);
    });
  });
});
