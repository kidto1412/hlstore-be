import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  Headers,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { TokovoucherService } from './tokovoucher.service';
import {
  TokovoucherProdukCodeSchema,
  TokovoucherProdukCodeDto,
  TokovoucherOperatorQuerySchema,
  TokovoucherJenisQuerySchema,
  TokovoucherProdukListQuerySchema,
  TokovoucherTransaksiSchema,
  TokovoucherTransaksiDto,
  TokovoucherStatusQuerySchema,
  TokovoucherDepositSchema,
  TokovoucherDepositDto,
} from './dto/tokovoucher.dto';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('tokovoucher')
export class TokovoucherController {
  constructor(private readonly tokovoucherService: TokovoucherService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  @Get('member')
  async getMemberInfo() {
    return this.tokovoucherService.getMemberInfo();
  }

  /**
   * Buat tiket deposit saldo supplier Tokovoucher (/v1/deposit).
   * Khusus Owner.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  @Post('deposit')
  async createDeposit(
    @Body(new ZodValidationPipe(TokovoucherDepositSchema)) dto: TokovoucherDepositDto,
  ) {
    return this.tokovoucherService.createDeposit(dto);
  }

  /**
   * Ambil daftar semua produk dari Tokovoucher (/member/produk/full).
   * Publik untuk katalog frontend.
   */
  @Public()
  @Get('produk/full')
  async getFullProductList() {
    return this.tokovoucherService.getFullProductList();
  }

  /**
   * Ambil produk berdasarkan kode/prefix (/produk/code?kode=...).
   */
  @Public()
  @Get('produk/code')
  async getProductByCodeQuery(
    @Query(new ZodValidationPipe(TokovoucherProdukCodeSchema)) dto: TokovoucherProdukCodeDto,
  ) {
    return this.tokovoucherService.getProductByCode(dto.kode);
  }

  @Public()
  @Get('produk/code/:kode')
  async getProductByCodeParam(@Param('kode') kode: string) {
    return this.tokovoucherService.getProductByCode(kode);
  }

  @Public()
  @Get('produk/category')
  async getCategories() {
    return this.tokovoucherService.getCategories();
  }

  @Public()
  @Get('produk/operator')
  async getOperators(
    @Query(new ZodValidationPipe(TokovoucherOperatorQuerySchema)) query: { id: string },
  ) {
    return this.tokovoucherService.getOperators(query.id);
  }

  @Public()
  @Get('produk/jenis')
  async getJenis(
    @Query(new ZodValidationPipe(TokovoucherJenisQuerySchema)) query: { id: string },
  ) {
    return this.tokovoucherService.getJenis(query.id);
  }

  @Public()
  @Get('produk/list')
  async getProductsByJenis(
    @Query(new ZodValidationPipe(TokovoucherProdukListQuerySchema)) query: { id_jenis: string },
  ) {
    return this.tokovoucherService.getProductsByJenis(query.id_jenis);
  }

  /**
   * Proses transaksi top-up ke Tokovoucher (/v1/transaksi).
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  @Post('transaksi')
  async createTransaction(
    @Body(new ZodValidationPipe(TokovoucherTransaksiSchema)) dto: TokovoucherTransaksiDto,
  ) {
    return this.tokovoucherService.createTransaction(dto);
  }

  /**
   * Cek status transaksi di Tokovoucher (/v1/transaksi/status).
   */
  @UseGuards(JwtAuthGuard)
  @Get('transaksi/status')
  async checkTransactionStatus(
    @Query(new ZodValidationPipe(TokovoucherStatusQuerySchema)) query: { ref_id: string },
  ) {
    return this.tokovoucherService.checkTransactionStatus(query.ref_id);
  }

  /**
   * Webhook callback status transaksi dari Tokovoucher (IP 188.166.243.56).
   */
  @Public()
  @Post('webhook')
  async handleWebhook(
    @Body() payload: any,
    @Headers('x-tokovoucher-authorization') authHeader?: string,
  ) {
    return this.tokovoucherService.handleWebhook(payload, authHeader);
  }
}
