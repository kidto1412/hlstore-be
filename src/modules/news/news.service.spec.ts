import { NewsStatus } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';
import { NewsService, sanitizeHtmlContent } from './news.service';

describe('NewsService', () => {
  const prismaMock = {
    newsArticle: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  let service: NewsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NewsService(prismaMock as any);
  });

  it('sanitizes dangerous script tags and event handlers', () => {
    const dirty =
      '<p onclick="alert(1)">Halo</p><script>alert("xss")</script><a href="javascript:alert(2)">Link</a>';
    const clean = sanitizeHtmlContent(dirty);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onclick=');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<p>Halo</p>');
  });

  it('creates an article with unique slug and publishedAt when PUBLISHED', async () => {
    prismaMock.newsArticle.findUnique.mockResolvedValueOnce(null);
    prismaMock.newsArticle.create.mockImplementation(async ({ data }) => ({
      id: 'art-1',
      ...data,
    }));

    const result = await service.create(
      {
        title: 'Promo Diamond MLBB Akhir Tahun!',
        content: '<p>Diskon hingga 20%</p>',
        category: 'promo',
        status: NewsStatus.PUBLISHED,
        isFeatured: true,
      },
      'user-1',
    );

    expect(result.slug).toBe('promo-diamond-mlbb-akhir-tahun');
    expect(result.category).toBe('PROMO');
    expect(result.publishedAt).toBeInstanceOf(Date);
    expect(prismaMock.newsArticle.create).toHaveBeenCalledTimes(1);
  });

  it('increments slug suffix when slug already exists', async () => {
    prismaMock.newsArticle.findUnique
      .mockResolvedValueOnce({ id: 'existing-id' })
      .mockResolvedValueOnce(null);
    prismaMock.newsArticle.create.mockImplementation(async ({ data }) => data);

    const result = await service.create({
      title: 'Update Server',
      content: '<p>Maintenance selesai.</p>',
    });

    expect(result.slug).toBe('update-server-2');
  });

  it('returns paginated public news with search and category filters', async () => {
    prismaMock.newsArticle.findMany.mockResolvedValueOnce([
      { id: '1', title: 'Berita 1', slug: 'berita-1' },
    ]);
    prismaMock.newsArticle.count.mockResolvedValueOnce(12);

    const res = await service.findPublic({
      page: '2',
      limit: '5',
      category: 'promo',
      search: 'diamond',
    });

    expect(res.items).toHaveLength(1);
    expect(res.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
    });
    expect(prismaMock.newsArticle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
      }),
    );
  });

  it('throws NotFoundException when public article is missing', async () => {
    prismaMock.newsArticle.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicOne('tidak-ada')).rejects.toThrow(
      NotFoundException,
    );
  });
});
