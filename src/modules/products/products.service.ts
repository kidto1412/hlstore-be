import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductType } from '@prisma/client';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { z } from 'zod';

const CreateProductSchema = z.object({
  gameId: z.string().uuid('Game ID tidak valid'),
  supplierProductId: z.string().optional(),
  name: z.string().min(2),
  type: z.nativeEnum(ProductType),
  nominal: z.number().positive(),
  description: z.string().optional(),
  customerPrice: z.number().nonnegative(),
  resellerPrice: z.number().nonnegative().optional(),
  ownerMargin: z.number().nonnegative(),
  isPopular: z.boolean().optional(),
});

const UpdateProductSchema = CreateProductSchema.partial();

export { CreateProductSchema, UpdateProductSchema };
export type { CreateProductDto, UpdateProductDto };

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(gameId?: string, isActive?: boolean) {
    return this.prisma.product.findMany({
      where: { gameId, isActive },
      include: { game: true },
      orderBy: { isPopular: 'desc', createdAt: 'desc' },
    });
  }

  findOne(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      include: { game: true },
    });
  }

  async create(dto: CreateProductDto) {
    const game = await this.prisma.game.findUnique({ where: { id: dto.gameId } });
    if (!game) {
      throw new NotFoundException('Game tidak ditemukan');
    }
    return this.prisma.product.create({ data: dto as any, include: { game: true } });
  }

  async update(id: string, dto: UpdateProductDto) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Produk tidak ditemukan');
    }
    return this.prisma.product.update({ where: { id }, data: dto as any });
  }

  async remove(id: string) {
    return this.prisma.product.update({ where: { id }, data: { isActive: false } });
  }
}
