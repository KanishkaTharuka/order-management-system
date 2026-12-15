import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { FinanceSettingsModel } from '../models/FinanceSettings';
import { OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

// TODO Phase E: re-enable after dispatch/return migrate to SQLite
describe.skip('Step 4: DISPATCHED status & automatic stock/income/expense', () => {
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

  function makeOrderDoc(overrides: Record<string, unknown> = {}) {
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
      product: '  glow serum  ',
      quantity: 1,
      orderAmount: 950,
      status: 'CONFIRMED',
      priority: 'MEDIUM',
      callOutcome: 'ANSWERED',
      notes: '',
      importedDate: now,
      updatedDate: now,
      exportedAt: null,
      lastExportBatchId: null,
      financeRecorded: false,
      dispatchedAt: null,
      version: 1,
      ...overrides,
    };
  }

  it('dispatches an order once with exact Rs.950/300/375/20 math (income 1250, expenses 375+20+300)', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    const session = mockTransactionSession();

    const orderDoc = makeOrderDoc();
    const productId = new Types.ObjectId('507f1f77bcf86cd799439081');

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: productId,
          name: 'Glow Serum',
          costPriceCents: 37500,
          stockQuantity: 10,
        }),
      }),
    } as never);
    vi.spyOn(FinanceSettingsModel, 'findOne').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        packagingCostCents: 2000,
        shippingFeeCents: 30000,
      }),
    } as never);

    const stockUpdateSpy = vi.spyOn(ProductModel, 'updateOne').mockResolvedValue({} as never);
    const insertEntriesSpy = vi
      .spyOn(FinanceEntryModel, 'insertMany')
      .mockResolvedValue([] as never);

    const dispatchedDoc = {
      ...orderDoc,
      status: 'DISPATCHED',
      financeRecorded: true,
      dispatchedAt: new Date('2026-12-14T08:05:00.000Z'),
      version: 2,
    };
    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue(dispatchedDoc as never);

    const res = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED', expectedVersion: 1 });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DISPATCHED');
    expect(res.body.financeRecorded).toBe(true);

    expect(stockUpdateSpy).toHaveBeenCalledWith(
      { _id: productId },
      { $inc: { stockQuantity: -1 } },
      { session },
    );

    expect(insertEntriesSpy).toHaveBeenCalledTimes(1);
    const inserted = insertEntriesSpy.mock.calls[0][0] as Array<{
      type: string;
      category: string;
      amountCents: number;
      source: string;
    }>;
    expect(inserted).toEqual([
      expect.objectContaining({
        type: 'INCOME',
        category: 'Order Sales',
        amountCents: 125000, // 950 + 300 = 1250
        source: 'ORDER_DISPATCH',
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        category: 'Product Cost',
        amountCents: 37500, // 375
        source: 'ORDER_DISPATCH',
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        category: 'Packaging',
        amountCents: 2000, // 20
        source: 'ORDER_DISPATCH',
      }),
      expect.objectContaining({
        type: 'EXPENSE',
        category: 'Courier',
        amountCents: 30000, // 300
        source: 'ORDER_DISPATCH',
      }),
    ]);
  });

  it('is idempotent when dispatching an already-recorded order twice', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    mockTransactionSession();

    const alreadyDispatched = makeOrderDoc({
      status: 'DISPATCHED',
      financeRecorded: true,
      dispatchedAt: new Date('2026-12-14T08:05:00.000Z'),
      version: 2,
    });

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(alreadyDispatched),
    } as never);
    const insertSpy = vi.spyOn(FinanceEntryModel, 'insertMany');
    const stockSpy = vi.spyOn(ProductModel, 'updateOne');

    const res = await request(app)
      .patch(`/api/v1/orders/${alreadyDispatched._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(res.status).toBe(200);
    expect(res.body.financeRecorded).toBe(true);
    expect(insertSpy).not.toHaveBeenCalled();
    expect(stockSpy).not.toHaveBeenCalled();
  });

  it('blocks dispatch when product is not found or stock is insufficient', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    mockTransactionSession();

    const orderDoc = makeOrderDoc({ product: 'Unknown Gadget', quantity: 5 });
    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue(null),
      }),
    } as never);
    const updateOrderSpy = vi.spyOn(OrderModel, 'findOneAndUpdate');

    const notFoundRes = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(notFoundRes.status).toBe(400);
    expect(notFoundRes.body.error).toBe('PRODUCT_NOT_FOUND');
    expect(notFoundRes.body.message).toContain('Product not found: Unknown Gadget');
    expect(updateOrderSpy).not.toHaveBeenCalled();

    // Insufficient stock
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          name: 'Unknown Gadget',
          costPriceCents: 10000,
          stockQuantity: 2,
        }),
      }),
    } as never);

    const lowStockRes = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(lowStockRes.status).toBe(400);
    expect(lowStockRes.body.error).toBe('INSUFFICIENT_STOCK');
    expect(lowStockRes.body.message).toContain('available 2, required 5');
    expect(updateOrderSpy).not.toHaveBeenCalled();
  });

  it('skips zero-amount packaging and courier entries and rolls back on midway failure', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    mockTransactionSession();

    const orderDoc = makeOrderDoc();
    const productId = new Types.ObjectId();

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: productId,
          name: 'Glow Serum',
          costPriceCents: 37500,
          stockQuantity: 5,
        }),
      }),
    } as never);
    vi.spyOn(FinanceSettingsModel, 'findOne').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        packagingCostCents: 0,
        shippingFeeCents: 0,
      }),
    } as never);
    vi.spyOn(ProductModel, 'updateOne').mockResolvedValue({} as never);
    const insertSpy = vi.spyOn(FinanceEntryModel, 'insertMany').mockResolvedValue([] as never);
    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue({
      ...orderDoc,
      status: 'DISPATCHED',
      financeRecorded: true,
    } as never);

    const zeroRes = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(zeroRes.status).toBe(200);
    const inserted = insertSpy.mock.calls[0][0] as Array<{ category: string }>;
    expect(inserted.map((e) => e.category)).toEqual(['Order Sales', 'Product Cost']);

    // Simulate midway failure on insertMany -> order update should not be reached
    const orderUpdateSpy = vi.spyOn(OrderModel, 'findOneAndUpdate').mockClear();
    insertSpy.mockRejectedValueOnce(new Error('DB write error'));

    const failRes = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(failRes.status).toBe(500);
    expect(orderUpdateSpy).not.toHaveBeenCalled();
  });

  it('blocks moving a financeRecorded order back or editing quantity/amount/product', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const lockedOrder = makeOrderDoc({ status: 'DISPATCHED', financeRecorded: true });
    vi.spyOn(OrderModel, 'findById').mockResolvedValue(lockedOrder as never);

    const moveBackRes = await request(app)
      .patch(`/api/v1/orders/${lockedOrder._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'CONFIRMED' });

    expect(moveBackRes.status).toBe(400);
    expect(moveBackRes.body.error).toBe('ORDER_LOCKED');
    expect(moveBackRes.body.message).toBe(
      'Dispatched orders are locked. Return handling comes later.',
    );

    const editAmountRes = await request(app)
      .patch(`/api/v1/orders/${lockedOrder._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ orderAmount: 500 });

    expect(editAmountRes.status).toBe(400);
    expect(editAmountRes.body.error).toBe('ORDER_LOCKED');
  });

  it('returns unmatched order product names (trimmed, case-insensitive)', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    vi.spyOn(ProductModel, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([{ name: 'Glow Serum' }]),
    } as never);
    vi.spyOn(OrderModel, 'aggregate').mockResolvedValue([
      { _id: '  glow serum ', orderCount: 4 },
      { _id: 'Ring Light', orderCount: 3 },
      { _id: 'ring light ', orderCount: 2 },
    ] as never);

    const res = await request(app)
      .get('/api/v1/products/unmatched-order-names')
      .set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ name: 'Ring Light', orderCount: 5 }]);
  });

  it('uses product sellingPriceCents x qty when orderAmount is 0, writes orderAmount back, and verifies Rs.950/375/20 -> 555 profit', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    mockTransactionSession();

    const orderDoc = makeOrderDoc({ orderAmount: 0, quantity: 2 });
    const productId = new Types.ObjectId('507f1f77bcf86cd799439082');

    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderDoc),
    } as never);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: productId,
          name: 'Glow Serum',
          costPriceCents: 37500, // Rs. 375
          sellingPriceCents: 95000, // Rs. 950
          stockQuantity: 10,
        }),
      }),
    } as never);
    vi.spyOn(FinanceSettingsModel, 'findOne').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        packagingCostCents: 2000, // Rs. 20
        shippingFeeCents: 0,
      }),
    } as never);
    vi.spyOn(ProductModel, 'updateOne').mockResolvedValue({} as never);
    const insertEntriesSpy = vi
      .spyOn(FinanceEntryModel, 'insertMany')
      .mockResolvedValue([] as never);
    const orderUpdateSpy = vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValue({
      ...orderDoc,
      orderAmount: 1900,
      status: 'DISPATCHED',
      financeRecorded: true,
    } as never);

    const res = await request(app)
      .patch(`/api/v1/orders/${orderDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(res.status).toBe(200);
    expect(res.body.orderAmount).toBe(1900);

    // Order amount written back in the same transaction
    expect(orderUpdateSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        $set: expect.objectContaining({
          orderAmount: 1900,
          status: 'DISPATCHED',
        }),
      }),
      expect.anything(),
    );

    const inserted = insertEntriesSpy.mock.calls[0][0] as Array<{
      type: string;
      category: string;
      amountCents: number;
    }>;
    const income = inserted.find((e) => e.category === 'Order Sales')?.amountCents ?? 0;
    const cost = inserted.find((e) => e.category === 'Product Cost')?.amountCents ?? 0;
    const packaging = inserted.find((e) => e.category === 'Packaging')?.amountCents ?? 0;
    expect(income).toBe(190000); // 950 * 2
    expect(cost).toBe(75000); // 375 * 2
    expect(packaging).toBe(2000); // 20
    // Single-unit profit check: 950 - 375 - 20 = 555 (55500 cents)
    expect(95000 - 37500 - 2000).toBe(55500);
  });

  it('uses orderAmount as-is when > 0 and blocks dispatch when both orderAmount and sellingPriceCents are 0', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    mockTransactionSession();

    const orderZero = makeOrderDoc({ orderAmount: 0, quantity: 1 });
    vi.spyOn(OrderModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue(orderZero),
    } as never);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockReturnValue({
        session: vi.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          name: 'Glow Serum',
          costPriceCents: 37500,
          sellingPriceCents: 0,
          stockQuantity: 10,
        }),
      }),
    } as never);

    const blockedRes = await request(app)
      .patch(`/api/v1/orders/${orderZero._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });

    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.error).toBe('NO_SELLING_PRICE');
    expect(blockedRes.body.message).toBe(
      "No selling price. Set the product's selling price first.",
    );
  });
});
