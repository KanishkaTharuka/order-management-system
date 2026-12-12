import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { OrderModel } from '../models/Order';
import {
  createOrderSchema,
  orderListQuerySchema,
  updateOrderSchema,
} from '../validators/orderValidators';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('Mongoose models, Zod validators, and Order API rules', () => {
  const app = createApp(testEnv);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves leading-zero phone numbers as strings and validates order bounds in Mongoose', () => {
    const validDoc = new OrderModel({
      orderId: 'TT-101',
      dedupeKey: 'abc123',
      customerName: 'Kavindi Perera',
      phoneNumber: '0771234567',
      address: '42 High Level Rd',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Maharagama',
      product: 'Glow Serum',
      quantity: 2,
      orderAmount: 4800,
    });
    expect(validDoc.validateSync()).toBeUndefined();
    expect(typeof validDoc.phoneNumber).toBe('string');
    expect(validDoc.phoneNumber).toBe('0771234567');

    const invalidDoc = new OrderModel({
      orderId: 'TT-102',
      dedupeKey: 'def456',
      customerName: 'Test User',
      phoneNumber: '0771234567',
      address: '10 Main St',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Colombo',
      product: 'Ring Light',
      quantity: 0,
      orderAmount: -50,
    });
    const err = invalidDoc.validateSync();
    expect(err?.errors.quantity).toBeDefined();
    expect(err?.errors.orderAmount).toBeDefined();
  });

  it('validates order creation, update, and filter queries with Zod', () => {
    const validCreate = createOrderSchema.safeParse({
      orderId: 'TT-500',
      customerName: 'Nuwan Bandara',
      phoneNumber: '+94719876543',
      address: '18 Galaha Rd',
      province: 'Central Province',
      district: 'Kandy',
      city: 'Peradeniya',
      product: 'Mic Duo',
      quantity: 1,
      orderAmount: 6500,
      priority: 'HIGH',
    });
    expect(validCreate.success).toBe(true);

    const invalidPhone = updateOrderSchema.safeParse({ phoneNumber: 'not-a-phone' });
    expect(invalidPhone.success).toBe(false);

    const parsedQuery = orderListQuerySchema.parse({
      status: 'PENDING',
      priority: 'HIGH',
      district: 'Kandy',
      page: '2',
      limit: '10',
    });
    expect(parsedQuery.status).toBe('PENDING');
    expect(parsedQuery.priority).toBe('HIGH');
    expect(parsedQuery.district).toBe('Kandy');
    expect(parsedQuery.page).toBe(2);
    expect(parsedQuery.limit).toBe(10);
  });

  it('returns 503 DATABASE_NOT_CONFIGURED on protected data routes when Atlas is disconnected', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(false);
    const res = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${testEnv.TOMS_API_TOKEN}`);

    expect(res.status).toBe(503);
    expect(res.body.error).toBe('DATABASE_NOT_CONFIGURED');
  });

  it('returns 409 VERSION_CONFLICT when updating an order with a stale version', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    const id = new Types.ObjectId().toString();

    vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValueOnce(null);
    vi.spyOn(OrderModel, 'exists').mockResolvedValueOnce({ _id: new Types.ObjectId(id) });

    const res = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Authorization', `Bearer ${testEnv.TOMS_API_TOKEN}`)
      .send({
        expectedVersion: 1,
        priority: 'HIGH',
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('VERSION_CONFLICT');
  });

  it('does not auto-cancel an order when saving a failed call outcome', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    const id = new Types.ObjectId();

    const updatedDoc = new OrderModel({
      _id: id,
      orderId: 'TT-20261209-1002',
      dedupeKey: 'k1',
      customerName: 'Nuwan Bandara',
      phoneNumber: '0719876543',
      address: '18 Galaha Rd',
      province: 'Central Province',
      district: 'Kandy',
      city: 'Peradeniya',
      product: 'Wireless Mic',
      quantity: 1,
      orderAmount: 6500,
      status: 'PENDING',
      priority: 'HIGH',
      callOutcome: 'NO_ANSWER',
      notes: 'No answer on first attempt',
      importedDate: new Date(),
      updatedDate: new Date(),
      version: 2,
    });

    const spy = vi.spyOn(OrderModel, 'findOneAndUpdate').mockResolvedValueOnce(updatedDoc);

    const res = await request(app)
      .patch(`/api/v1/orders/${id.toString()}`)
      .set('Authorization', `Bearer ${testEnv.TOMS_API_TOKEN}`)
      .send({
        expectedVersion: 1,
        callOutcome: 'NO_ANSWER',
        notes: 'No answer on first attempt',
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('PENDING');
    expect(res.body.callOutcome).toBe('NO_ANSWER');
    const updateArg = spy.mock.calls[0]?.[1] as { $set?: Record<string, unknown> };
    expect(updateArg.$set?.status).toBeUndefined();
  });
});
