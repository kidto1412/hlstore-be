import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { NewsStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import {
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';

export const CreateNewsSchema = z.object({
  title: z.string().min(3, 'Judul minimal 3 karakter').max(200),
  slug: z.string().max(220).optional(),
  excerpt: z.string().max(500).optional().nullable(),
  content: z.string().min(10, 'Konten artikel minimal 10 karakter'),
  coverImage: z.string().max(1000).optional().nullable(),
  category: z.string().min(2).max(50).optional(),
  status: z.nativeEnum(NewsStatus).optional(),
  isFeatured: z.boolean().optional(),
});

export const UpdateNewsSchema = CreateNewsSchema.partial();

export type CreateNewsDto = z.infer<typeof CreateNewsSchema>;
export type UpdateNewsDto = z.infer<typeof UpdateNewsSchema>;

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `berita-${Date.now()}`;
}

export function sanitizeHtmlContent(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

@Injectable()
export class NewsService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureUniqueSlug(rawSlug: string, excludeId?: string): Promise<string> {
    const base = slugify(rawSlug);
    let candidate = base;
    let counter = 1;

    while (true) {
      const existing = await this.prisma.newsArticle.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!existing || existing.id === excludeId) {
        return candidate;
      }
      counter += 1;
      candidate = `${base}-${counter}`;
    }
  }

  async findPublic(query: {
    page?: string;
    limit?: string;
    search?: string;
    category?: string;
    featured?: string;
  }) {
    const { page, limit, skip, take } = parsePagination(query, 9, 50);
    const where: Prisma.NewsArticleWhereInput = {
      status: NewsStatus.PUBLISHED,
    };

    if (query.category && query.category !== 'ALL') {
      where.category = query.category.toUpperCase();
    }
    if (query.featured === 'true') {
      where.isFeatured = true;
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { excerpt: { contains: q, mode: 'insensitive' } },
        { content: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.newsArticle.findMany({
        where,
        select: {
          id: true,
          title: true,
          slug: true,
          excerpt: true,
          coverImage: true,
          category: true,
          status: true,
          isFeatured: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          author: { select: { id: true, name: true } },
        },
        orderBy: [
          { isFeatured: 'desc' },
          { publishedAt: 'desc' },
          { createdAt: 'desc' },
        ],
        skip,
        take,
      }),
      this.prisma.newsArticle.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  async findPublicOne(slugOrId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
    const article = await this.prisma.newsArticle.findFirst({
      where: {
        status: NewsStatus.PUBLISHED,
        ...(isUuid ? { OR: [{ id: slugOrId }, { slug: slugOrId }] } : { slug: slugOrId }),
      },
      include: {
        author: { select: { id: true, name: true } },
      },
    });
    if (!article) {
      throw new NotFoundException('Berita tidak ditemukan');
    }
    return article;
  }

  async findAllAdmin(query: {
    page?: string;
    limit?: string;
    search?: string;
    category?: string;
    status?: string;
  }) {
    const { page, limit, skip, take } = parsePagination(query, 10, 100);
    const where: Prisma.NewsArticleWhereInput = {};

    if (query.category && query.category !== 'ALL') {
      where.category = query.category.toUpperCase();
    }
    if (query.status && query.status !== 'ALL') {
      where.status = query.status as NewsStatus;
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { excerpt: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.newsArticle.findMany({
        where,
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take,
      }),
      this.prisma.newsArticle.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  async findOneAdmin(id: string) {
    const article = await this.prisma.newsArticle.findUnique({
      where: { id },
      include: { author: { select: { id: true, name: true, email: true } } },
    });
    if (!article) {
      throw new NotFoundException('Berita tidak ditemukan');
    }
    return article;
  }

  async create(dto: CreateNewsDto, authorId?: string) {
    const title = dto.title?.trim();
    if (!title) {
      throw new BadRequestException('Judul berita wajib diisi');
    }
    const slug = await this.ensureUniqueSlug(dto.slug?.trim() || title);
    const status = dto.status ?? NewsStatus.DRAFT;

    return this.prisma.newsArticle.create({
      data: {
        title,
        slug,
        excerpt: dto.excerpt?.trim() || null,
        content: sanitizeHtmlContent(dto.content),
        coverImage: dto.coverImage?.trim() || null,
        category: (dto.category || 'INFO').trim().toUpperCase(),
        status,
        isFeatured: Boolean(dto.isFeatured),
        authorId: authorId || null,
        publishedAt: status === NewsStatus.PUBLISHED ? new Date() : null,
      },
      include: { author: { select: { id: true, name: true, email: true } } },
    });
  }

  async update(id: string, dto: UpdateNewsDto) {
    const existing = await this.prisma.newsArticle.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Berita tidak ditemukan');
    }

    const nextSlug =
      dto.slug !== undefined
        ? await this.ensureUniqueSlug(dto.slug.trim() || dto.title || existing.title, id)
        : undefined;

    const nextStatus = dto.status ?? existing.status;
    let publishedAt = existing.publishedAt;
    if (nextStatus === NewsStatus.PUBLISHED && !publishedAt) {
      publishedAt = new Date();
    }

    return this.prisma.newsArticle.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(nextSlug !== undefined && { slug: nextSlug }),
        ...(dto.excerpt !== undefined && { excerpt: dto.excerpt?.trim() || null }),
        ...(dto.content !== undefined && { content: sanitizeHtmlContent(dto.content) }),
        ...(dto.coverImage !== undefined && { coverImage: dto.coverImage?.trim() || null }),
        ...(dto.category !== undefined && { category: dto.category.trim().toUpperCase() }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.isFeatured !== undefined && { isFeatured: dto.isFeatured }),
        publishedAt,
      },
      include: { author: { select: { id: true, name: true, email: true } } },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.newsArticle.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Berita tidak ditemukan');
    }
    await this.prisma.newsArticle.delete({ where: { id } });
    return { deleted: true, id };
  }
}
