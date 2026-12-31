export interface PaginationQuery {
  page?: string | number;
  limit?: string | number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function hasPaginationParams(query?: PaginationQuery): boolean {
  return query?.page !== undefined || query?.limit !== undefined;
}

export function parsePagination(
  query?: PaginationQuery,
  defaultLimit = 20,
  maxLimit = 100,
) {
  const page = Math.max(1, Number(query?.page) || 1);
  const limit = Math.min(
    maxLimit,
    Math.max(1, Number(query?.limit) || defaultLimit),
  );
  const skip = (page - 1) * limit;
  return { page, limit, skip, take: limit };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
