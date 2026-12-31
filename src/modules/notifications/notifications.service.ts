import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from '../../common/utils/pagination';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForUser(
    userId: string,
    query?: { page?: string; limit?: string; isRead?: string },
  ) {
    const where: any = { userId };
    if (query?.isRead === 'true' || query?.isRead === 'false') {
      where.isRead = query.isRead === 'true';
    }
    if (!hasPaginationParams(query)) {
      return this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });
    }
    const { page, limit, skip, take } = parsePagination(query, 20, 100);
    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return buildPaginatedResponse(items, total, page, limit);
  }

  async markAsRead(id: string, userId: string) {
    const notification = await this.prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.userId !== userId) {
      throw new NotFoundException('Notifikasi tidak ditemukan');
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async create(userId: string, type: string, title: string, message: string, transactionId?: string) {
    return this.prisma.notification.create({
      data: { userId, type, title, message, transactionId },
    });
  }
}
