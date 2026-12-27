import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Role, GameCode, ProductType, TransactionStatus, PaymentStatus, PaymentMethodCode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  async seed() {
    this.logger.log('Memulai database seeding...');

    await this.seedUsers();
    await this.seedGames();
    await this.seedSuppliers();
    await this.seedProducts();
    await this.seedTransactionsAndPayments();

    this.logger.log('Database seeding selesai.');
  }

  /* ------------------------------------------------------------------ */
  /* Users + profiles (owner, admin, reseller, customer)               */
  /* ------------------------------------------------------------------ */
  async seedUsers() {
    const users = [
      {
        email: 'owner@dkstore.local',
        password: 'owner123',
        name: 'Pemilik Utama',
        role: Role.OWNER,
        phone: '081234567890',
      },
      {
        email: 'admin@dkstore.local',
        password: 'admin123',
        name: 'Administrator',
        role: Role.ADMIN,
        phone: '081234567891',
      },
      {
        email: 'reseller@dkstore.local',
        password: 'reseller123',
        name: 'Aldi Gaming Shop',
        role: Role.RESELLER,
        phone: '081234567892',
      },
      {
        email: 'customer@dkstore.local',
        password: 'customer123',
        name: 'Rizky Pratama',
        role: Role.CUSTOMER,
        phone: '081234567893',
      },
      {
        email: 'siti@dkstore.local',
        password: 'customer123',
        name: 'Siti Rahma',
        role: Role.CUSTOMER,
        phone: '085711223344',
      },
    ];

    const createdUsers: Record<string, any> = {};

    for (const u of users) {
      const existing = await this.prisma.user.findUnique({ where: { email: u.email } });
      if (existing) {
        this.logger.log(`User sudah ada: ${u.email}`);
        createdUsers[u.email] = existing;
        continue;
      }

      const hashedPassword = await bcrypt.hash(u.password, 10);
      const user = await this.prisma.user.create({
        data: {
          email: u.email,
          password: hashedPassword,
          name: u.name,
          phone: u.phone,
          role: u.role,
          isActive: true,
        },
        select: { id: true, email: true, name: true, role: true },
      });

      this.logger.log(`User baru dibuat: ${u.email} / ${u.password} (${u.role})`);
      createdUsers[u.email] = user;
    }

    // Owner profile
    const ownerUser = createdUsers['owner@dkstore.local'];
    if (ownerUser) {
      const existingOwner = await this.prisma.owner.findUnique({
        where: { userId: ownerUser.id },
      });
      if (!existingOwner) {
        await this.prisma.owner.create({ data: { userId: ownerUser.id } });
        this.logger.log('Owner profile dibuat.');
      }
    }

    // Admin profile
    const adminUser = createdUsers['admin@dkstore.local'];
    if (adminUser) {
      const existingAdmin = await this.prisma.admin.findUnique({
        where: { userId: adminUser.id },
      });
      if (!existingAdmin) {
        await this.prisma.admin.create({ data: { userId: adminUser.id } });
        this.logger.log('Admin profile dibuat.');
      }
    }

    // Reseller profile + balance
    const resellerUser = createdUsers['reseller@dkstore.local'];
    if (resellerUser) {
      const existingReseller = await this.prisma.reseller.findUnique({
        where: { userId: resellerUser.id },
      });
      if (!existingReseller) {
        await this.prisma.reseller.create({
          data: {
            userId: resellerUser.id,
            balance: 500000, // Rp 500.000
            totalProfit: 0,
            isActive: true,
          },
        });
        this.logger.log('Reseller profile + saldo dibuat.');
      }
    }

    return createdUsers;
  }

  /* ------------------------------------------------------------------ */
  /* Games                                                              */
  /* ------------------------------------------------------------------ */
  async seedGames() {
    const games = [
      { code: GameCode.MOBILE_LEGENDS, name: 'Mobile Legends', slug: 'mobile-legends' },
      { code: GameCode.FREE_FIRE, name: 'Free Fire', slug: 'free-fire' },
      { code: GameCode.PUBG_MOBILE, name: 'PUBG Mobile', slug: 'pubg-mobile' },
      { code: GameCode.HONOR_OF_KING, name: 'Honor of King', slug: 'honor-of-king' },
      { code: GameCode.MAGIC_CHESS, name: 'Magic Chess', slug: 'magic-chess' },
      { code: GameCode.POINT_BLANK, name: 'Point Blank', slug: 'point-blank' },
      { code: GameCode.ROBLOX, name: 'Roblox', slug: 'roblox' },
    ];

    const createdGames: Record<string, any> = {};

    for (const g of games) {
      const existing = await this.prisma.game.findUnique({ where: { code: g.code } });
      if (existing) {
        this.logger.log(`Game sudah ada: ${g.name}`);
        createdGames[g.code] = existing;
        continue;
      }

      const game = await this.prisma.game.create({
        data: { code: g.code, name: g.name, slug: g.slug, isActive: true },
      });
      this.logger.log(`Game baru dibuat: ${g.name}`);
      createdGames[g.code] = game;
    }

    return createdGames;
  }

  /* ------------------------------------------------------------------ */
  /* Suppliers + balances                                               */
  /* ------------------------------------------------------------------ */
  async seedSuppliers() {
    const suppliers = [
      { name: 'Supplier ML', code: 'SUPPLIER_ML', baseUrl: 'https://api.supplier-ml.example' },
      { name: 'Supplier FF', code: 'SUPPLIER_FF', baseUrl: 'https://api.supplier-ff.example' },
      { name: 'Supplier PUBG', code: 'SUPPLIER_PUBG', baseUrl: 'https://api.supplier-pubg.example' },
      { name: 'Supplier Umum', code: 'SUPPLIER_GENERAL', baseUrl: 'https://api.supplier-general.example' },
    ];

    const createdSuppliers: Record<string, any> = {};

    for (const s of suppliers) {
      const existing = await this.prisma.supplier.findUnique({ where: { code: s.code } });
      if (existing) {
        this.logger.log(`Supplier sudah ada: ${s.name}`);
        createdSuppliers[s.code] = existing;
        continue;
      }

      const supplier = await this.prisma.supplier.create({
        data: {
          name: s.name,
          code: s.code,
          apiKey: null,
          apiSecret: null,
          baseUrl: s.baseUrl,
          isActive: true,
        },
      });

      await this.prisma.supplierBalance.create({
        data: {
          supplierId: supplier.id,
          balance: 10000000, // Rp 10.000.000
          currency: 'IDR',
        },
      });

      this.logger.log(`Supplier baru dibuat: ${s.name} (saldo Rp 10.000.000)`);
      createdSuppliers[s.code] = supplier;
    }

    return createdSuppliers;
  }

  /* ------------------------------------------------------------------ */
  /* Products                                                           */
  /* ------------------------------------------------------------------ */
  async seedProducts() {
    const games = await this.prisma.game.findMany();
    const gameMap: Record<string, any> = {};
    for (const g of games) gameMap[g.code] = g;

    const products = [
      // Mobile Legends
      {
        gameCode: GameCode.MOBILE_LEGENDS,
        name: 'ML 86 Diamond',
        type: ProductType.DIAMOND,
        nominal: 86,
        description: 'Diamond Mobile Legends 86',
        customerPrice: 21500,
        resellerPrice: 19800,
        ownerMargin: 2100,
        isPopular: true,
      },
      {
        gameCode: GameCode.MOBILE_LEGENDS,
        name: 'ML 220 Diamond',
        type: ProductType.DIAMOND,
        nominal: 220,
        description: 'Diamond Mobile Legends 220',
        customerPrice: 42800,
        resellerPrice: 39500,
        ownerMargin: 4200,
        isPopular: false,
      },
      {
        gameCode: GameCode.MOBILE_LEGENDS,
        name: 'ML Weekly Pass',
        type: ProductType.MEMBERSHIP,
        nominal: 7,
        description: 'Weekly Diamond Pass ML 7 hari',
        customerPrice: 15000,
        resellerPrice: 13800,
        ownerMargin: 1500,
        isPopular: false,
      },
      // Free Fire
      {
        gameCode: GameCode.FREE_FIRE,
        name: 'FF 100 Diamond',
        type: ProductType.DIAMOND,
        nominal: 100,
        description: 'Diamond Free Fire 100',
        customerPrice: 13000,
        resellerPrice: 12000,
        ownerMargin: 1300,
        isPopular: true,
      },
      {
        gameCode: GameCode.FREE_FIRE,
        name: 'FF 220 Diamond',
        type: ProductType.DIAMOND,
        nominal: 220,
        description: 'Diamond Free Fire 220',
        customerPrice: 26000,
        resellerPrice: 24000,
        ownerMargin: 2600,
        isPopular: false,
      },
      // PUBG Mobile
      {
        gameCode: GameCode.PUBG_MOBILE,
        name: 'PUBG 325 UC',
        type: ProductType.UC,
        nominal: 325,
        description: 'UC PUBG Mobile 325',
        customerPrice: 60000,
        resellerPrice: 55000,
        ownerMargin: 6000,
        isPopular: true,
      },
      {
        gameCode: GameCode.PUBG_MOBILE,
        name: 'PUBG 660 UC',
        type: ProductType.UC,
        nominal: 660,
        description: 'UC PUBG Mobile 660',
        customerPrice: 120000,
        resellerPrice: 110000,
        ownerMargin: 12000,
        isPopular: false,
      },
    ];

    for (const p of products) {
      const game = gameMap[p.gameCode];
      if (!game) {
        this.logger.error(`Game tidak ditemukan untuk produk: ${p.name}`);
        continue;
      }

      const existing = await this.prisma.product.findFirst({
        where: { gameId: game.id, name: p.name },
      });
      if (existing) {
        this.logger.log(`Produk sudah ada: ${p.name}`);
        continue;
      }

      await this.prisma.product.create({
        data: {
          gameId: game.id,
          name: p.name,
          type: p.type,
          nominal: p.nominal,
          description: p.description,
          customerPrice: p.customerPrice,
          resellerPrice: p.resellerPrice,
          ownerMargin: p.ownerMargin,
          isActive: true,
          isPopular: p.isPopular,
        },
      });
      this.logger.log(`Produk baru dibuat: ${p.name}`);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Transactions + Payments                                            */
  /* ------------------------------------------------------------------ */
  async seedTransactionsAndPayments() {
    const users = await this.prisma.user.findMany({ where: { role: Role.CUSTOMER } });
    const reseller = await this.prisma.user.findFirst({ where: { role: Role.RESELLER } });
    const games = await this.prisma.game.findMany();
    const products = await this.prisma.product.findMany();

    if (users.length === 0 || games.length === 0 || products.length === 0) {
      this.logger.warn('Melewati seeding transaksi: data user/game/produk belum lengkap.');
      return;
    }

    const mlGame = games.find((g) => g.code === GameCode.MOBILE_LEGENDS)!;
    const ffGame = games.find((g) => g.code === GameCode.FREE_FIRE)!;
    const pubgGame = games.find((g) => g.code === GameCode.PUBG_MOBILE)!;

    const mlProducts = products.filter((p) => p.gameId === mlGame.id);
    const ffProducts = products.filter((p) => p.gameId === ffGame.id);
    const pubgProducts = products.filter((p) => p.gameId === pubgGame.id);

    const customer = users[0];
    const customer2 = users[1] || users[0];
    const resellerUser = reseller || users[0];

    const now = new Date();

    const transactions = [
      {
        user: customer,
        game: mlGame,
        product: mlProducts[0],
        userGameId: '88219044',
        userServerId: '2145',
        customerPrice: 21500,
        resellerPrice: 19800,
        ownerMargin: 2100,
        status: TransactionStatus.SUCCESS,
        paymentStatus: PaymentStatus.SUCCESS,
        method: PaymentMethodCode.QRIS,
        methodDetail: 'QRIS Instan',
        amount: 21500,
        createdAtOffset: -2, // 2 hari yang lalu
      },
      {
        user: customer,
        game: ffGame,
        product: ffProducts[0],
        userGameId: '2901847712',
        customerPrice: 13000,
        resellerPrice: 12000,
        ownerMargin: 1300,
        status: TransactionStatus.SUCCESS,
        paymentStatus: PaymentStatus.SUCCESS,
        method: PaymentMethodCode.E_WALLET,
        methodDetail: 'OVO',
        amount: 13000,
        createdAtOffset: -1,
      },
      {
        user: customer2,
        game: pubgGame,
        product: pubgProducts[0],
        userGameId: '551234567',
        customerPrice: 60000,
        resellerPrice: 55000,
        ownerMargin: 6000,
        status: TransactionStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        method: PaymentMethodCode.BANK_TRANSFER,
        methodDetail: 'BCA Virtual Account',
        amount: 60000,
        createdAtOffset: 0,
      },
      {
        user: customer,
        game: mlGame,
        product: mlProducts[2], // Weekly Pass
        userGameId: '77102933',
        userServerId: '1002',
        customerPrice: 15000,
        resellerPrice: 13800,
        ownerMargin: 1500,
        status: TransactionStatus.FAILED,
        paymentStatus: PaymentStatus.FAILED,
        method: PaymentMethodCode.QRIS,
        methodDetail: 'QRIS Instan',
        amount: 15000,
        failedReason: 'Pembayaran tidak terverifikasi dalam waktu yang ditentukan.',
        createdAtOffset: -3,
      },
      {
        user: resellerUser,
        game: ffGame,
        product: ffProducts[1],
        userGameId: 'reseller_ff_001',
        customerPrice: 26000,
        resellerPrice: 24000,
        ownerMargin: 2600,
        status: TransactionStatus.SUCCESS,
        paymentStatus: PaymentStatus.SUCCESS,
        method: PaymentMethodCode.RESELLER_BALANCE,
        methodDetail: 'Saldo Reseller',
        amount: 24000,
        createdAtOffset: 0,
      },
    ];

    for (const t of transactions) {
      const existing = await this.prisma.transaction.findFirst({
        where: {
          userId: t.user.id,
          productId: t.product.id,
          userGameId: t.userGameId,
          createdAt: {
            gte: new Date(now.getTime() + t.createdAtOffset * 86400000 - 3600000),
            lte: new Date(now.getTime() + t.createdAtOffset * 86400000 + 3600000),
          },
        },
      });
      if (existing) {
        this.logger.log(`Transaksi sudah ada: ${existing.orderNumber}`);
        continue;
      }

      const orderNumber = `TOP-${this.formatDate(new Date(now.getTime() + t.createdAtOffset * 86400000))}-${Math.floor(1000 + Math.random() * 9000)}`;

      const transaction = await this.prisma.transaction.create({
        data: {
          orderNumber,
          userId: t.user.id,
          gameId: t.game.id,
          productId: t.product.id,
          userGameId: t.userGameId,
          userServerId: t.userServerId,
          customerPrice: t.customerPrice,
          resellerId: t.user.role === Role.RESELLER ? t.user.id : undefined,
          resellerPrice: t.resellerPrice,
          ownerProfit: t.ownerMargin,
          status: t.status,
          paymentStatus: t.paymentStatus,
          failedReason: t.failedReason,
          processedAt: t.status === TransactionStatus.SUCCESS ? new Date(now.getTime() + t.createdAtOffset * 86400000 + 300000) : null,
        },
      });

      await this.prisma.payment.create({
        data: {
          transactionId: transaction.id,
          method: t.method,
          methodDetail: t.methodDetail,
          amount: t.amount,
          status: t.paymentStatus,
          verifiedAt: t.paymentStatus === PaymentStatus.SUCCESS ? new Date(now.getTime() + t.createdAtOffset * 86400000 + 300000) : null,
        },
      });

      this.logger.log(`Transaksi & pembayaran dibuat: ${orderNumber}`);
    }
  }

  private formatDate(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getFullYear())}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  }
}
