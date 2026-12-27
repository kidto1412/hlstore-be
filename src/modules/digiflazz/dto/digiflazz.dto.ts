import { z } from 'zod';

export const DigiflazzPriceListSchema = z.object({
  cmd: z.enum(['prepaid', 'pasca'], {
    required_error: 'cmd wajib diisi (prepaid atau pasca)',
  }),
  code: z.string().optional(),
  category: z.string().optional(),
  brand: z.string().optional(),
  type: z.string().optional(),
});

export type DigiflazzPriceListDto = z.infer<typeof DigiflazzPriceListSchema>;

export interface DigiflazzPriceListResponse {
  status: boolean;
  message: string;
  data: any;
  username: string;
  sign: string;
  cmd: string;
  timestamp: string;
}
