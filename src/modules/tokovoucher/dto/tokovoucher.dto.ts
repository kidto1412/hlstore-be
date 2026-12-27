import { z } from 'zod';

export const TokovoucherProdukCodeSchema = z.object({
  kode: z.string().min(1, 'Kode produk wajib diisi'),
});

export type TokovoucherProdukCodeDto = z.infer<typeof TokovoucherProdukCodeSchema>;

export const TokovoucherOperatorQuerySchema = z.object({
  id: z.string().min(1, 'ID kategori wajib diisi'),
});

export const TokovoucherJenisQuerySchema = z.object({
  id: z.string().min(1, 'ID operator wajib diisi'),
});

export const TokovoucherProdukListQuerySchema = z.object({
  id_jenis: z.string().min(1, 'ID jenis produk wajib diisi'),
});

export const TokovoucherTransaksiSchema = z.object({
  ref_id: z.string().min(1, 'ref_id wajib diisi'),
  produk: z.string().min(1, 'Kode produk wajib diisi'),
  tujuan: z.string().min(1, 'Tujuan (User ID) wajib diisi'),
  server_id: z.string().optional().default(''),
});

export type TokovoucherTransaksiDto = z.infer<typeof TokovoucherTransaksiSchema>;

export const TokovoucherStatusQuerySchema = z.object({
  ref_id: z.string().min(1, 'ref_id wajib diisi'),
});

export interface TokovoucherProduct {
  id: number;
  code: string;
  category_name: string;
  operator_produk: string;
  jenis_name: string;
  nama_produk: string;
  deskripsi?: string;
  price: number;
  status: number;
}
