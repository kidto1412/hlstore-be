import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

describe('UsersService (unit)', () => {
  let service: UsersService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('findAll', () => {
    it('should return all users with safe fields', async () => {
      const users = [
        { id: '1', email: 'a@test.com', name: 'A', role: Role.CUSTOMER },
        { id: '2', email: 'b@test.com', name: 'B', role: Role.ADMIN },
      ];
      (mockPrisma.user.findMany as jest.Mock).mockResolvedValue(users);

      const result = await service.findAll();

      expect(mockPrisma.user.findMany).toHaveBeenCalledWith({
        select: expect.objectContaining({
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
        }),
        orderBy: { createdAt: 'desc' },
      });
      expect(result).toEqual(users);
    });
  });

  describe('findOne', () => {
    it('should return a single user by id', async () => {
      const user = { id: '1', email: 'a@test.com', name: 'A', role: Role.CUSTOMER };
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(user);

      const result = await service.findOne('1');

      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        select: expect.any(Object),
      });
      expect(result).toEqual(user);
    });

    it('should return null when user not found', async () => {
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.findOne('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('update', () => {
    const updateDto = { name: 'Updated Name', email: 'new@test.com', phone: '0812', isActive: true };

    it('should update user and return safe fields', async () => {
      const existing = { id: '1', email: 'a@test.com', name: 'A' };
      (mockPrisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(existing)   // cek user by id
        .mockResolvedValueOnce(null);      // cek email duplikat -> tidak ada
      (mockPrisma.user.update as jest.Mock).mockResolvedValue({
        id: '1',
        email: 'new@test.com',
        name: 'Updated Name',
      });

      const result = await service.update('1', updateDto);

      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { id: '1' } });
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: updateDto,
        select: expect.any(Object),
      });
      expect(result.name).toBe('Updated Name');
    });

    it('should throw NotFoundException when user does not exist', async () => {
      (mockPrisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.update('1', updateDto)).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when email already used by another user', async () => {
      const existing = { id: '1', email: 'a@test.com', name: 'A' };
      const conflict = { id: '2', email: 'new@test.com', name: 'B' };
      (mockPrisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(conflict);

      await expect(service.update('1', updateDto)).rejects.toThrow(ConflictException);
    });
  });

  describe('changeRole', () => {
    it('should change user role', async () => {
      (mockPrisma.user.update as jest.Mock).mockResolvedValue({
        id: '1',
        email: 'a@test.com',
        role: Role.ADMIN,
      });

      const result = await service.changeRole('1', Role.ADMIN);

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { role: Role.ADMIN },
        select: expect.any(Object),
      });
      expect(result.role).toBe(Role.ADMIN);
    });
  });
});
