import { z } from 'zod';
import { ProductType } from '@prisma/client';

export const CreateProductSchema = z.object({
  gameId: z.string().uuid('Game ID tidak valid'),
  supplierProductId: z.string().optional(),
  name: z.string().min(2, 'Nama minimal 2 karakter'),
  type: z.nativeEnum(ProductType),
  nominal: z.number().positive('Nominal harus positif'),
  description: z.string().optional(),
  customerPrice: z.number().nonnegative('Harga pelanggan tidak boleh negatif'),
  resellerPrice: z.number().nonnegative().optional(),
  ownerMargin: z.number().nonnegative('Margin owner tidak boleh negatif'),
  isPopular: z.boolean().optional(),
});

export const UpdateProductSchema = CreateProductSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export interface CreateProductDto {
  gameId: string;
  supplierProductId?: string;
  name: string;
  type: 'DIAMOND' | 'MEMBERSHIP' | 'UC';
  nominal: number;
  description?: string;
  customerPrice: number;
  resellerPrice?: number;
  ownerMargin: number;
  isPopular?: boolean;
}

export interface UpdateProductDto {
  supplierProductId?: string;
  name?: string;
  type?: 'DIAMOND' | 'MEMBERSHIP' | 'UC';
  nominal?: number;
  description?: string;
  customerPrice?: number;
  resellerPrice?: number;
  ownerMargin?: number;
  isPopular?: boolean;
  isActive?: boolean;
}
