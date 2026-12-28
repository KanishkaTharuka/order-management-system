import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import { financeEntries, financeSettings, orders, products } from '../db/schema';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
  PRIVATEPROFIT_DB_PATH: ':memory:',
};

describe('Step 4: DISPATCHED status & automatic stock/income/expense (SQLite)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  function seedOrder(overrides: Partial<typeof orders.$inferInsert> = {}) {
    const db = getDb();
    const id = crypto.randomUUID();
    db.insert(orders)
      .values({
        id,
        orderId: 'TT-950',
        dedupeKey: 'dedupe-950',
        customerName: 'Nimal Perera',
        phoneNumber: '0771234567',
        address: '10 Main St',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Colombo',
        product: '  glow serum  ',
        quantity: 1,
        orderAmountCents: 95000,
        status: 'CONFIRMED',
        priority: 'MEDIUM',
        callOutcome: 'ANSWERED',
        notes: '',
        version: 1,
        ...overrides,
      })
      .run();
    return id;
  }

  function seedProduct(overrides: Partial<typeof products.$inferInsert> = {}) {
    const db = getDb();
    const id = crypto.randomUUID();
    db.insert(products)
      .values({
        id,
        name: 'Glow Serum',
        costPriceCents: 37500,
        sellingPriceCents: 95000,
        stockQuantity: 10,
        ...overrides,
      })
      .run();
    return id;
  }

  function seedSettings(packagingCostCents = 2000, shippingFeeCents = 30000) {
    const db = getDb();
    db.insert(financeSettings)
      .values({
        id: crypto.randomUUID(),
        key: 'DEFAULT',
        packagingCostCents,
        shippingFeeCents,
      })
      .run();
  }

  it('dispatches order atomically: reduces stock, creates 4 finance entries, and locks order', async () => {
    const orderId = seedOrder();
    const productId = seedProduct();
    seedSettings(2000, 30000);

    const res = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED', expectedVersion: 1 });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DISPATCHED');
    expect(res.body.financeRecorded).toBe(true);
    expect(res.body.dispatchedAt).not.toBeNull();
    expect(res.body.version).toBe(2);

    const db = getDb();
    const updatedProduct = db.select().from(products).where(eq(products.id, productId)).get();
    expect(updatedProduct?.stockQuantity).toBe(9);

    const entries = db.select().from(financeEntries).all();
    expect(entries).toHaveLength(4);
    const byCat = Object.fromEntries(entries.map((e) => [e.category, e.amountCents]));
    expect(byCat['Order Sales']).toBe(125000);
    expect(byCat['Product Cost']).toBe(37500);
    expect(byCat['Packaging']).toBe(2000);
    expect(byCat['Courier']).toBe(30000);
  });

  it('is idempotent on repeat DISPATCHED update when financeRecorded is already true', async () => {
    const orderId = seedOrder();
    const productId = seedProduct();
    seedSettings(2000, 30000);

    await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    const repeat = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(repeat.status).toBe(200);
    expect(repeat.body.version).toBe(2);

    const db = getDb();
    expect(db.select().from(financeEntries).all()).toHaveLength(4);
    expect(db.select().from(products).where(eq(products.id, productId)).get()?.stockQuantity).toBe(9);
  });

  it('blocks dispatch with 400 PRODUCT_NOT_FOUND and 400 INSUFFICIENT_STOCK without mutating DB', async () => {
    const missingOrderId = seedOrder({ product: 'Unknown Item' });
    const missingRes = await request(app)
      .patch(`/api/v1/orders/${missingOrderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.error).toBe('PRODUCT_NOT_FOUND');

    const lowStockOrderId = seedOrder({
      orderId: 'TT-951',
      dedupeKey: 'dk-951',
      product: 'Glow Serum',
      quantity: 5,
    });
    seedProduct({ stockQuantity: 2 });

    const lowStockRes = await request(app)
      .patch(`/api/v1/orders/${lowStockOrderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });
    expect(lowStockRes.status).toBe(400);
    expect(lowStockRes.body.error).toBe('INSUFFICIENT_STOCK');
    expect(getDb().select().from(financeEntries).all()).toHaveLength(0);
  });

  it('falls back to product.sellingPriceCents * qty when orderAmount is 0, and blocks if both are 0', async () => {
    const orderId = seedOrder({ orderAmountCents: 0, quantity: 2 });
    seedProduct({ sellingPriceCents: 150000, costPriceCents: 50000, stockQuantity: 10 });
    seedSettings(0, 0);

    const res = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(res.status).toBe(200);
    expect(res.body.orderAmount).toBe(3000);

    const zeroOrderId = seedOrder({
      orderId: 'TT-ZERO',
      dedupeKey: 'dk-zero',
      product: 'Free Item',
      orderAmountCents: 0,
    });
    seedProduct({ name: 'Free Item', sellingPriceCents: 0, stockQuantity: 5 });

    const zeroRes = await request(app)
      .patch(`/api/v1/orders/${zeroOrderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });
    expect(zeroRes.status).toBe(400);
    expect(zeroRes.body.error).toBe('NO_SELLING_PRICE');
  });

  it('locks status, quantity, orderAmount, and product after dispatch while allowing notes/callOutcome edits', async () => {
    const orderId = seedOrder();
    seedProduct();
    seedSettings();

    await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    const lockedQty = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ quantity: 3 });
    expect(lockedQty.status).toBe(400);
    expect(lockedQty.body.error).toBe('ORDER_LOCKED');

    const lockedStatus = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'CANCELLED' });
    expect(lockedStatus.status).toBe(400);
    expect(lockedStatus.body.error).toBe('ORDER_LOCKED');

    const notesRes = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ notes: 'Handed to courier' });
    expect(notesRes.status).toBe(200);
    expect(notesRes.body.notes).toBe('Handed to courier');
  });
});
