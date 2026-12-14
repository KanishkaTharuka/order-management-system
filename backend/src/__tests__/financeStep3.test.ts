import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { AdSpendRuleModel } from '../models/AdSpendRule';
import { FinanceCategoryModel } from '../models/FinanceCategory';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { FinanceSettingsModel } from '../models/FinanceSettings';
import { runAdSpendCatchUp } from '../services/adSpendScheduler';
import * as categorySeeder from '../services/categorySeeder';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  TOMS_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('Finance Step 3 (Categories, Entries, Ads Scheduler, Settings)', () => {
  const app = createApp(testEnv);
  const authHeader = `Bearer ${testEnv.TOMS_API_TOKEN}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('protects system categories from rename/archive and allows custom add/edit/archive', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);

    const sysId = new Types.ObjectId('507f1f77bcf86cd799439041');
    vi.spyOn(FinanceCategoryModel, 'findById').mockResolvedValueOnce({
      _id: sysId,
      type: 'EXPENSE',
      name: 'Ads',
      isSystem: true,
      isActive: true,
    } as never);

    const sysRename = await request(app)
      .patch(`/api/v1/finance/categories/${sysId.toString()}`)
      .set('Authorization', authHeader)
      .send({ name: 'Marketing' });
    expect(sysRename.status).toBe(403);
    expect(sysRename.body.error).toBe('SYSTEM_CATEGORY_LOCKED');

    vi.spyOn(FinanceCategoryModel, 'findById').mockResolvedValueOnce({
      _id: sysId,
      type: 'EXPENSE',
      name: 'Ads',
      isSystem: true,
      isActive: true,
    } as never);
    const sysArchive = await request(app)
      .patch(`/api/v1/finance/categories/${sysId.toString()}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(sysArchive.status).toBe(403);

    const customId = new Types.ObjectId('507f1f77bcf86cd799439042');
    const now = new Date('2026-12-14T06:00:00.000Z');
    vi.spyOn(FinanceCategoryModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockResolvedValue(null),
    } as never);
    vi.spyOn(FinanceCategoryModel, 'create').mockResolvedValue({
      _id: customId,
      type: 'EXPENSE',
      name: 'Internet',
      isSystem: false,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as never);

    const createRes = await request(app)
      .post('/api/v1/finance/categories')
      .set('Authorization', authHeader)
      .send({ type: 'EXPENSE', name: 'Internet' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('Internet');

    vi.spyOn(FinanceCategoryModel, 'findById').mockResolvedValueOnce({
      _id: customId,
      type: 'EXPENSE',
      name: 'Internet',
      isSystem: false,
      isActive: true,
    } as never);
    vi.spyOn(FinanceCategoryModel, 'findByIdAndUpdate').mockResolvedValue({
      _id: customId,
      type: 'EXPENSE',
      name: 'Internet',
      isSystem: false,
      isActive: false,
      createdAt: now,
      updatedAt: now,
    } as never);

    const archiveRes = await request(app)
      .patch(`/api/v1/finance/categories/${customId.toString()}`)
      .set('Authorization', authHeader)
      .send({ isActive: false });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.isActive).toBe(false);
  });

  it('creates, edits, and deletes manual entries, and locks ORDER_DISPATCH entries', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(categorySeeder, 'ensureDefaultFinanceCategories').mockResolvedValue(undefined);

    const now = new Date('2026-12-14T06:00:00.000Z');
    const entryId = new Types.ObjectId('507f1f77bcf86cd799439051');

    vi.spyOn(FinanceCategoryModel, 'findOne').mockReturnValue({
      collation: vi.fn().mockResolvedValue({ name: 'Other', isActive: true }),
    } as never);
    vi.spyOn(FinanceEntryModel, 'create').mockResolvedValue({
      _id: entryId,
      type: 'EXPENSE',
      date: '2026-12-14',
      amountCents: 150000,
      category: 'Other',
      note: 'Office tape',
      source: 'MANUAL',
      createdAt: now,
      updatedAt: now,
    } as never);

    const createRes = await request(app)
      .post('/api/v1/finance/entries')
      .set('Authorization', authHeader)
      .send({
        type: 'EXPENSE',
        date: '2026-12-14',
        amountCents: 150000,
        category: 'Other',
        note: 'Office tape',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.source).toBe('MANUAL');

    vi.spyOn(FinanceEntryModel, 'findById').mockResolvedValueOnce({
      _id: entryId,
      type: 'EXPENSE',
      source: 'MANUAL',
    } as never);
    vi.spyOn(FinanceEntryModel, 'findByIdAndUpdate').mockResolvedValue({
      _id: entryId,
      type: 'EXPENSE',
      date: '2026-12-14',
      amountCents: 200000,
      category: 'Other',
      note: 'Updated tape',
      source: 'MANUAL',
      createdAt: now,
      updatedAt: now,
    } as never);

    const patchRes = await request(app)
      .patch(`/api/v1/finance/entries/${entryId.toString()}`)
      .set('Authorization', authHeader)
      .send({ amountCents: 200000, note: 'Updated tape' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.amountCents).toBe(200000);

    vi.spyOn(FinanceEntryModel, 'findById').mockResolvedValueOnce({
      _id: entryId,
      type: 'EXPENSE',
      source: 'MANUAL',
    } as never);
    vi.spyOn(FinanceEntryModel, 'findByIdAndDelete').mockResolvedValue({} as never);

    const delRes = await request(app)
      .delete(`/api/v1/finance/entries/${entryId.toString()}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    // ORDER_DISPATCH entry is locked
    vi.spyOn(FinanceEntryModel, 'findById').mockResolvedValueOnce({
      _id: entryId,
      type: 'INCOME',
      source: 'ORDER_DISPATCH',
    } as never);
    const lockedPatch = await request(app)
      .patch(`/api/v1/finance/entries/${entryId.toString()}`)
      .set('Authorization', authHeader)
      .send({ amountCents: 100 });
    expect(lockedPatch.status).toBe(403);
    expect(lockedPatch.body.error).toBe('ENTRY_LOCKED');

    vi.spyOn(FinanceEntryModel, 'findById').mockResolvedValueOnce({
      _id: entryId,
      type: 'INCOME',
      source: 'ORDER_DISPATCH',
    } as never);
    const lockedDel = await request(app)
      .delete(`/api/v1/finance/entries/${entryId.toString()}`)
      .set('Authorization', authHeader);
    expect(lockedDel.status).toBe(403);
  });

  it('ad scheduler creates 3 missed days, is idempotent, does not re-create deleted entries, and respects amount changes & pause/resume', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const ruleId = new Types.ObjectId('507f1f77bcf86cd799439061');
    let ruleState = {
      _id: ruleId,
      key: 'DEFAULT',
      dailyAmountCents: 250000,
      startDate: '2026-12-10',
      isActive: true,
      lastGeneratedDate: null as string | null,
      note: 'TikTok Ads',
    };
    const createdEntries: Array<{ date: string; amountCents: number }> = [];

    vi.spyOn(AdSpendRuleModel, 'findOne').mockImplementation(async () => ({ ...ruleState }) as never);
    vi.spyOn(AdSpendRuleModel, 'updateOne').mockImplementation(async (_q, update) => {
      const set = (update as { $set: Partial<typeof ruleState> }).$set;
      ruleState = { ...ruleState, ...set };
      return {} as never;
    });
    vi.spyOn(FinanceEntryModel, 'create').mockImplementation(async (doc) => {
      const payload = doc as { date: string; amountCents: number };
      if (createdEntries.some((e) => e.date === payload.date)) {
        const dupErr = new Error('Duplicate key') as Error & { code: number };
        dupErr.code = 11000;
        throw dupErr;
      }
      createdEntries.push({ date: payload.date, amountCents: payload.amountCents });
      return {} as never;
    });

    // 1. 3 missed days (Dec 10, Dec 11, Dec 12) -> 3 entries
    const dec12 = new Date('2026-12-12T10:00:00+05:30');
    const firstRun = await runAdSpendCatchUp(dec12);
    expect(firstRun.createdCount).toBe(3);
    expect(firstRun.lastGeneratedDate).toBe('2026-12-12');
    expect(createdEntries.map((e) => e.date)).toEqual([
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);

    // 2. Running twice on same day creates 0 duplicates
    const secondRun = await runAdSpendCatchUp(dec12);
    expect(secondRun.createdCount).toBe(0);
    expect(createdEntries).toHaveLength(3);

    // 3. Deleting an auto entry does NOT cause it to be re-created
    createdEntries.splice(1, 1); // remove 2026-12-11
    const afterDeleteRun = await runAdSpendCatchUp(dec12);
    expect(afterDeleteRun.createdCount).toBe(0);
    expect(createdEntries).toHaveLength(2);

    // 4. Changing dailyAmountCents only affects future days
    ruleState.dailyAmountCents = 300000;
    const dec13 = new Date('2026-12-13T10:00:00+05:30');
    const nextDayRun = await runAdSpendCatchUp(dec13);
    expect(nextDayRun.createdCount).toBe(1);
    expect(createdEntries.find((e) => e.date === '2026-12-10')?.amountCents).toBe(250000);
    expect(createdEntries.find((e) => e.date === '2026-12-13')?.amountCents).toBe(300000);

    // 5. Pause skips days
    ruleState.isActive = false;
    const dec15 = new Date('2026-12-15T10:00:00+05:30');
    const pausedRun = await runAdSpendCatchUp(dec15);
    expect(pausedRun.createdCount).toBe(0);
  });

  it('validates finance settings >= 0 integer cents', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);

    const invalidRes = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: -10, shippingFeeCents: 35000 });
    expect(invalidRes.status).toBe(400);

    const now = new Date('2026-12-14T06:00:00.000Z');
    vi.spyOn(FinanceSettingsModel, 'findOneAndUpdate').mockResolvedValue({
      _id: new Types.ObjectId(),
      packagingCostCents: 5000,
      shippingFeeCents: 35000,
      updatedAt: now,
    } as never);

    const validRes = await request(app)
      .put('/api/v1/finance/settings')
      .set('Authorization', authHeader)
      .send({ packagingCostCents: 5000, shippingFeeCents: 35000 });
    expect(validRes.status).toBe(200);
    expect(validRes.body.packagingCostCents).toBe(5000);
    expect(validRes.body.shippingFeeCents).toBe(35000);
  });
});
