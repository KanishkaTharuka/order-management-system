import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, initSqliteDatabase } from '../db/client';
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
  TOMS_DB_PATH: ':memory:',
};

describe('SQLite Orders, Locations, Dashboard, Backup & Zod Validators', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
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

  it('returns 503 DATABASE_UNAVAILABLE on SQLite routes when SQLite is not initialized', async () => {
    closeSqliteDatabase();
    const res = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', authHeader);

    expect(res.status).toBe(503);
    expect(res.body.error).toBe('DATABASE_UNAVAILABLE');
  });

  it('creates orders preserving leading-zero phones and rupee/cents conversion, and supports filtering & priority sort', async () => {
    const create1 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authHeader)
      .send({
        orderId: 'TT-101',
        customerName: 'Kavindi Perera',
        phoneNumber: '0771234567',
        address: '42 High Level Rd',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Maharagama',
        product: 'Glow Serum',
        quantity: 2,
        orderAmount: 1250.5,
        priority: 'LOW',
      });

    expect(create1.status).toBe(201);
    expect(create1.body.phoneNumber).toBe('0771234567');
    expect(create1.body.orderAmount).toBe(1250.5);
    expect(create1.body.version).toBe(1);
    expect(create1.body.updatedDate).toBeDefined();

    const create2 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authHeader)
      .send({
        orderId: 'TT-102',
        customerName: 'Nuwan Bandara',
        phoneNumber: '0719876543',
        address: '18 Galaha Rd',
        province: 'Central Province',
        district: 'Kandy',
        city: 'Peradeniya',
        product: 'Mic Duo',
        quantity: 1,
        orderAmount: 6500,
        priority: 'HIGH',
      });
    expect(create2.status).toBe(201);

    const listRes = await request(app)
      .get('/api/v1/orders?sortBy=HIGH_PRIORITY_FIRST')
      .set('Authorization', authHeader);

    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(2);
    expect(listRes.body.items[0].orderId).toBe('TT-102');
    expect(listRes.body.counts.all).toBe(2);
    expect(listRes.body.counts.pending).toBe(2);
    expect(listRes.body.products).toEqual(['Glow Serum', 'Mic Duo']);
  });

  it('returns 409 VERSION_CONFLICT on stale expectedVersion and preserves status on callOutcome update', async () => {
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authHeader)
      .send({
        orderId: 'TT-20261209-1002',
        customerName: 'Nuwan Bandara',
        phoneNumber: '0719876543',
        address: '18 Galaha Rd',
        province: 'Central Province',
        district: 'Kandy',
        city: 'Peradeniya',
        product: 'Wireless Mic',
        quantity: 1,
        orderAmount: 6500,
        priority: 'HIGH',
      });
    const id = created.body.id as string;

    const patchRes = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Authorization', authHeader)
      .send({
        expectedVersion: 1,
        callOutcome: 'NO_ANSWER',
        notes: 'No answer on first attempt',
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.status).toBe('PENDING');
    expect(patchRes.body.callOutcome).toBe('NO_ANSWER');
    expect(patchRes.body.version).toBe(2);

    const conflictRes = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Authorization', authHeader)
      .send({
        expectedVersion: 1,
        priority: 'LOW',
      });

    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error).toBe('VERSION_CONFLICT');
  });

  it('returns 503 DISPATCH_RETURN_MIGRATION_PENDING for dispatch and return until Phase E', async () => {
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authHeader)
      .send({
        orderId: 'TT-999',
        customerName: 'Test User',
        phoneNumber: '0770001111',
        address: '10 Main St',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Serum',
        quantity: 1,
        orderAmount: 1000,
      });
    const id = created.body.id as string;

    const dispatchRes = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Authorization', authHeader)
      .send({ status: 'DISPATCHED' });
    expect(dispatchRes.status).toBe(503);
    expect(dispatchRes.body.error).toBe('DISPATCH_RETURN_MIGRATION_PENDING');

    const returnRes = await request(app)
      .post(`/api/v1/orders/${id}/return`)
      .set('Authorization', authHeader)
      .send({ condition: 'RESELLABLE', returnCourierFeeCents: 0 });
    expect(returnRes.status).toBe(503);
    expect(returnRes.body.error).toBe('DISPATCH_RETURN_MIGRATION_PENDING');
  });

  it('supports locations CRUD, dashboard stats, and JSON backup export on SQLite', async () => {
    const locsRes = await request(app)
      .get('/api/v1/locations')
      .set('Authorization', authHeader);
    expect(locsRes.status).toBe(200);
    expect(locsRes.body.length).toBeGreaterThan(0);

    const dupLocRes = await request(app)
      .post('/api/v1/locations')
      .set('Authorization', authHeader)
      .send({
        province: locsRes.body[0].province,
        district: locsRes.body[0].district.toLowerCase(),
        city: locsRes.body[0].city.toUpperCase(),
      });
    expect(dupLocRes.status).toBe(409);
    expect(dupLocRes.body.error).toBe('DUPLICATE_LOCATION');

    await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authHeader)
      .send({
        orderId: 'TT-DASH-1',
        customerName: 'Dash User',
        phoneNumber: '0771112222',
        address: '123 Road',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Serum',
        quantity: 1,
        orderAmount: 2500,
        priority: 'HIGH',
      });

    const statsRes = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Authorization', authHeader);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.totalOrders).toBe(1);
    expect(statsRes.body.pendingOrders).toBe(1);
    expect(statsRes.body.highPriorityOrders).toBe(1);

    const backupRes = await request(app)
      .get('/api/v1/backup/export')
      .set('Authorization', authHeader);
    expect(backupRes.status).toBe(200);
    expect(backupRes.body.schemaVersion).toBe(1);
    expect(backupRes.body.orders).toHaveLength(1);
    expect(backupRes.body.locations.length).toBeGreaterThan(0);
  });
});
