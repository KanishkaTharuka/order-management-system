import crypto from 'crypto';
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

describe('Dashboard overview & low-stock threshold (SQLite)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('validates and persists lowStockThreshold in finance settings (default 5)', async () => {
    const initial = await request(app)
      .get('/api/v1/finance/settings')
      .set('Authorization', authHeader);
    expect(initial.status).toBe(200);
    expect(initial.body.lowStockThreshold).toBe(5);

    const invalid = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: 1000, shippingFeeCents: 30000, lowStockThreshold: -1 });
    expect(invalid.status).toBe(400);

    const nonInt = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: 1000, shippingFeeCents: 30000, lowStockThreshold: 2.5 });
    expect(nonInt.status).toBe(400);

    const updated = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: 1000, shippingFeeCents: 30000, lowStockThreshold: 8 });
    expect(updated.status).toBe(200);
    expect(updated.body.lowStockThreshold).toBe(8);
  });

  it('returns KPIs, previous-period comparison, funnel, top products, expense categories, and attention items', async () => {
    const db = getDb();

    db.insert(financeSettings)
      .values({
        id: crypto.randomUUID(),
        key: 'DEFAULT',
        packagingCostCents: 2000,
        shippingFeeCents: 30000,
        lowStockThreshold: 5,
      })
      .run();

    // 4 low-stock products (<= 5) and 1 healthy product (> 5) -> attention should return max 3
    db.insert(products)
      .values([
        { id: crypto.randomUUID(), name: 'Prod A', costPriceCents: 10000, sellingPriceCents: 20000, stockQuantity: 0 },
        { id: crypto.randomUUID(), name: 'Prod B', costPriceCents: 10000, sellingPriceCents: 20000, stockQuantity: 2 },
        { id: crypto.randomUUID(), name: 'Prod C', costPriceCents: 10000, sellingPriceCents: 20000, stockQuantity: 4 },
        { id: crypto.randomUUID(), name: 'Prod D', costPriceCents: 10000, sellingPriceCents: 20000, stockQuantity: 5 },
        { id: crypto.randomUUID(), name: 'Prod Healthy', costPriceCents: 10000, sellingPriceCents: 20000, stockQuantity: 20 },
      ])
      .run();

    const ordPending = crypto.randomUUID();
    const ordConfirmed = crypto.randomUUID();
    const ordDispatched = crypto.randomUUID();
    const ordReturned = crypto.randomUUID();
    const ordCancelled = crypto.randomUUID();
    const ordPrevDispatched = crypto.randomUUID();

    // Range: 2026-12-10 .. 2026-12-16 (7 days). Previous: 2026-12-03 .. 2026-12-09.
    db.insert(orders)
      .values([
        {
          id: ordPending,
          orderId: 'O-1',
          dedupeKey: 'dk-1',
          customerName: 'C1',
          phoneNumber: '0770000001',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Glow Serum',
          quantity: 1,
          orderAmountCents: 100000,
          status: 'PENDING',
          importedDate: '2026-12-12T06:00:00.000Z',
        },
        {
          id: ordConfirmed,
          orderId: 'O-2',
          dedupeKey: 'dk-2',
          customerName: 'C2',
          phoneNumber: '0770000002',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Glow Serum',
          quantity: 1,
          orderAmountCents: 100000,
          status: 'CONFIRMED',
          importedDate: '2026-12-12T06:00:00.000Z',
        },
        {
          id: ordDispatched,
          orderId: 'O-3',
          dedupeKey: 'dk-3',
          customerName: 'C3',
          phoneNumber: '0770000003',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Glow Serum',
          quantity: 3,
          orderAmountCents: 300000,
          status: 'DISPATCHED',
          financeRecorded: true,
          importedDate: '2026-12-11T06:00:00.000Z',
          dispatchedAt: '2026-12-12T06:00:00.000Z',
        },
        {
          id: ordReturned,
          orderId: 'O-4',
          dedupeKey: 'dk-4',
          customerName: 'C4',
          phoneNumber: '0770000004',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Hair Oil',
          quantity: 1,
          orderAmountCents: 150000,
          status: 'RETURNED',
          returnCondition: 'RESELLABLE',
          financeRecorded: true,
          importedDate: '2026-12-11T06:00:00.000Z',
          dispatchedAt: '2026-12-12T06:00:00.000Z',
          returnedAt: '2026-12-14T06:00:00.000Z',
        },
        {
          id: ordCancelled,
          orderId: 'O-5',
          dedupeKey: 'dk-5',
          customerName: 'C5',
          phoneNumber: '0770000005',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Hair Oil',
          quantity: 1,
          orderAmountCents: 150000,
          status: 'CANCELLED',
          importedDate: '2026-12-13T06:00:00.000Z',
          cancelledAt: '2026-12-13T08:00:00.000Z',
        },
        {
          id: ordPrevDispatched,
          orderId: 'O-0',
          dedupeKey: 'dk-0',
          customerName: 'C0',
          phoneNumber: '0770000000',
          address: 'A',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo',
          product: 'Glow Serum',
          quantity: 2,
          orderAmountCents: 200000,
          status: 'DISPATCHED',
          financeRecorded: true,
          importedDate: '2026-12-05T06:00:00.000Z',
          dispatchedAt: '2026-12-05T06:00:00.000Z',
        },
      ])
      .run();

    db.insert(financeEntries)
      .values([
        // Current period dispatch entries for Glow Serum
        {
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-12',
          amountCents: 300000,
          category: 'Order Sales',
          source: 'ORDER_DISPATCH',
          orderId: ordDispatched,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-12',
          amountCents: 100000,
          category: 'Product Cost',
          source: 'ORDER_DISPATCH',
          orderId: ordDispatched,
        },
        // Previous period income/expense
        {
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-05',
          amountCents: 200000,
          category: 'Order Sales',
          source: 'ORDER_DISPATCH',
          orderId: ordPrevDispatched,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-05',
          amountCents: 100000,
          category: 'Product Cost',
          source: 'ORDER_DISPATCH',
          orderId: ordPrevDispatched,
        },
      ])
      .run();

    const res = await request(app)
      .get('/api/v1/dashboard/overview?from=2026-12-10&to=2026-12-16')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.previousFrom).toBe('2026-12-03');
    expect(res.body.previousTo).toBe('2026-12-09');
    expect(res.body.groupBy).toBe('day');
    expect(res.body.series).toHaveLength(7);

    // Order KPIs
    expect(res.body.kpis.totalOrders.value).toBe(5);
    expect(res.body.kpis.totalOrders.previousValue).toBe(1);
    expect(res.body.kpis.totalOrders.changePct).toBe(400);
    expect(res.body.kpis.pendingOrders.value).toBe(1);
    expect(res.body.kpis.dispatchedOrders.value).toBe(2);
    expect(res.body.kpis.returnRatePct.value).toBe(50); // 1 returned / 2 dispatched

    // Money KPIs
    expect(res.body.kpis.incomeCents.value).toBe(300000);
    expect(res.body.kpis.expensesCents.value).toBe(100000);
    expect(res.body.kpis.netProfitCents.value).toBe(200000);
    expect(res.body.kpis.profitMarginPct.value).toBe(66.7);

    // Funnel
    expect(res.body.funnel).toEqual({
      total: 5,
      confirmed: 3, // ordConfirmed + ordDispatched + ordReturned
      dispatched: 2,
      returned: 1,
      cancelled: 1,
    });

    // Top products
    expect(res.body.topProducts[0]).toEqual({
      productName: 'Glow Serum',
      quantity: 3,
      revenueCents: 300000,
      profitCents: 200000,
    });
    expect(res.body.topProducts[1]).toEqual({
      productName: 'Hair Oil',
      quantity: 1,
      revenueCents: 150000,
      profitCents: null,
    });

    // Attention
    expect(res.body.attention.pendingConfirmationCount).toBe(1);
    expect(res.body.attention.awaitingDispatchCount).toBe(1);
    expect(res.body.attention.lowStockCount).toBe(4);
    expect(res.body.attention.lowStockProducts).toHaveLength(3);
    expect(res.body.attention.highReturnRate).toBe(true); // 50% > 20%
    expect(res.body.attention.expensesExceedIncome).toBe(false);
  });

  it('handles zero income gracefully (margin null) and buckets weekly/monthly for longer ranges', async () => {
    const weeklyRes = await request(app)
      .get('/api/v1/dashboard/overview?from=2026-10-01&to=2026-12-01')
      .set('Authorization', authHeader);
    expect(weeklyRes.status).toBe(200);
    expect(weeklyRes.body.groupBy).toBe('week');
    expect(weeklyRes.body.kpis.profitMarginPct.value).toBeNull();
    expect(weeklyRes.body.kpis.incomeCents.changePct).toBeNull();

    const monthlyRes = await request(app)
      .get('/api/v1/dashboard/overview?from=2026-01-01&to=2026-12-01')
      .set('Authorization', authHeader);
    expect(monthlyRes.status).toBe(200);
    expect(monthlyRes.body.groupBy).toBe('month');
    expect(monthlyRes.body.series).toHaveLength(12);
  });

  it('matches finance reports summary in cents for a dispatched order (selling 950 + shipping 300 = 125000 cents)', async () => {
    const db = getDb();
    const orderId = crypto.randomUUID();

    db.insert(orders)
      .values({
        id: orderId,
        orderId: 'O-950',
        dedupeKey: 'dk-950',
        customerName: 'Nimal',
        phoneNumber: '0771112223',
        address: 'Colombo',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Cream',
        quantity: 1,
        orderAmountCents: 95000,
        status: 'DISPATCHED',
        financeRecorded: true,
        importedDate: '2026-12-14T06:00:00.000Z',
        dispatchedAt: '2026-12-14T06:00:00.000Z',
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
          amountCents: 30000,
          category: 'Courier',
          source: 'ORDER_DISPATCH',
          orderId,
        },
      ])
      .run();

    const [overviewRes, reportRes] = await Promise.all([
      request(app)
        .get('/api/v1/dashboard/overview?from=2026-12-14&to=2026-12-14')
        .set('Authorization', authHeader),
      request(app)
        .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14&groupBy=day')
        .set('Authorization', authHeader),
    ]);

    expect(overviewRes.status).toBe(200);
    expect(reportRes.status).toBe(200);
    expect(overviewRes.body.kpis.incomeCents.value).toBe(125000);
    expect(overviewRes.body.kpis.incomeCents.value).toBe(reportRes.body.totals.incomeCents);
    expect(overviewRes.body.kpis.expensesCents.value).toBe(reportRes.body.totals.expensesCents);
  });
});
