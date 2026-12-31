import {
  hasPaginationParams,
  parsePagination,
  buildPaginatedResponse,
} from './pagination';

describe('pagination utils', () => {
  it('detects when pagination params are present or absent', () => {
    expect(hasPaginationParams()).toBe(false);
    expect(hasPaginationParams({})).toBe(false);
    expect(hasPaginationParams({ page: '1' })).toBe(true);
    expect(hasPaginationParams({ limit: 10 })).toBe(true);
  });

  it('parses and clamps page and limit safely', () => {
    expect(parsePagination({ page: '0', limit: '500' }, 20, 100)).toEqual({
      page: 1,
      limit: 100,
      skip: 0,
      take: 100,
    });
    expect(parsePagination({ page: '3', limit: '15' }, 20, 100)).toEqual({
      page: 3,
      limit: 15,
      skip: 30,
      take: 15,
    });
  });

  it('builds paginated response metadata', () => {
    const res = buildPaginatedResponse(['a', 'b'], 25, 2, 10);
    expect(res).toEqual({
      items: ['a', 'b'],
      pagination: {
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      },
    });
  });
});
