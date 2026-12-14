import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { ProductModel } from '../models/Product';
import { StockPurchaseModel } from '../models/StockPurchase';
import { SupplierModel } from '../models/Supplier';
import {
  createStockPurchaseSchema,
  updateStockPurchaseSchema,
} from '../validators/stockPurchaseValidators';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('Suppliers and Stock Purchases API (Step 2)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates purchase fields and restricts purchase updates to paymentStatus and notes', () => {
    const valid = createStockPurchaseSchema.safeParse({
      productId: new Types.ObjectId().toString(),
      supplierId: new Types.ObjectId().toString(),
      quantity: 20,
      unitPriceCents: 35000,
      transportCostCents: 50000,
      paymentStatus: 'PAID',
    });
    expect(valid.success).toBe(true);

    expect(
      createStockPurchaseSchema.safeParse({
        productId: new Types.ObjectId().toString(),
        supplierId: new Types.ObjectId().toString(),
        quantity: 0,
        unitPriceCents: 35000,
      }).success,
    ).toBe(false);

    expect(
      createStockPurchaseSchema.safeParse({
        productId: new Types.ObjectId().toString(),
        supplierId: new Types.ObjectId().toString(),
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
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const now = new Date('2026-12-14T06:00:00.000Z');
    const supplierDoc = {
      _id: new Types.ObjectId('507f1f77bcf86cd799439021'),
      name: 'Lanka Wholesale',
      phone: '0771234567',
      notes: 'Pettah',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    vi.spyOn(SupplierModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockResolvedValue(null),
    } as never);
    vi.spyOn(SupplierModel, 'create').mockResolvedValue(supplierDoc as never);

    const createRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', authHeader)
      .send({ name: 'Lanka Wholesale', phone: '0771234567', notes: 'Pettah' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.isActive).toBe(true);

    const archivedDoc = { ...supplierDoc, isActive: false };
    vi.spyOn(SupplierModel, 'findByIdAndUpdate').mockResolvedValue(archivedDoc as never);

    const patchRes = await request(app)
      .patch(`/api/v1/suppliers/${supplierDoc._id.toString()}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.isActive).toBe(false);
  });

  it('creates a purchase in a transaction and updates product stock (+20) and cost (Rs.375)', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const productId = new Types.ObjectId('507f1f77bcf86cd799439011');
    const supplierId = new Types.ObjectId('507f1f77bcf86cd799439021');
    const now = new Date('2026-12-14T06:00:00.000Z');

    const mockSession = {
      withTransaction: vi.fn(async (fn: () => Promise<void>) => {
        await fn();
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession as never);

    vi.spyOn(ProductModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        _id: productId,
        name: 'Glow Serum',
        costPriceCents: 30000,
        stockQuantity: 10,
      }),
    } as never);

    vi.spyOn(SupplierModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        _id: supplierId,
        name: 'Lanka Wholesale',
        isActive: true,
      }),
    } as never);

    const createdDoc = {
      _id: new Types.ObjectId('507f1f77bcf86cd799439031'),
      productId,
      productName: 'Glow Serum',
      supplierId,
      supplierName: 'Lanka Wholesale',
      quantity: 20,
      unitPriceCents: 35000,
      transportCostCents: 50000,
      totalCostCents: 750000,
      purchaseDate: now,
      paymentStatus: 'PAID' as const,
      notes: 'Batch 1',
      createdAt: now,
      updatedAt: now,
    };

    const createPurchaseSpy = vi
      .spyOn(StockPurchaseModel, 'create')
      .mockResolvedValue([createdDoc] as never);
    const updateProductSpy = vi
      .spyOn(ProductModel, 'findByIdAndUpdate')
      .mockResolvedValue({} as never);

    const res = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', authHeader)
      .send({
        productId: productId.toString(),
        supplierId: supplierId.toString(),
        quantity: 20,
        unitPriceCents: 35000,
        transportCostCents: 50000,
        purchaseDate: '2026-12-14',
        paymentStatus: 'PAID',
        notes: 'Batch 1',
      });

    expect(res.status).toBe(201);
    expect(res.body.totalCostCents).toBe(750000);
    expect(mockSession.withTransaction).toHaveBeenCalledTimes(1);
    expect(createPurchaseSpy).toHaveBeenCalledTimes(1);
    expect(updateProductSpy).toHaveBeenCalledWith(
      productId,
      {
        $inc: { stockQuantity: 20 },
        $set: { costPriceCents: 37500 },
      },
      { session: mockSession },
    );
    expect(mockSession.endSession).toHaveBeenCalledTimes(1);
  });

  it('rejects purchases for archived suppliers with 400 ARCHIVED_SUPPLIER', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const productId = new Types.ObjectId();
    const supplierId = new Types.ObjectId();

    const mockSession = {
      withTransaction: vi.fn(async (fn: () => Promise<void>) => {
        await fn();
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession as never);

    vi.spyOn(ProductModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue({ _id: productId, name: 'Glow Serum' }),
    } as never);

    vi.spyOn(SupplierModel, 'findById').mockReturnValue({
      session: vi.fn().mockResolvedValue({
        _id: supplierId,
        name: 'Old Supplier',
        isActive: false,
      }),
    } as never);

    const res = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', authHeader)
      .send({
        productId: productId.toString(),
        supplierId: supplierId.toString(),
        quantity: 5,
        unitPriceCents: 10000,
        transportCostCents: 0,
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ARCHIVED_SUPPLIER');
  });

  it('allows patching only paymentStatus/notes and disallows deleting purchases', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    const id = new Types.ObjectId().toString();

    const badPatch = await request(app)
      .patch(`/api/v1/purchases/${id}`)
      .set('Authorization', authHeader)
      .send({ quantity: 10 });
    expect(badPatch.status).toBe(400);

    const delRes = await request(app)
      .delete(`/api/v1/purchases/${id}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(404);
  });
});
