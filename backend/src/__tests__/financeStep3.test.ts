import crypto from 'crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import { adCampaignBudgets, adSpendRules, financeEntries, orders } from '../db/schema';
import {
  addDaysToDateString,
  getTodayColomboDate,
  runAdSpendCatchUp,
} from '../services/adSpendScheduler';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
  PRIVATEPROFIT_DB_PATH: ':memory:',
};

describe('Finance Step 3 (SQLite Categories, Entries, Ads Scheduler, Settings)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`;

  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('protects system categories from rename/archive and allows custom add/edit/archive', async () => {
    const listRes = await request(app)
      .get('/api/v1/finance/categories')
      .set('Authorization', authHeader);
    expect(listRes.status).toBe(200);
    const adsCat = (listRes.body as Array<{ id: string; name: string; isSystem: boolean }>).find(
      (c) => c.name === 'Ads',
    );
    expect(adsCat).toBeDefined();

    const sysRename = await request(app)
      .patch(`/api/v1/finance/categories/${adsCat!.id}`)
      .set('Authorization', authHeader)
      .send({ name: 'Marketing' });
    expect(sysRename.status).toBe(403);
    expect(sysRename.body.error).toBe('SYSTEM_CATEGORY_LOCKED');

    const sysArchive = await request(app)
      .patch(`/api/v1/finance/categories/${adsCat!.id}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(sysArchive.status).toBe(403);

    const createRes = await request(app)
      .post('/api/v1/finance/categories')
      .set('Authorization', authHeader)
      .send({ type: 'EXPENSE', name: 'Internet' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('Internet');

    const archiveRes = await request(app)
      .patch(`/api/v1/finance/categories/${createRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.isActive).toBe(false);
  });

  it('creates, edits, deletes manual entries, computes signed filteredTotalCents, and locks ORDER_DISPATCH entries', async () => {
    const createRes = await request(app)
      .post('/api/v1/finance/entries')
      .set('Authorization', authHeader)
      .send({
        type: 'EXPENSE',
        date: '2026-12-14',
        amountCents: 150000,
        category: 'other',
        note: 'Office tape',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.source).toBe('MANUAL');
    expect(createRes.body.category).toBe('Other');

    const patchRes = await request(app)
      .patch(`/api/v1/finance/entries/${createRes.body.id}`)
      .set('Authorization', authHeader)
      .send({ amountCents: 200000, note: 'Tape + boxes' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.amountCents).toBe(200000);

    // Insert ORDER_DISPATCH and ORDER_RETURN reversal entries to verify signed sum & lock
    const db = getDb();
    const orderUuid = crypto.randomUUID();
    db.insert(orders)
      .values({
        id: orderUuid,
        orderId: 'ORD-1',
        dedupeKey: 'dk1',
        customerName: 'A',
        phoneNumber: '0771234567',
        address: 'Addr',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Serum',
        quantity: 1,
        orderAmountCents: 100000,
      })
      .run();

    const dispatchEntryId = crypto.randomUUID();
    db.insert(financeEntries)
      .values([
        {
          id: dispatchEntryId,
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 50000,
          category: 'Product Cost',
          source: 'ORDER_DISPATCH',
          orderId: orderUuid,
          isReversal: false,
        },
        {
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 50000,
          category: 'Product Cost',
          source: 'ORDER_RETURN',
          orderId: orderUuid,
          isReversal: true,
        },
      ])
      .run();

    const listRes = await request(app)
      .get('/api/v1/finance/entries?type=EXPENSE')
      .set('Authorization', authHeader);
    expect(listRes.status).toBe(200);
    expect(listRes.body.filteredTotalCents).toBe(200000);

    const lockedPatch = await request(app)
      .patch(`/api/v1/finance/entries/${dispatchEntryId}`)
      .set('Authorization', authHeader)
      .send({ amountCents: 100 });
    expect(lockedPatch.status).toBe(403);
    expect(lockedPatch.body.error).toBe('ENTRY_LOCKED');

    const lockedDel = await request(app)
      .delete(`/api/v1/finance/entries/${dispatchEntryId}`)
      .set('Authorization', authHeader);
    expect(lockedDel.status).toBe(403);

    const delRes = await request(app)
      .delete(`/api/v1/finance/entries/${createRes.body.id}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);
  });

  it('runs ad spend catch-up idempotently and respects pause/resume without backfilling paused days', async () => {
    const db = getDb();
    const today = getTodayColomboDate();
    const twoDaysAgo = addDaysToDateString(today, -2);

    db.insert(adSpendRules)
      .values({
        id: crypto.randomUUID(),
        key: 'DEFAULT',
        dailyAmountCents: 250000,
        startDate: twoDaysAgo,
        isActive: true,
        lastGeneratedDate: null,
        note: 'Daily FB Ads',
      })
      .run();

    const first = await runAdSpendCatchUp();
    expect(first.createdCount).toBe(3);
    expect(first.lastGeneratedDate).toBe(today);

    const second = await runAdSpendCatchUp();
    expect(second.createdCount).toBe(0);

    // Pause rule, set lastGeneratedDate to 5 days ago, then resume via PUT /rule
    const fiveDaysAgo = addDaysToDateString(today, -5);
    db.update(adSpendRules)
      .set({ isActive: false, lastGeneratedDate: fiveDaysAgo, startDate: fiveDaysAgo })
      .run();
    db.delete(financeEntries).run();

    const resumeRes = await request(app)
      .put('/api/v1/finance/ads/rule')
      .set('Authorization', authHeader)
      .send({
        dailyAmountCents: 300000,
        startDate: fiveDaysAgo,
        isActive: true,
        note: 'Resumed',
      });
    expect(resumeRes.status).toBe(200);
    // Only today should be generated (paused days are NOT backfilled)
    expect(resumeRes.body.createdCount).toBe(1);
  });

  it('splits campaign budget with remainder on last day and auto-deactivates after endDate', async () => {
    const db = getDb();
    const today = getTodayColomboDate();
    const twoDaysAgo = addDaysToDateString(today, -2);

    const createRes = await request(app)
      .post('/api/v1/finance/ads/campaigns')
      .set('Authorization', authHeader)
      .send({
        campaignName: 'Flash Sale',
        totalBudgetCents: 100000,
        days: 3,
        startDate: twoDaysAgo,
        isActive: true,
        note: 'Boost',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.createdCount).toBe(3);
    expect(createRes.body.isActive).toBe(false);

    const entries = db.select().from(financeEntries).all();
    const amounts = entries.map((e) => e.amountCents).sort((a, b) => a - b);
    expect(amounts).toEqual([33333, 33333, 33334]);

    const campaigns = db.select().from(adCampaignBudgets).all();
    expect(campaigns[0].isActive).toBe(false);
  });

  it('gets and updates finance settings', async () => {
    const getRes = await request(app)
      .get('/api/v1/finance/settings')
      .set('Authorization', authHeader);
    expect(getRes.status).toBe(200);
    expect(getRes.body.packagingCostCents).toBe(0);
    expect(getRes.body.shippingFeeCents).toBe(0);

    const putRes = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: 5000, shippingFeeCents: 30000 });
    expect(putRes.status).toBe(200);
    expect(putRes.body.packagingCostCents).toBe(5000);
    expect(putRes.body.shippingFeeCents).toBe(30000);
  });
});
