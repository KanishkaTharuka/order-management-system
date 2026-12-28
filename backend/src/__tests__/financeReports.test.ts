import crypto from 'crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import {
  financeEntries,
  financeSettings,
  orders,
  products,
  stockPurchases,
  suppliers,
} from '../db/schema';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
  PRIVATEPROFIT_DB_PATH: ':memory:',
};

describe('Step 6: Finance reports summary (SQLite)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('computes Rs. 555 profit for Sale 950 + product cost 375 + packaging 20 + courier 300 in/out', async () => {
    const db = getDb();
    const orderId = crypto.randomUUID();
    db.insert(orders)
      .values({
        id: orderId,
        orderId: 'TT-1',
        dedupeKey: 'dk-1',
        customerName: 'A',
        phoneNumber: '0771234567',
        address: 'Addr',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Glow Serum',
        quantity: 1,
        orderAmountCents: 95000,
        status: 'DISPATCHED',
        financeRecorded: true,
        dispatchedAt: '2026-12-14T10:00:00.000Z',
      })
      .run();

    db.insert(financeEntries)
      .values([
        {
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-14',
          amountCents: 125000,
          category: 'Order Sales',
          source: 'ORDER_DISPATCH',
          orderId,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 37500,
          category: 'Product Cost',
          source: 'ORDER_DISPATCH',
          orderId,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 2000,
          category: 'Packaging',
          source: 'ORDER_DISPATCH',
          orderId,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 30000,
          category: 'Courier',
          source: 'ORDER_DISPATCH',
          orderId,
        },
      ])
      .run();

    const res = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14&groupBy=day')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.totals.incomeCents).toBe(125000);
    expect(res.body.totals.expensesCents).toBe(69500);
    expect(res.body.totals.profitCents).toBe(55500);
    expect(res.body.counts.dispatchedOrders).toBe(1);
    expect(res.body.highlights.packagingTotalCents).toBe(2000);
    expect(res.body.highlights.productCostTotalCents).toBe(37500);
  });

  it('computes returnLoss for DAMAGED returns, excludes stock purchases from profit, and calculates stock value', async () => {
    const db = getDb();
    const productId = crypto.randomUUID();
    const supplierId = crypto.randomUUID();

    db.insert(products)
      .values({
        id: productId,
        name: 'Glow Serum',
        costPriceCents: 80000,
        sellingPriceCents: 100000,
        stockQuantity: 5,
      })
      .run();

    db.insert(suppliers)
      .values({ id: supplierId, name: 'Lanka Wholesale' })
      .run();

    db.insert(stockPurchases)
      .values([
        {
          id: crypto.randomUUID(),
          productId,
          productName: 'Glow Serum',
          supplierId,
          supplierName: 'Lanka Wholesale',
          quantity: 5,
          unitPriceCents: 80000,
          transportCostCents: 0,
          totalCostCents: 400000,
          purchaseDate: '2026-12-14T00:00:00.000+05:30',
          paymentStatus: 'UNPAID',
        },
      ])
      .run();

    const damagedOrderId = crypto.randomUUID();
    db.insert(orders)
      .values({
        id: damagedOrderId,
        orderId: 'TT-DMG',
        dedupeKey: 'dk-dmg',
        customerName: 'A',
        phoneNumber: '0771234567',
        address: 'Addr',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Glow Serum',
        quantity: 2,
        orderAmountCents: 200000,
        status: 'RETURNED',
        financeRecorded: true,
        dispatchedAt: '2026-12-14T04:00:00.000Z',
        returnedAt: '2026-12-14T10:00:00.000Z',
        returnCondition: 'DAMAGED',
        returnCourierFeeCents: 25000,
      })
      .run();

    db.insert(financeEntries)
      .values([
        {
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-14',
          amountCents: 230000,
          category: 'Order Sales',
          source: 'ORDER_DISPATCH',
          orderId: damagedOrderId,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 160000,
          category: 'Product Cost',
          source: 'ORDER_DISPATCH',
          orderId: damagedOrderId,
        },
        {
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-14',
          amountCents: 230000,
          category: 'Order Sales',
          source: 'ORDER_RETURN',
          orderId: damagedOrderId,
          isReversal: true,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 25000,
          category: 'Return Courier',
          source: 'ORDER_RETURN',
          orderId: damagedOrderId,
          isReversal: false,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 50000,
          category: 'Ads',
          source: 'AD_AUTO',
        },
      ])
      .run();

    const res = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14&groupBy=day')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.counts.returnedOrders).toBe(1);
    expect(res.body.counts.returnedDamagedOrders).toBe(1);
    expect(res.body.returnLoss.damagedProductCostCents).toBe(160000);
    expect(res.body.returnLoss.returnCourierCents).toBe(25000);
    expect(res.body.returnLoss.totalCents).toBe(185000);
    expect(res.body.highlights.adsTotalCents).toBe(50000);
    expect(res.body.stockPurchases.totalCents).toBe(400000);
    expect(res.body.stockPurchases.unpaidTotalCents).toBe(400000);
    expect(res.body.currentStockValueCents).toBe(400000);
    // Income 230000 - 230000 = 0; Expenses = 160000 + 25000 + 50000 = 235000 (stock purchases excluded)
    expect(res.body.totals.profitCents).toBe(-235000);
  });

  it('converts UTC timestamps to Asia/Colombo dates and zero-fills day/week/month buckets', async () => {
    const db = getDb();
    // 2026-12-14T19:00:00.000Z is 2026-12-15 00:30:00 in Asia/Colombo
    db.insert(orders)
      .values({
        id: crypto.randomUUID(),
        orderId: 'TT-TZ',
        dedupeKey: 'dk-tz',
        customerName: 'A',
        phoneNumber: '0771234567',
        address: 'Addr',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Serum',
        quantity: 1,
        orderAmountCents: 100000,
        status: 'DISPATCHED',
        financeRecorded: true,
        dispatchedAt: '2026-12-14T19:00:00.000Z',
      })
      .run();

    const dayRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-16&groupBy=day')
      .set('Authorization', authHeader);
    expect(dayRes.status).toBe(200);
    expect(dayRes.body.counts.dispatchedOrders).toBe(1);
    expect(dayRes.body.timeSeries).toHaveLength(3);

    const weekRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-07&dateTo=2026-12-20&groupBy=week')
      .set('Authorization', authHeader);
    expect(weekRes.status).toBe(200);
    expect(weekRes.body.timeSeries).toHaveLength(2);
    expect(weekRes.body.timeSeries[0].period).toBe('2026-12-07');

    const monthRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-11-01&dateTo=2026-12-31&groupBy=month')
      .set('Authorization', authHeader);
    expect(monthRes.status).toBe(200);
    expect(monthRes.body.timeSeries.map((b: { period: string }) => b.period)).toEqual([
      '2026-11',
      '2026-12',
    ]);
  });

  it('validates report query parameters', async () => {
    const badRange = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-15&dateTo=2026-12-10')
      .set('Authorization', authHeader);
    expect(badRange.status).toBe(400);
    expect(badRange.body.error).toBe('VALIDATION_ERROR');
  });
});
