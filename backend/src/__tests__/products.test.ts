import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { ProductModel } from '../models/Product';
import { createProductSchema, updateProductSchema } from '../validators/productValidators';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('Product model, Zod validators, and /api/v1/products routes', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates integer costPriceCents >= 0 and integer stockQuantity >= 0 in Mongoose', () => {
    const valid = new ProductModel({
      name: 'Glow Serum',
      costPriceCents: 125050,
      stockQuantity: 25,
    });
    expect(valid.validateSync()).toBeUndefined();

    const invalid = new ProductModel({
      name: 'Broken Item',
      costPriceCents: -10,
      stockQuantity: 1.5,
    });
    const err = invalid.validateSync();
    expect(err?.errors.costPriceCents).toBeDefined();
    expect(err?.errors.stockQuantity).toBeDefined();

    const floatCost = new ProductModel({
      name: 'Float Cost',
      costPriceCents: 12.5,
      stockQuantity: 10,
    });
    expect(floatCost.validateSync()?.errors.costPriceCents).toBeDefined();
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

    // Omitting costPriceCents and stockQuantity defaults them to 0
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

  it('returns 503 when database is disconnected', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(false);
    const res = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('DATABASE_NOT_CONFIGURED');
  });

  it('lists, creates, and updates products via /api/v1/products', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const now = new Date('2026-12-14T05:00:00.000Z');
    const mockDoc = {
      _id: { toString: () => '507f1f77bcf86cd799439011' },
      name: 'Glow Serum',
      costPriceCents: 125000,
      stockQuantity: 30,
      createdAt: now,
      updatedAt: now,
    };

    vi.spyOn(ProductModel, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([mockDoc]),
    } as never);

    const listRes = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authHeader);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0]).toMatchObject({
      id: '507f1f77bcf86cd799439011',
      name: 'Glow Serum',
      costPriceCents: 125000,
      stockQuantity: 30,
    });

    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockResolvedValue(null),
    } as never);
    vi.spyOn(ProductModel, 'create').mockResolvedValue(mockDoc as never);

    const createRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'Glow Serum', costPriceCents: 125000, stockQuantity: 30 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.costPriceCents).toBe(125000);

    const updatedDoc = { ...mockDoc, costPriceCents: 140000, stockQuantity: 45 };
    vi.spyOn(ProductModel, 'findByIdAndUpdate').mockResolvedValue(updatedDoc as never);

    const patchRes = await request(app)
      .patch('/api/v1/products/507f1f77bcf86cd799439011')
      .set('Authorization', authHeader)
      .send({ costPriceCents: 140000, stockQuantity: 45 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.costPriceCents).toBe(140000);
    expect(patchRes.body.stockQuantity).toBe(45);
  });

  it('rejects duplicate product names with 409 and invalid IDs with 400', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(ProductModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockResolvedValue({ _id: 'existing' }),
    } as never);

    const dupRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', authHeader)
      .send({ name: 'Glow Serum', costPriceCents: 1000, stockQuantity: 5 });
    expect(dupRes.status).toBe(409);

    const badIdRes = await request(app)
      .patch('/api/v1/products/not-an-object-id')
      .set('Authorization', authHeader)
      .send({ stockQuantity: 10 });
    expect(badIdRes.status).toBe(400);
  });
});
