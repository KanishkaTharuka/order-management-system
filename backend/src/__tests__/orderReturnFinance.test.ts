import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { FinanceCategoryModel } from '../models/FinanceCategory';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';
import * as categorySeeder from '../services/categorySeeder';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

// TODO Phase E: re-enable after dispatch/return migrate to SQLite
describe.skip('Step 5: Order returns & reversal entries', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockTransactionSession() {
    const session = {
      withTransaction: vi.fn(async (fn: () => Promise<void>) => {
        await fn();
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(session as never);
    return session;
  }

  function makeDispatchedOrder(overrides: Record<string, unknown> = {}) {
    const now = new Date('2026-12-14T08:00:00.000Z');
    return {
      _id: new Types.ObjectId('507f1f77bcf86cd799439071'),
      orderId: 'TT-950',
      dedupeKey: 'dedupe-950',
      customerName: 'Nimal Perera',
      phoneNumber: '0771234567',
      address: '10 Main St',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Colombo',
      product: 'Glow Serum',
      quantity: 1,
      orderAmount: 950,
      status: 'DISPATCHED',
      priority: 'MEDIUM',
      callOutcome: 'ANSWERED',
      notes: '',
      importedDate: now,
      updatedDate: now,
      exportedAt: null,
      lastExportBatchId: null,
      financeRecorded: true,
      dispatchedAt: now,
      returnedAt: null,
      returnCondition: null,
      returnCourierFeeCents: null,
      returnNote: '',
      version: 2,
      ...overrides,
    };
  }

  function makeDispatchEntries(orderObjectId: Types.ObjectId) {
    return [
      {
        _id: new Types.ObjectId(),
        type: 'INCOME',
        date: '2026-12-14',
        amountCents: 125000, // Rs.950 + Rs.300 shipping
        category: 'Order Sales',
        note: 'Order #TT-950',
        source: 'ORDER_DISPATCH',
        orderId: orderObjectId,
        isReversal: false,
      },
      {
        _id: new Types.ObjectId(),
        type: 'EXPENSE',
        date: '2026-12-14',
        amountCents: 37500, // Rs.375
        category: 'Product Cost',
        note: 'Order #TT-950',
        source: 'ORDER_DISPATCH',
        orderId: orderObjectId,
        isReversal: false,
      },
      {
        _id: new Types.ObjectId(),
        type: 'EXPENSE',
        date: '2026-12-14',
        amountCents: 2000, // Rs.20
        category: 'Packaging',
        note: 'Order #TT-950',
        source: 'ORDER_DISPATCH',
        orderId: orderObjectId,
        isReversal: false,
      },
      {
        _id: new Types.ObjectId(),
        type: 'EXPENSE',
        date: '2026-12-14',
        amountCents: 30000, // Rs.300
        category: 'Courier',
        note: 'Order #TT-950',
        source: 'ORDER_DISPATCH',
        orderId: orderObjectId,
        isReversal: false,
      },
    ];
  }

  it('handles RESELLABLE return: restores stock, reverses income & product cost, adds return courier, profit = -320', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    const session = mockTransactionSession();

    const orderDoc = makeDispatchedOrder();
    const productId = new Types.ObjectId('507f1f77bcf86cd799439081');
    const dispatchEntries = makeDispatchEntries(orderDoc._id);

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(FinanceEntryModel, 'find').mockReturnValue({
      session: vi.fn().mockResolvedValue(dispatchEntries),
    } as never);
    // Product cost today is different (99900), proving original entry amount (37500) is used
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: productId,
          name: 'Glow Serum',
          costPriceCents: 99900,
          stockQuantity: 9,
        }),
      }),
    } as never);

    const stockUpdateSpy = vi.spyOn(ProductModel, 'updateOne').mockResolvedValue({} as never);
    const insertEntriesSpy = vi
      .spyOn(FinanceEntryModel, 'insertMany')
      .mockResolvedValue([] as never);

    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue({
      ...orderDoc,
      status: 'RETURNED',
      returnedAt: new Date('2026-12-14T10:00:00.000Z'),
      returnCondition: 'RESELLABLE',
      returnCourierFeeCents: 30000,
      returnNote: 'Customer unavailable',
      version: 3,
    } as never);

    const res = await request(app)
      .post(`/api/v1/orders/${orderDoc._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({
        condition: 'RESELLABLE',
        returnCourierFeeCents: 30000,
        note: 'Customer unavailable',
        expectedVersion: 2,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RETURNED');
    expect(res.body.returnCondition).toBe('RESELLABLE');
    expect(res.body.returnCourierFeeCents).toBe(30000);
    expect(session.withTransaction).toHaveBeenCalledTimes(1);

    expect(stockUpdateSpy).toHaveBeenCalledWith(
      { _id: productId },
      { $inc: { stockQuantity: 1 } },
      expect.objectContaining({ session }),
    );

    const inserted = insertEntriesSpy.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(inserted).toHaveLength(3);
    expect(inserted).toEqual([
      expect.objectContaining({
        type: 'INCOME',
        category: 'Order Sales',
        amountCents: 125000,
        source: 'ORDER_RETURN',
        isReversal: true,
        orderId: orderDoc._id,
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        category: 'Product Cost',
        amountCents: 37500,
        source: 'ORDER_RETURN',
        isReversal: true,
        orderId: orderDoc._id,
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        category: 'Return Courier',
        amountCents: 30000,
        source: 'ORDER_RETURN',
        isReversal: false,
        orderId: orderDoc._id,
      }),
    ]);

    // Verify net order profit math in cents:
    // Dispatch: +125000 income, -(37500 + 2000 + 30000) expenses
    // Return (resellable): -125000 income reversal, +37500 expense reversal, -30000 return courier
    // Excluding outbound courier (30000), net loss is Packaging (2000) + Return Courier (30000) = -32000 (-Rs.320).
    // Including outbound courier (30000), total net expense is 62000 (-Rs.620).
    const allEntries = [...dispatchEntries, ...inserted] as Array<{
      type: 'INCOME' | 'EXPENSE';
      amountCents: number;
      isReversal: boolean;
    }>;
    const netIncome = allEntries
      .filter((e) => e.type === 'INCOME')
      .reduce((sum, e) => sum + (e.isReversal ? -e.amountCents : e.amountCents), 0);
    const netExpense = allEntries
      .filter((e) => e.type === 'EXPENSE')
      .reduce((sum, e) => sum + (e.isReversal ? -e.amountCents : e.amountCents), 0);

    expect(netIncome).toBe(0);
    expect(netExpense).toBe(62000);
    expect(netIncome - netExpense).toBe(-62000);
  });

  it('handles DAMAGED return: does not restore stock, keeps product cost, profit = -695', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    mockTransactionSession();

    const orderDoc = makeDispatchedOrder();
    const dispatchEntries = makeDispatchEntries(orderDoc._id);

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(FinanceEntryModel, 'find').mockReturnValue({
      session: vi.fn().mockResolvedValue(dispatchEntries),
    } as never);
    const stockUpdateSpy = vi.spyOn(ProductModel, 'updateOne');
    const insertEntriesSpy = vi
      .spyOn(FinanceEntryModel, 'insertMany')
      .mockResolvedValue([] as never);

    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue({
      ...orderDoc,
      status: 'RETURNED',
      returnedAt: new Date('2026-12-14T10:00:00.000Z'),
      returnCondition: 'DAMAGED',
      returnCourierFeeCents: 30000,
      version: 3,
    } as never);

    const res = await request(app)
      .post(`/api/v1/orders/${orderDoc._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({
        condition: 'DAMAGED',
        returnCourierFeeCents: 30000,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RETURNED');
    expect(res.body.returnCondition).toBe('DAMAGED');
    expect(stockUpdateSpy).not.toHaveBeenCalled();

    const inserted = insertEntriesSpy.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(inserted).toHaveLength(2);
    expect(inserted.some((e) => e.category === 'Product Cost')).toBe(false);

    const allEntries = [...dispatchEntries, ...inserted] as Array<{
      type: 'INCOME' | 'EXPENSE';
      amountCents: number;
      isReversal: boolean;
    }>;
    const netIncome = allEntries
      .filter((e) => e.type === 'INCOME')
      .reduce((sum, e) => sum + (e.isReversal ? -e.amountCents : e.amountCents), 0);
    const netExpense = allEntries
      .filter((e) => e.type === 'EXPENSE')
      .reduce((sum, e) => sum + (e.isReversal ? -e.amountCents : e.amountCents), 0);

    expect(netIncome).toBe(0);
    expect(netExpense).toBe(99500); // Product Cost 37500 + Packaging 2000 + Courier 30000 + Return Courier 30000
    expect(netIncome - netExpense).toBe(-99500);
  });

  it('skips Return Courier entry when returnCourierFeeCents is 0', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    mockTransactionSession();

    const orderDoc = makeDispatchedOrder();
    const dispatchEntries = makeDispatchEntries(orderDoc._id);

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(FinanceEntryModel, 'find').mockReturnValue({
      session: vi.fn().mockResolvedValue(dispatchEntries),
    } as never);
    const insertEntriesSpy = vi
      .spyOn(FinanceEntryModel, 'insertMany')
      .mockResolvedValue([] as never);
    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue({
      ...orderDoc,
      status: 'RETURNED',
      returnCondition: 'DAMAGED',
      returnCourierFeeCents: 0,
      version: 3,
    } as never);

    const res = await request(app)
      .post(`/api/v1/orders/${orderDoc._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'DAMAGED', returnCourierFeeCents: 0 });

    expect(res.status).toBe(200);
    const inserted = insertEntriesSpy.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ category: 'Order Sales', isReversal: true });
  });

  it('blocks returning an already RETURNED order (no duplicate entries)', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    mockTransactionSession();

    const returnedOrder = makeDispatchedOrder({
      status: 'RETURNED',
      returnCondition: 'RESELLABLE',
    });

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(returnedOrder),
    } as never);
    const insertSpy = vi.spyOn(FinanceEntryModel, 'insertMany');

    const res = await request(app)
      .post(`/api/v1/orders/${returnedOrder._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'RESELLABLE', returnCourierFeeCents: 30000 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ALREADY_RETURNED');
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('blocks returning a non-dispatched order', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    mockTransactionSession();

    const confirmedOrder = makeDispatchedOrder({
      status: 'CONFIRMED',
      financeRecorded: false,
    });

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(confirmedOrder),
    } as never);
    const insertSpy = vi.spyOn(FinanceEntryModel, 'insertMany');

    const res = await request(app)
      .post(`/api/v1/orders/${confirmedOrder._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'DAMAGED', returnCourierFeeCents: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('RETURN_NOT_ALLOWED');
    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('rolls back if inserting return entries fails midway', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);
    const session = mockTransactionSession();

    const orderDoc = makeDispatchedOrder();
    const dispatchEntries = makeDispatchEntries(orderDoc._id);

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(FinanceEntryModel, 'find').mockReturnValue({
      session: vi.fn().mockResolvedValue(dispatchEntries),
    } as never);
    vi.spyOn(FinanceEntryModel, 'insertMany').mockRejectedValue(
      new Error('DB write failure'),
    );
    const updateOrderSpy = vi.spyOn(OrderModel, 'findOneAndUpdate');

    const res = await request(app)
      .post(`/api/v1/orders/${orderDoc._id.toString()}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'DAMAGED', returnCourierFeeCents: 30000 });

    expect(res.status).toBe(500);
    expect(updateOrderSpy).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it('locks RETURNED orders against any edits or status changes', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    const returnedOrder = makeDispatchedOrder({
      status: 'RETURNED',
      returnCondition: 'RESELLABLE',
    });

    vi.spyOn(OrderModel, 'findById').mockResolvedValue(returnedOrder as never);

    const statusRes = await request(app)
      .patch(`/api/v1/orders/${returnedOrder._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'CONFIRMED' });

    expect(statusRes.status).toBe(400);
    expect(statusRes.body.error).toBe('ORDER_LOCKED');

    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValueOnce(null);
    vi.spyOn(OrderModel, 'exists').mockResolvedValueOnce({ _id: returnedOrder._id });

    const noteRes = await request(app)
      .patch(`/api/v1/orders/${returnedOrder._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ notes: 'Trying to edit returned order' });

    expect(noteRes.status).toBe(400);
    expect(noteRes.body.error).toBe('ORDER_LOCKED');
  });

  it('subtracts reversal entries in filteredTotalCents and locks ORDER_RETURN entries', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    vi.spyOn(FinanceEntryModel, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        skip: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as never);
    vi.spyOn(FinanceEntryModel, 'countDocuments').mockResolvedValue(2);
    const aggSpy = vi
      .spyOn(FinanceEntryModel, 'aggregate')
      .mockResolvedValue([{ _id: null, total: 0 }]);

    const listRes = await request(app)
      .get('/api/v1/finance/entries?type=INCOME')
      .set('Authorization', authHeader);

    expect(listRes.status).toBe(200);
    expect(listRes.body.filteredTotalCents).toBe(0);
    expect(aggSpy).toHaveBeenCalledWith([
      { $match: { type: 'INCOME' } },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: ['$isReversal', { $multiply: ['$amountCents', -1] }, '$amountCents'],
            },
          },
        },
      },
    ]);

    const returnEntryId = new Types.ObjectId('507f1f77bcf86cd799439099');
    vi.spyOn(FinanceEntryModel, 'findById').mockResolvedValue({
      _id: returnEntryId,
      source: 'ORDER_RETURN',
    } as never);

    const patchRes = await request(app)
      .patch(`/api/v1/finance/entries/${returnEntryId.toString()}`)
      .set('Authorization', authHeader)
      .send({ amountCents: 100 });
    expect(patchRes.status).toBe(403);
    expect(patchRes.body.error).toBe('ENTRY_LOCKED');

    const delRes = await request(app)
      .delete(`/api/v1/finance/entries/${returnEntryId.toString()}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(403);
    expect(delRes.body.error).toBe('ENTRY_LOCKED');
  });

  it('includes RETURNED count in dashboard stats and blocks renaming Return Courier system category', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    vi.spyOn(OrderModel, 'countDocuments').mockImplementation((filter?: Record<string, unknown>) => {
      if (filter?.status === 'RETURNED') return Promise.resolve(4) as never;
      return Promise.resolve(10) as never;
    });

    const statsRes = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Authorization', authHeader);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.returnedOrders).toBe(4);

    const sysCatId = new Types.ObjectId('507f1f77bcf86cd799439055');
    vi.spyOn(FinanceCategoryModel, 'findById').mockResolvedValue({
      _id: sysCatId,
      type: 'EXPENSE',
      name: 'Return Courier',
      isSystem: true,
      isActive: true,
    } as never);

    const catRes = await request(app)
      .patch(`/api/v1/finance/categories/${sysCatId.toString()}`)
      .set('Authorization', authHeader)
      .send({ name: 'Renamed' });

    expect(catRes.status).toBe(403);
  });
});
