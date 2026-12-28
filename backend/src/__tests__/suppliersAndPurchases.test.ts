import crypto from 'crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, initSqliteDatabase } from '../db/client';
import {
  createStockPurchaseSchema,
  updateStockPurchaseSchema,
} from '../validators/stockPurchaseValidators';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
  PRIVATEPROFIT_DB_PATH: ':memory:',
};

describe('Suppliers and Stock Purchases API (SQLite)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('validates purchase fields and restricts purchase updates to paymentStatus and notes', () => {
    const valid = createStockPurchaseSchema.safeParse({
      productId: crypto.randomUUID(),
      supplierId: crypto.randomUUID(),
      quantity: 20,
      unitPriceCents: 35000,
      transportCostCents: 50000,
      paymentStatus: 'PAID',
    });
    expect(valid.success).toBe(true);

    expect(
      createStockPurchaseSchema.safeParse({
        productId: crypto.randomUUID(),
        supplierId: crypto.randomUUID(),
        quantity: 0,
        unitPriceCents: 35000,
      }).success,
    ).toBe(false);

    expect(
      createStockPurchaseSchema.safeParse({
        productId: crypto.randomUUID(),
        supplierId: crypto.randomUUID(),
        quantity: 5,
        unitPriceCents: 12.5,
      }).success,
    ).toBe(false);

    expect(
      updateStockPurchaseSchema.safeParse({ paymentStatus: 'UNPAID', notes: 'Pay Friday' })
        .success,
    ).toBe(true);

    expect(
      updateStockPurchaseSchema.safeParse({ quantity: 99, paymentStatus: 'PAID' }).success,
    ).toBe(false);
  });

  it('creates, lists, and archives suppliers via /api/v1/suppliers', async () => {
    const createRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', authHeader)
      .send({ name: 'Lanka Wholesale', phone: '0771234567', notes: 'Pettah' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.isActive).toBe(true);

    const dupRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', authHeader)
      .send({ name: 'lanka wholesale' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error).toBe('DUPLICATE_SUPPLIER');

    const patchRes = await request(app)
      .patch(`/api/v1/suppliers/${createRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.isActive).toBe(false);
  });

  it('creates a purchase in a synchronous transaction and updates product stock (+20) and cost (Rs.375)', async () => {
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'Glow Serum', costPriceCents: 10000, stockQuantity: 5 });
    const supRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', authHeader)
      .send({ name: 'Lanka Wholesale' });

    const purchaseRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', authHeader)
      .send({
        productId: prodRes.body.id,
        supplierId: supRes.body.id,
        quantity: 20,
        unitPriceCents: 35000,
        transportCostCents: 50000,
        paymentStatus: 'UNPAID',
        notes: 'Batch 1',
      });

    expect(purchaseRes.status).toBe(201);
    expect(purchaseRes.body.totalCostCents).toBe(750000);
    expect(purchaseRes.body.productName).toBe('Glow Serum');
    expect(purchaseRes.body.supplierName).toBe('Lanka Wholesale');

    const productsList = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(productsList.body[0].stockQuantity).toBe(25);
    expect(productsList.body[0].costPriceCents).toBe(37500);

    const patchRes = await request(app)
      .patch(`/api/v1/purchases/${purchaseRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ paymentStatus: 'PAID', notes: 'Settled' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.paymentStatus).toBe('PAID');
    expect(patchRes.body.notes).toBe('Settled');
  });

  it('rejects purchases for archived suppliers with 400 ARCHIVED_SUPPLIER without changing stock', async () => {
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'Ring Light', costPriceCents: 10000, stockQuantity: 5 });
    const supRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', authHeader)
      .send({ name: 'Old Supplier' });
    await request(app)
      .patch(`/api/v1/suppliers/${supRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });

    const purchaseRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', authHeader)
      .send({
        productId: prodRes.body.id,
        supplierId: supRes.body.id,
        quantity: 10,
        unitPriceCents: 20000,
      });

    expect(purchaseRes.status).toBe(400);
    expect(purchaseRes.body.error).toBe('ARCHIVED_SUPPLIER');

    const productsList = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(productsList.body[0].stockQuantity).toBe(5);
  });
});
