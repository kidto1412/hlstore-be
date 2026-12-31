import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';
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

  async findAll(
    gameId?: string,
    isActive?: boolean,
    query?: { page?: string; limit?: string; search?: string },
  ) {
    const where: any = {};
    if (gameId) where.gameId = gameId;
    if (isActive !== undefined) where.isActive = isActive;
    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { supplierProductId: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (!hasPaginationParams(query)) {
      return this.prisma.product.findMany({
        where,
        include: { game: true },
        orderBy: [{ isPopular: 'desc' }, { createdAt: 'desc' }],
      });
    }

    const { page, limit, skip, take } = parsePagination(query, 24, 100);
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { game: true },
        orderBy: [{ isPopular: 'desc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
      this.prisma.product.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, page, limit);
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
