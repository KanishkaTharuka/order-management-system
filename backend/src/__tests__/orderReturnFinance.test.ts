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

describe('Step 5: Order returns & reversal entries (SQLite)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  async function setupDispatchedOrder() {
    const db = getDb();
    const productId = crypto.randomUUID();
    db.insert(products)
      .values({
        id: productId,
        name: 'Glow Serum',
        costPriceCents: 80000,
        sellingPriceCents: 100000,
        stockQuantity: 10,
      })
      .run();

    db.insert(financeSettings)
      .values({
        id: crypto.randomUUID(),
        key: 'DEFAULT',
        packagingCostCents: 5000,
        shippingFeeCents: 30000,
      })
      .run();

    const orderId = crypto.randomUUID();
    db.insert(orders)
      .values({
        id: orderId,
        orderId: 'TT-950',
        dedupeKey: 'dedupe-950',
        customerName: 'Nimal Perera',
        phoneNumber: '0771234567',
        address: '10 Main St',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Glow Serum',
        quantity: 2,
        orderAmountCents: 200000,
        status: 'CONFIRMED',
        priority: 'MEDIUM',
        callOutcome: 'ANSWERED',
        version: 1,
      })
      .run();

    const dispatchRes = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });
    expect(dispatchRes.status).toBe(200);

    return { orderId, productId };
  }

  it('handles RESELLABLE return: restores stock, reverses Order Sales & Product Cost, does NOT reverse Packaging/Courier, records Return Courier', async () => {
    const { orderId, productId } = await setupDispatchedOrder();
    const db = getDb();

    const res = await request(app)
      .post(`/api/v1/orders/${orderId}/return`)
      .set('Authorization', authHeader)
      .send({
        condition: 'RESELLABLE',
        returnCourierFeeCents: 25000,
        note: 'Customer unavailable',
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RETURNED');
    expect(res.body.returnCondition).toBe('RESELLABLE');
    expect(res.body.returnCourierFeeCents).toBe(25000);
    expect(res.body.returnedAt).not.toBeNull();

    // Stock restored from 8 back to 10
    expect(db.select().from(products).where(eq(products.id, productId)).get()?.stockQuantity).toBe(10);

    const returnEntries = db
      .select()
      .from(financeEntries)
      .where(eq(financeEntries.source, 'ORDER_RETURN'))
      .all();

    expect(returnEntries).toHaveLength(3);
    const salesRev = returnEntries.find((e) => e.category === 'Order Sales');
    const costRev = returnEntries.find((e) => e.category === 'Product Cost');
    const retCourier = returnEntries.find((e) => e.category === 'Return Courier');

    expect(salesRev?.amountCents).toBe(230000);
    expect(salesRev?.isReversal).toBe(true);
    expect(costRev?.amountCents).toBe(160000);
    expect(costRev?.isReversal).toBe(true);
    expect(retCourier?.amountCents).toBe(25000);
    expect(retCourier?.isReversal).toBe(false);
    // Outbound Packaging and Courier are intentionally NOT reversed
    expect(returnEntries.find((e) => e.category === 'Packaging')).toBeUndefined();
    expect(returnEntries.find((e) => e.category === 'Courier')).toBeUndefined();
  });

  it('handles DAMAGED return: keeps stock reduced and does NOT reverse Product Cost', async () => {
    const { orderId, productId } = await setupDispatchedOrder();
    const db = getDb();

    const res = await request(app)
      .post(`/api/v1/orders/${orderId}/return`)
      .set('Authorization', authHeader)
      .send({
        condition: 'DAMAGED',
        returnCourierFeeCents: 0,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RETURNED');
    expect(res.body.returnCondition).toBe('DAMAGED');
    expect(res.body.returnCourierFeeCents).toBe(0);

    // Stock remains 8
    expect(db.select().from(products).where(eq(products.id, productId)).get()?.stockQuantity).toBe(8);

    const returnEntries = db
      .select()
      .from(financeEntries)
      .where(eq(financeEntries.source, 'ORDER_RETURN'))
      .all();

    expect(returnEntries).toHaveLength(1);
    expect(returnEntries[0].category).toBe('Order Sales');
    expect(returnEntries[0].isReversal).toBe(true);
  });

  it('rejects duplicate returns (ALREADY_RETURNED), non-dispatched returns (RETURN_NOT_ALLOWED), and locks all edits on RETURNED orders', async () => {
    const { orderId } = await setupDispatchedOrder();

    await request(app)
      .post(`/api/v1/orders/${orderId}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'RESELLABLE', returnCourierFeeCents: 0 });

    const second = await request(app)
      .post(`/api/v1/orders/${orderId}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'RESELLABLE', returnCourierFeeCents: 0 });
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('ALREADY_RETURNED');

    const editRes = await request(app)
      .patch(`/api/v1/orders/${orderId}`)
      .set('Authorization', authHeader)
      .send({ notes: 'Should fail' });
    expect(editRes.status).toBe(400);
    expect(editRes.body.error).toBe('ORDER_LOCKED');

    const db = getDb();
    const pendingId = crypto.randomUUID();
    db.insert(orders)
      .values({
        id: pendingId,
        orderId: 'TT-PENDING',
        dedupeKey: 'dk-pend',
        customerName: 'A',
        phoneNumber: '0771234567',
        address: 'Addr',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Glow Serum',
        quantity: 1,
        orderAmountCents: 100000,
        status: 'PENDING',
      })
      .run();

    const notAllowed = await request(app)
      .post(`/api/v1/orders/${pendingId}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'RESELLABLE', returnCourierFeeCents: 0 });
    expect(notAllowed.status).toBe(400);
    expect(notAllowed.body.error).toBe('RETURN_NOT_ALLOWED');
  });
});
