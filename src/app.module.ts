import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './modules/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { GamesModule } from './modules/games/games.module';
import { ProductsModule } from './modules/products/products.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ResellersModule } from './modules/resellers/resellers.module';
import { AdminsModule } from './modules/admins/admins.module';
import { OwnersModule } from './modules/owners/owners.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { NewsModule } from './modules/news/news.module';
import { SeedModule } from './modules/seed/seed.module';
// Dinonaktifkan sementara — utamakan Tokovoucher API
// import { DigiflazzModule } from './modules/digiflazz/digiflazz.module';
import { TokovoucherModule } from './modules/tokovoucher/tokovoucher.module';
import { FintarModule } from './modules/fintar/fintar.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development.local', '.env'],
    }),
    PrismaModule,
    SeedModule,
    AuthModule,
    UsersModule,
    GamesModule,
    ProductsModule,
    TransactionsModule,
    SuppliersModule,
    PaymentsModule,
    ResellersModule,
    AdminsModule,
    OwnersModule,
    NotificationsModule,
    NewsModule,
    // DigiflazzModule,
    TokovoucherModule,
    FintarModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
