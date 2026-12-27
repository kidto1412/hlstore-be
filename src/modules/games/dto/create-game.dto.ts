import { z } from 'zod';

export const CreateGameSchema = z.object({
  name: z.string().min(1, 'Nama game wajib diisi'),
  code: z.enum(['MOBILE_LEGENDS', 'FREE_FIRE', 'PUBG_MOBILE'], {
    required_error: 'Kode game wajib dipilih',
  }),
  slug: z.string().min(1, 'Slug wajib diisi'),
  isActive: z.boolean().default(true),
});

export const UpdateGameSchema = z.object({
  name: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
});

export type CreateGameDto = z.infer<typeof CreateGameSchema>;
export type UpdateGameDto = z.infer<typeof UpdateGameSchema>;
