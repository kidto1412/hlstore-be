import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import * as https from 'https';
import { IncomingMessage } from 'http';
import { DigiflazzPriceListDto } from './dto/digiflazz.dto';

interface CacheEntry {
  data: any;
  expiry: number;
}

@Injectable()
export class DigiflazzService {
  private readonly logger = new Logger(DigiflazzService.name);

  // Cache TTL: 5 menit (300 detik) untuk daftar semua produk (best practice Digiflazz)
  private readonly CACHE_TTL_MS = 5 * 60 * 1000;
  private readonly cache = new Map<string, CacheEntry>();

  /** Deteksi response rate limit dari Digiflazz (rc: "83") */
  private isRateLimitError(response: any): boolean {
    return response?.data?.rc === '83' || response?.data?.message?.includes('limitasi');
  }

  constructor(private readonly configService: ConfigService) {}

  private get username(): string {
    return this.configService.get<string>('DIGIFLAZZ_USERNAME', '');
  }

  private get apiKey(): string {
    return this.configService.get<string>('DIGIFLAZZ_API_KEY', '');
  }

  private get baseUrl(): string {
    return this.configService.get<string>(
      'DIGIFLAZZ_BASE_URL',
      'https://api.digiflazz.com/v1',
    );
  }

  /**
   * Menghasilkan MD5 signature untuk Digiflazz API.
   * Rumus: md5(username + apiKey + command)
   * Selalu gunakan "pricelist" sebagai command untuk sign.
   */
  private generateSign(command: string): string {
    const raw = `${this.username}${this.apiKey}${command}`;
    return createHash('md5').update(raw).digest('hex');
  }

  /**
   * Generate cache key berdasarkan parameter request.
   * Setiap kombinasi parameter memiliki cache terpisah.
   */
  private getCacheKey(dto: DigiflazzPriceListDto): string {
    const parts = [
      dto.cmd,
      dto.code || '',
      dto.category || '',
      dto.brand || '',
      dto.type || '',
    ];
    return parts.join('|');
  }

  /**
   * Memanggil Digiflazz API untuk daftar harga (pricelist).
   * Menggunakan cache dengan TTL 5 menit untuk menghindari rate limit.
   * Digiflazz best practice: update harga all produk maksimal 1x per 5 menit.
   */
  async getPriceList(dto: DigiflazzPriceListDto) {
    const cacheKey = this.getCacheKey(dto);
    const now = Date.now();

    // Cek cache terlebih dahulu
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiry > now) {
      this.logger.log(`Cache HIT: ${cacheKey}`);
      // Jika cached data adalah rate limit error, abaikan cache dan coba API fresh
      if (this.isRateLimitError(cached.data)) {
        this.logger.warn(
          `Cache berisi rate limit error, melewati cache untuk ${cacheKey}`,
        );
      } else {
        return {
          status: true,
          message: 'Data dari cache Digiflazz',
          data: cached.data,
          username: this.username,
          sign: this.generateSign('pricelist'),
          cmd: dto.cmd,
          timestamp: new Date().toISOString(),
          cached: true,
        };
      }
    }

    this.logger.log(`Cache MISS: ${cacheKey}, memanggil Digiflazz API`);

    // Sign selalu menggunakan "pricelist" sebagai command
    const sign = this.generateSign('pricelist');

    const payload = {
      cmd: dto.cmd,
      username: this.username,
      sign,
      ...(dto.code && { code: dto.code }),
      ...(dto.category && { category: dto.category }),
      ...(dto.brand && { brand: dto.brand }),
      ...(dto.type && { type: dto.type }),
    };

    try {
      const response = await this.postToDigiflazz('/price-list', payload);

      // Jika response adalah rate limit error, jangan cache — coba lagi besok/berikutnya
      if (this.isRateLimitError(response)) {
        this.logger.warn(
          `Digiflazz rate limit (rc:83), tidak mencache response untuk ${cacheKey}`,
        );
        return {
          status: false,
          message: response.data.message || 'Rate limit tercapai di Digiflazz',
          data: response,
          username: this.username,
          sign,
          cmd: dto.cmd,
          timestamp: new Date().toISOString(),
          cached: false,
          rateLimited: true,
        };
      }

      // Simpan ke cache dengan expiry 5 menit (hanya response sukses)
      this.cache.set(cacheKey, {
        data: response,
        expiry: now + this.CACHE_TTL_MS,
      });

      this.logger.log(`Cache SET: ${cacheKey}, expiry in ${this.CACHE_TTL_MS / 1000} detik`);

      return {
        status: true,
        message: 'Berhasil mengambil daftar harga dari Digiflazz',
        data: response,
        username: this.username,
        sign,
        cmd: dto.cmd,
        timestamp: new Date().toISOString(),
        cached: false,
      };
    } catch (error: any) {
      this.logger.error('Digiflazz API error:', error.message);

      // Jika API error, coba ambil dari cache jika ada (dan bukan rate limit error)
      const cached = this.cache.get(cacheKey);
      if (cached && !this.isRateLimitError(cached.data)) {
        this.logger.warn(
          `API error, mengembalikan cache expired untuk ${cacheKey}`,
        );
        return {
          status: true,
          message: 'Data dari cache (Digiflazz sedang rate limit)',
          data: cached.data,
          username: this.username,
          sign: this.generateSign('pricelist'),
          cmd: dto.cmd,
          timestamp: new Date().toISOString(),
          cached: true,
          stale: true,
        };
      }

      throw new NotFoundException(
        `Gagal mengambil daftar harga Digiflazz: ${error.message}`,
      );
    }
  }

  /**
   * Ambil detail harga produk spesifik dari Digiflazz berdasarkan buyer_sku_code.
   * Digiflazz best practice: ketika pelanggan sudah memilih produk, gunakan
   * API Pricelist dengan kode produk spesifik untuk dapatkan harga terbaru
   * sebelum menampilkan markup ke pelanggan.
   * Tidak menggunakan cache agar harga selalu terkini saat transaksi.
   */
  async getProductPriceByCode(code: string) {
    const sign = this.generateSign('pricelist');

    const payload = {
      cmd: 'prepaid',
      username: this.username,
      sign,
      code,
    };

    this.logger.log(`Calling Digiflazz pricelist by code: ${code}, sign=${sign}`);

    try {
      const response = await this.postToDigiflazz('/price-list', payload);

      return {
        status: true,
        message: 'Berhasil mengambil harga produk dari Digiflazz',
        data: response,
        username: this.username,
        sign,
        code,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      this.logger.error('Digiflazz API error (product by code):', error.message);
      throw new NotFoundException(
        `Gagal mengambil harga produk ${code} dari Digiflazz: ${error.message}`,
      );
    }
  }

  /**
   * HTTP POST ke Digiflazz API menggunakan native https module.
   */
  private postToDigiflazz(path: string, body: Record<string, any>): Promise<any> {
    return new Promise((resolve, reject) => {
      const url = new URL(`${this.baseUrl}${path}`);
      const postData = JSON.stringify(body);

      const options = {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData),
        },
      };

      const req = https.request(options, (res: IncomingMessage) => {
        let data = '';
        res.on('data', (chunk: string) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode! >= 400) {
              reject(new Error(parsed.message || `HTTP ${res.statusCode}`));
            } else {
              resolve(parsed);
            }
          } catch (err) {
            reject(new Error(`Invalid JSON response: ${data.slice(0, 200)}`));
          }
        });
      });

      req.on('error', (err: Error) => {
        reject(err);
      });

      req.write(postData);
      req.end();
    });
  }
}
