import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
// @ts-ignore - supertest types not bundled
const request = require('supertest');

describe('AppController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    prisma = app.get(PrismaService);
    await app.init();

    // Seed admin untuk mendapatkan token akses terlindungi
    const hashedAdminPassword = await bcrypt.hash('admin123', 10);
    await prisma.user.upsert({
      where: { email: 'admin@dkstore.local' },
      update: { role: Role.ADMIN, isActive: true },
      create: {
        email: 'admin@dkstore.local',
        name: 'Administrator',
        password: hashedAdminPassword,
        role: Role.ADMIN,
        isActive: true,
      },
    });

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@dkstore.local', password: 'admin123' });
    adminToken = loginRes.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /games harus mengembalikan daftar game (public)', () => {
    return request(app.getHttpServer())
      .get('/games')
      .expect(200)
      .then((res: any) => {
        expect(Array.isArray(res.body)).toBe(true);
        const codes = res.body.map((g: any) => g.code);
        expect(codes).toContain('MOBILE_LEGENDS');
        expect(codes).toContain('FREE_FIRE');
        expect(codes).toContain('PUBG_MOBILE');
      });
  });

  it('GET /games/:code harus mengembalikan detail game (public)', () => {
    return request(app.getHttpServer())
      .get('/games/MOBILE_LEGENDS')
      .expect(200)
      .then((res: any) => {
        expect(res.body.code).toBe('MOBILE_LEGENDS');
        expect(res.body.name).toBe('Mobile Legends');
      });
  });

  it('POST /auth/register harus mendaftar pelanggan baru (public)', () => {
    const uniqueEmail = `e2e-${Date.now()}@test.com`;
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: uniqueEmail,
        password: 'customer123',
        name: 'E2e Customer',
        phone: '081234567890',
        role: 'CUSTOMER',
      })
      .expect(201)
      .then((res: any) => {
        expect(res.body.user.email).toBe(uniqueEmail);
        expect(res.body.user.role).toBe('CUSTOMER');
      });
  });

  it('POST /auth/login harus mengembalikan accessToken', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@dkstore.local', password: 'admin123' })
      .expect(201)
      .then((res: any) => {
        expect(res.body.accessToken).toBeDefined();
      });
  });

  it('POST /auth/login harus gagal dengan password salah', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@dkstore.local', password: 'salah123' })
      .expect(401);
  });

  it('POST /users/seed-admin harus membuat admin (public)', () => {
    return request(app.getHttpServer())
      .post('/users/seed-admin')
      .expect(201)
      .then((res: any) => {
        expect(res.body.email).toBe('admin@dkstore.local');
        expect(res.body.role).toBe('ADMIN');
      });
  });

  it('GET /users (dilindungi JWT + ROLE) harus ditolak tanpa token', () => {
    return request(app.getHttpServer()).get('/users').expect(401);
  });

  it('GET /users (dilindungi JWT + ROLE) harus ditolak untuk customer', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'e2e-customer@test.com', password: 'customer123' })
      .then((loginRes: any) => {
        return request(app.getHttpServer())
          .get('/users')
          .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
          .expect(403);
      });
  });

  it('GET /users harus mengembalikan daftar user untuk admin', () => {
    return request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .then((res: any) => {
        expect(Array.isArray(res.body)).toBe(true);
      });
  });

  it('POST /games/seed (owner only) harus ditolak untuk admin', () => {
    return request(app.getHttpServer())
      .post('/games/seed')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
  });
});
