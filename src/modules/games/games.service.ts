import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GameCode } from '@prisma/client';
import { CreateGameDto, UpdateGameDto } from './dto/create-game.dto';

@Injectable()
export class GamesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.game.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      include: { products: { where: { isActive: true } } },
    });
  }

  findAllAdmin() {
    return this.prisma.game.findMany({
      orderBy: { name: 'asc' },
      include: { products: true },
    });
  }

  findOne(code: GameCode) {
    return this.prisma.game.findUnique({
      where: { code },
      include: { products: { where: { isActive: true } } },
    });
  }

  async createGame(dto: CreateGameDto) {
    try {
      return await this.prisma.game.create({
        data: {
          code: dto.code as GameCode,
          name: dto.name,
          slug: dto.slug,
          isActive: dto.isActive,
        },
      });
    } catch (err: any) {
      if (err.code === 'P2002') {
        throw new Error('Kode atau slug game sudah digunakan');
      }
      throw err;
    }
  }

  async updateGame(id: string, dto: UpdateGameDto) {
    const existing = await this.prisma.game.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Game tidak ditemukan');
    }
    return await this.prisma.game.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async deleteGame(id: string) {
    const existing = await this.prisma.game.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Game tidak ditemukan');
    }
    return await this.prisma.game.delete({ where: { id } });
  }

  async seedDefaultGames() {
    const games = [
      { code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends', slug: 'mobile-legends' },
      { code: GameCode.FREE_FIRE, name: 'Free Fire', slug: 'free-fire' },
      { code: GameCode.PUBG_MOBILE, name: 'PUBG Mobile', slug: 'pubg-mobile' },
      { code: GameCode.HONOR_OF_KING, name: 'Honor of King', slug: 'honor-of-king' },
      { code: GameCode.MAGIC_CHESS, name: 'Magic Chess', slug: 'magic-chess' },
      { code: GameCode.POINT_BLANK, name: 'Point Blank', slug: 'point-blank' },
      { code: GameCode.ROBLOX, name: 'Roblox', slug: 'roblox' },
    ];
    for (const g of games) {
      await this.prisma.game.upsert({
        where: { code: g.code },
        update: { name: g.name, slug: g.slug },
        create: g,
      });
    }
    return games;
  }
}
