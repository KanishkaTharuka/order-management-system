import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';
import { StockPurchaseModel } from '../models/StockPurchase';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

interface MockEntry {
  type: 'INCOME' | 'EXPENSE';
  date: string;
  amountCents: number;
  category: string;
  source: 'MANUAL' | 'AD_AUTO' | 'ORDER_DISPATCH' | 'ORDER_RETURN';
  orderId?: string;
  isReversal?: boolean;
}

interface MockOrder {
  _id: string;
  status: string;
  dispatchedAt?: Date | null;
  returnedAt?: Date | null;
  returnCondition?: 'RESELLABLE' | 'DAMAGED' | null;
}

interface MockPurchase {
  totalCostCents: number;
  paymentStatus: 'PAID' | 'UNPAID';
  purchaseDate: Date;
}

interface MockProduct {
  stockQuantity: number;
  costPriceCents: number;
}

function toColomboDateString(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(date);
}

function setupReportMocks(data: {
  entries?: MockEntry[];
  orders?: MockOrder[];
  purchases?: MockPurchase[];
  products?: MockProduct[];
}) {
  const entries = data.entries ?? [];
  const orders = data.orders ?? [];
  const purchases = data.purchases ?? [];
  const products = data.products ?? [];

  vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

  const entrySpy = vi
    .spyOn(FinanceEntryModel, 'aggregate')
    .mockImplementation(async (pipeline: unknown[]) => {
      const matchStage = pipeline[0] as { $match: { date: { $gte: string; $lte: string } } };
      const { $gte: from, $lte: to } = matchStage.$match.date;
      const filtered = entries.filter((e) => e.date >= from && e.date <= to);

      const catMap = new Map<string, { _id: { type: 'INCOME' | 'EXPENSE'; category: string }; amountCents: number }>();
      const dateMap = new Map<string, { _id: { date: string; type: 'INCOME' | 'EXPENSE' }; amountCents: number }>();

      for (const e of filtered) {
        const signed = e.isReversal ? -e.amountCents : e.amountCents;
        const catKey = `${e.type}:${e.category}`;
        const existingCat = catMap.get(catKey);
        if (existingCat) {
          existingCat.amountCents += signed;
        } else {
          catMap.set(catKey, { _id: { type: e.type, category: e.category }, amountCents: signed });
        }

        const dateKey = `${e.date}:${e.type}`;
        const existingDate = dateMap.get(dateKey);
        if (existingDate) {
          existingDate.amountCents += signed;
        } else {
          dateMap.set(dateKey, { _id: { date: e.date, type: e.type }, amountCents: signed });
        }
      }

      return [
        {
          byCategory: Array.from(catMap.values()),
          byDate: Array.from(dateMap.values()),
        },
      ] as never;
    });

  const orderSpy = vi
    .spyOn(OrderModel, 'aggregate')
    .mockImplementation(async (pipeline: unknown[]) => {
      const firstMatch = (pipeline[0] as { $match: Record<string, unknown> }).$match;
      const rangeMatch = (pipeline[2] as { $match: { localDate: { $gte: string; $lte: string } } }).$match.localDate;

      if ('dispatchedAt' in firstMatch) {
        const count = orders.filter((o) => {
          if (!o.dispatchedAt) return false;
          const d = toColomboDateString(o.dispatchedAt);
          return d >= rangeMatch.$gte && d <= rangeMatch.$lte;
        }).length;
        return (count > 0 ? [{ count }] : []) as never;
      }

      const returnedInRange = orders.filter((o) => {
        if (o.status !== 'RETURNED' || !o.returnedAt) return false;
        const d = toColomboDateString(o.returnedAt);
        return d >= rangeMatch.$gte && d <= rangeMatch.$lte;
      });

      const countsMap = new Map<string | null, number>();
      let damagedProductCost = 0;
      for (const o of returnedInRange) {
        const cond = o.returnCondition ?? null;
        countsMap.set(cond, (countsMap.get(cond) ?? 0) + 1);
        if (cond === 'DAMAGED') {
          for (const e of entries) {
            if (
              e.orderId === o._id &&
              e.source === 'ORDER_DISPATCH' &&
              e.type === 'EXPENSE' &&
              e.category === 'Product Cost'
            ) {
              damagedProductCost += e.amountCents;
            }
          }
        }
      }

      return [
        {
          counts: Array.from(countsMap.entries()).map(([_id, count]) => ({ _id, count })),
          damagedProductCost: damagedProductCost > 0 ? [{ totalCents: damagedProductCost }] : [],
        },
      ] as never;
    });

  const purchaseSpy = vi
    .spyOn(StockPurchaseModel, 'aggregate')
    .mockImplementation(async (pipeline: unknown[]) => {
      const rangeMatch = (pipeline[1] as { $match: { localDate: { $gte: string; $lte: string } } }).$match.localDate;
      const inRange = purchases.filter((p) => {
        const d = toColomboDateString(p.purchaseDate);
        return d >= rangeMatch.$gte && d <= rangeMatch.$lte;
      });
      if (inRange.length === 0) return [] as never;
      let totalCents = 0;
      let unpaidTotalCents = 0;
      for (const p of inRange) {
        totalCents += p.totalCostCents;
        if (p.paymentStatus === 'UNPAID') unpaidTotalCents += p.totalCostCents;
      }
      return [{ _id: null, totalCents, unpaidTotalCents }] as never;
    });

  vi.spyOn(ProductModel, 'aggregate').mockImplementation(async () => {
    const totalCents = products.reduce(
      (sum, p) => sum + p.stockQuantity * p.costPriceCents,
      0,
    );
    return (products.length > 0 ? [{ _id: null, totalCents }] : []) as never;
  });

  return { entrySpy, orderSpy, purchaseSpy };
}

describe('Step 6: Finance reports summary', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates dateFrom, dateTo, calendar validity, range order, and groupBy', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const missing = await request(app)
      .get('/api/v1/finance/reports/summary')
      .set('Authorization', authHeader);
    expect(missing.status).toBe(400);

    const invalidCal = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-02-30&dateTo=2026-03-01')
      .set('Authorization', authHeader);
    expect(invalidCal.status).toBe(400);

    const reversedRange = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-15&dateTo=2026-12-10')
      .set('Authorization', authHeader);
    expect(reversedRange.status).toBe(400);

    const badGroup = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-01&dateTo=2026-12-15&groupBy=year')
      .set('Authorization', authHeader);
    expect(badGroup.status).toBe(400);
  });

  it('computes Rs. 555 profit for Sale 950 + product cost 375 + packaging 20 + courier 300 in/out', async () => {
    setupReportMocks({
      entries: [
        { type: 'INCOME', date: '2026-12-14', amountCents: 95000, category: 'Order Sales', source: 'ORDER_DISPATCH', orderId: 'o1' },
        { type: 'INCOME', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_DISPATCH', orderId: 'o1' },
        { type: 'EXPENSE', date: '2026-12-14', amountCents: 37500, category: 'Product Cost', source: 'ORDER_DISPATCH', orderId: 'o1' },
        { type: 'EXPENSE', date: '2026-12-14', amountCents: 2000, category: 'Packaging', source: 'ORDER_DISPATCH', orderId: 'o1' },
        { type: 'EXPENSE', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_DISPATCH', orderId: 'o1' },
      ],
      orders: [{ _id: 'o1', status: 'DISPATCHED', dispatchedAt: new Date('2026-12-14T10:00:00Z') }],
    });

    const res = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      incomeCents: 125000,
      expensesCents: 69500,
      profitCents: 55500,
    });
    expect(res.body.counts.dispatchedOrders).toBe(1);
    expect(res.body.highlights).toEqual({
      adsTotalCents: 0,
      packagingTotalCents: 2000,
      productCostTotalCents: 37500,
    });
  });

  it('computes -320 profit after RESELLABLE return and -695 profit after DAMAGED return with return loss', async () => {
    const baseEntries: MockEntry[] = [
      { type: 'INCOME', date: '2026-12-14', amountCents: 95000, category: 'Order Sales', source: 'ORDER_DISPATCH', orderId: 'o1' },
      { type: 'INCOME', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_DISPATCH', orderId: 'o1' },
      { type: 'EXPENSE', date: '2026-12-14', amountCents: 37500, category: 'Product Cost', source: 'ORDER_DISPATCH', orderId: 'o1' },
      { type: 'EXPENSE', date: '2026-12-14', amountCents: 2000, category: 'Packaging', source: 'ORDER_DISPATCH', orderId: 'o1' },
      { type: 'EXPENSE', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_DISPATCH', orderId: 'o1' },
      // Return reversals
      { type: 'INCOME', date: '2026-12-14', amountCents: 95000, category: 'Order Sales', source: 'ORDER_RETURN', orderId: 'o1', isReversal: true },
      { type: 'INCOME', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_RETURN', orderId: 'o1', isReversal: true },
      { type: 'EXPENSE', date: '2026-12-14', amountCents: 30000, category: 'Courier', source: 'ORDER_RETURN', orderId: 'o1', isReversal: true },
      { type: 'EXPENSE', date: '2026-12-14', amountCents: 30000, category: 'Return Courier', source: 'ORDER_RETURN', orderId: 'o1' },
    ];

    // RESELLABLE reverses Product Cost too
    setupReportMocks({
      entries: [
        ...baseEntries,
        { type: 'EXPENSE', date: '2026-12-14', amountCents: 37500, category: 'Product Cost', source: 'ORDER_RETURN', orderId: 'o1', isReversal: true },
      ],
      orders: [
        {
          _id: 'o1',
          status: 'RETURNED',
          dispatchedAt: new Date('2026-12-14T05:00:00Z'),
          returnedAt: new Date('2026-12-14T08:00:00Z'),
          returnCondition: 'RESELLABLE',
        },
      ],
    });

    const resellableRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14')
      .set('Authorization', authHeader);

    expect(resellableRes.status).toBe(200);
    expect(resellableRes.body.totals).toEqual({
      incomeCents: 0,
      expensesCents: 32000,
      profitCents: -32000,
    });
    expect(resellableRes.body.returnLoss).toEqual({
      damagedProductCostCents: 0,
      returnCourierCents: 30000,
      totalCents: 30000,
    });
    expect(resellableRes.body.counts.returnedResellableOrders).toBe(1);
    expect(resellableRes.body.counts.returnedDamagedOrders).toBe(0);

    vi.restoreAllMocks();

    // DAMAGED keeps Product Cost
    setupReportMocks({
      entries: baseEntries,
      orders: [
        {
          _id: 'o1',
          status: 'RETURNED',
          dispatchedAt: new Date('2026-12-14T05:00:00Z'),
          returnedAt: new Date('2026-12-14T08:00:00Z'),
          returnCondition: 'DAMAGED',
        },
      ],
    });

    const damagedRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14')
      .set('Authorization', authHeader);

    expect(damagedRes.status).toBe(200);
    expect(damagedRes.body.totals).toEqual({
      incomeCents: 0,
      expensesCents: 69500,
      profitCents: -69500,
    });
    expect(damagedRes.body.returnLoss).toEqual({
      damagedProductCostCents: 37500,
      returnCourierCents: 30000,
      totalCents: 67500,
    });
    expect(damagedRes.body.counts.returnedDamagedOrders).toBe(1);
  });

  it('includes Ads in profit, excludes Stock Purchases from profit, and computes stock value', async () => {
    setupReportMocks({
      entries: [
        { type: 'INCOME', date: '2026-12-14', amountCents: 100000, category: 'Order Sales', source: 'ORDER_DISPATCH' },
        { type: 'EXPENSE', date: '2026-12-14', amountCents: 15000, category: 'Ads', source: 'AD_AUTO' },
      ],
      purchases: [
        { totalCostCents: 500000, paymentStatus: 'PAID', purchaseDate: new Date('2026-12-14T04:00:00Z') },
        { totalCostCents: 200000, paymentStatus: 'UNPAID', purchaseDate: new Date('2026-12-14T06:00:00Z') },
      ],
      products: [
        { stockQuantity: 10, costPriceCents: 37500 },
        { stockQuantity: 5, costPriceCents: 20000 },
      ],
    });

    const res = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      incomeCents: 100000,
      expensesCents: 15000,
      profitCents: 85000,
    });
    expect(res.body.highlights.adsTotalCents).toBe(15000);
    expect(res.body.stockPurchases).toEqual({
      totalCents: 700000,
      unpaidTotalCents: 200000,
    });
    expect(res.body.currentStockValueCents).toBe(475000);
  });

  it('handles Asia/Colombo 23:30 vs 00:30 boundaries, inclusive range edges, and zero-filled day/week/month buckets', async () => {
    // 2026-12-14 23:30 Asia/Colombo == 2026-12-14T18:00:00Z
    // 2026-12-15 00:30 Asia/Colombo == 2026-12-14T19:00:00Z
    const { entrySpy, orderSpy } = setupReportMocks({
      entries: [
        { type: 'INCOME', date: '2026-12-13', amountCents: 50000, category: 'Order Sales', source: 'ORDER_DISPATCH' },
        { type: 'INCOME', date: '2026-12-15', amountCents: 80000, category: 'Order Sales', source: 'ORDER_DISPATCH' },
      ],
      orders: [
        { _id: 'o1', status: 'DISPATCHED', dispatchedAt: new Date('2026-12-14T18:00:00.000Z') }, // 23:30 Colombo on Dec 14
        { _id: 'o2', status: 'DISPATCHED', dispatchedAt: new Date('2026-12-14T19:00:00.000Z') }, // 00:30 Colombo on Dec 15
      ],
    });

    // Verify MongoDB aggregation explicitly uses Asia/Colombo timezone
    const dec14Only = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-14&dateTo=2026-12-14')
      .set('Authorization', authHeader);
    expect(dec14Only.status).toBe(200);
    expect(dec14Only.body.counts.dispatchedOrders).toBe(1);
    const orderPipeline = orderSpy.mock.calls[0][0] as { $project: { localDate: { $dateToString: { timezone: string } } } }[];
    expect(orderPipeline[1].$project.localDate.$dateToString.timezone).toBe('Asia/Colombo');

    // Verify FinanceEntry reversal sign stage exists
    const entryPipeline = entrySpy.mock.calls[0][0] as { $project: { signedAmountCents: unknown } }[];
    expect(entryPipeline[1].$project.signedAmountCents).toBeDefined();

    // Daily with empty bucket (Dec 14 = 0) and inclusive edges (Dec 13, Dec 15)
    const dailyRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-13&dateTo=2026-12-15&groupBy=day')
      .set('Authorization', authHeader);
    expect(dailyRes.status).toBe(200);
    expect(dailyRes.body.timeSeries).toEqual([
      { period: '2026-12-13', label: '2026-12-13', incomeCents: 50000, expensesCents: 0, profitCents: 50000 },
      { period: '2026-12-14', label: '2026-12-14', incomeCents: 0, expensesCents: 0, profitCents: 0 },
      { period: '2026-12-15', label: '2026-12-15', incomeCents: 80000, expensesCents: 0, profitCents: 80000 },
    ]);

    // Weekly (2026-12-13 is Sunday -> week 2026-12-07..2026-12-13; 2026-12-14 is Monday -> week 2026-12-14..2026-12-20)
    const weeklyRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-12-01&dateTo=2026-12-15&groupBy=week')
      .set('Authorization', authHeader);
    expect(weeklyRes.status).toBe(200);
    expect(weeklyRes.body.timeSeries.map((b: { period: string; profitCents: number }) => [b.period, b.profitCents])).toEqual([
      ['2026-11-30', 0],
      ['2026-12-07', 50000],
      ['2026-12-14', 80000],
    ]);

    // Monthly with empty middle month (2026-11 = 0)
    const monthlyRes = await request(app)
      .get('/api/v1/finance/reports/summary?dateFrom=2026-10-15&dateTo=2026-12-15&groupBy=month')
      .set('Authorization', authHeader);
    expect(monthlyRes.status).toBe(200);
    expect(monthlyRes.body.timeSeries).toEqual([
      { period: '2026-10', label: '2026-10', incomeCents: 0, expensesCents: 0, profitCents: 0 },
      { period: '2026-11', label: '2026-11', incomeCents: 0, expensesCents: 0, profitCents: 0 },
      { period: '2026-12', label: '2026-12', incomeCents: 130000, expensesCents: 0, profitCents: 130000 },
    ]);
  });
});
