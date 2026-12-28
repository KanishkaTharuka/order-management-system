import crypto from 'crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import { orders } from '../db/schema';
import { createProductSchema, updateProductSchema } from '../validators/productValidators';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
  PRIVATEPROFIT_DB_PATH: ':memory:',
};

describe('Product Zod validators and SQLite /api/v1/products routes', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('validates createProductSchema and updateProductSchema with Zod', () => {
    expect(
      createProductSchema.safeParse({
        name: 'Ring Light',
        costPriceCents: 350000,
        sellingPriceCents: 450000,
        stockQuantity: 0,
      }).success,
    ).toBe(true);

    const minimalParsed = createProductSchema.safeParse({
      name: 'Serum',
      sellingPriceCents: 95000,
    });
    expect(minimalParsed.success).toBe(true);
    if (minimalParsed.success) {
      expect(minimalParsed.data.costPriceCents).toBe(0);
      expect(minimalParsed.data.stockQuantity).toBe(0);
    }

    expect(
      createProductSchema.safeParse({
        name: 'Ring Light',
        sellingPriceCents: -10,
      }).success,
    ).toBe(false);

    expect(
      createProductSchema.safeParse({
        name: 'Ring Light',
        costPriceCents: -1,
        stockQuantity: 5,
      }).success,
    ).toBe(false);

    expect(
      createProductSchema.safeParse({
        name: 'Ring Light',
        costPriceCents: 100.5,
        stockQuantity: 5,
      }).success,
    ).toBe(false);

    expect(
      createProductSchema.safeParse({
        name: 'Ring Light',
        costPriceCents: 1000,
        stockQuantity: 2.5,
      }).success,
    ).toBe(false);

    expect(updateProductSchema.safeParse({}).success).toBe(false);
    expect(updateProductSchema.safeParse({ stockQuantity: 12 }).success).toBe(true);
  });

  it('returns 503 when SQLite is not initialized', async () => {
    closeSqliteDatabase();
    const res = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('DATABASE_UNAVAILABLE');
  });

  it('lists, creates, updates products and rejects case-insensitive duplicates', async () => {
    const createRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({
        name: 'Glow Serum',
        costPriceCents: 125000,
        sellingPriceCents: 250000,
        stockQuantity: 10,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('Glow Serum');
    expect(createRes.body.sellingPriceCents).toBe(250000);

    const dupRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'glow serum' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error).toBe('DUPLICATE_PRODUCT');

    const patchRes = await request(app)
      .patch(`/api/v1/products/${createRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ sellingPriceCents: 260000, stockQuantity: 15 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.sellingPriceCents).toBe(260000);
    expect(patchRes.body.stockQuantity).toBe(15);

    const listRes = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
  });

  it('returns unmatched order product names sorted by count desc', async () => {
    const db = getDb();
    await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'Glow Serum' });

    const base = {
      dedupeKey: 'dk',
      customerName: 'A',
      phoneNumber: '0771234567',
      address: 'Addr',
      province: 'Western',
      district: 'Colombo',
      city: 'Colombo',
      quantity: 1,
      orderAmountCents: 100000,
    };
    db.insert(orders)
      .values([
        { id: crypto.randomUUID(), orderId: 'O1', ...base, product: 'glow serum' },
        { id: crypto.randomUUID(), orderId: 'O2', ...base, product: 'Ring Light' },
        { id: crypto.randomUUID(), orderId: 'O3', ...base, product: 'ring light' },
        { id: crypto.randomUUID(), orderId: 'O4', ...base, product: 'Tripod' },
      ])
      .run();

    const res = await request(app)
      .get('/api/v1/products/unmatched-order-names')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { name: 'Ring Light', orderCount: 2 },
      { name: 'Tripod', orderCount: 1 },
    ]);
  });
});
