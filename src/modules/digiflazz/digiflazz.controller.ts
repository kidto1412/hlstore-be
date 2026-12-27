import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  UseGuards,
} from '@nestjs/common';
import { DigiflazzService } from './digiflazz.service';
import { DigiflazzPriceListDto, DigiflazzPriceListSchema } from './dto/digiflazz.dto';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';

@Controller('digiflazz')
export class DigiflazzController {
  constructor(private readonly digiflazzService: DigiflazzService) {}

  /**
   * Ambil daftar harga produk dari Digiflazz (pricelist).
   * Endpoint ini publik karena cuma menampilkan katalog harga supplier.
   */
  @Public()
  @Get('pricelist')
  async getPriceList(
    @Query(new ZodValidationPipe(DigiflazzPriceListSchema)) dto: DigiflazzPriceListDto,
  ) {
    return this.digiflazzService.getPriceList(dto);
  }

  /**
   * Ambil daftar harga produk dari Digiflazz via POST (body).
   */
  @Public()
  @Post('pricelist')
  async getPriceListPost(
    @Body(new ZodValidationPipe(DigiflazzPriceListSchema)) dto: DigiflazzPriceListDto,
  ) {
    return this.digiflazzService.getPriceList(dto);
  }

  /**
   * Endpoint admin/owner untuk sinkronisasi katalog game dari Digiflazz
   * ke database lokal.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  @Post('sync-catalog')
  async syncCatalog(
    @Body(new ZodValidationPipe(DigiflazzPriceListSchema)) dto: DigiflazzPriceListDto,
  ) {
    const result = await this.digiflazzService.getPriceList(dto);
    return {
      status: true,
      message: 'Katalog Digiflazz disinkronkan',
      data: result.data,
    };
  }

  /**
   * Ambil harga produk spesifik dari Digiflazz berdasarkan buyer_sku_code.
   * Digiflazz best practice: ketika pelanggan sudah memilih produk, gunakan
   * API Pricelist dengan kode produk spesifik untuk dapatkan harga terbaru
   * sebelum menampilkan markup ke pelanggan.
   */
  @Public()
  @Get('pricelist/:code')
  async getProductPriceByCode(
    @Param('code') code: string,
  ) {
    return this.digiflazzService.getProductPriceByCode(code);
  }
}
