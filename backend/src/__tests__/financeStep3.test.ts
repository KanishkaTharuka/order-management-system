import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import * as databaseConfig from '../config/database';
import { AdCampaignBudgetModel } from '../models/AdCampaignBudget';
import { AdSpendRuleModel } from '../models/AdSpendRule';
import { FinanceCategoryModel } from '../models/FinanceCategory';
import {
  ensureAdAutoIndexMigration,
  FinanceEntryModel,
  resetAdAutoIndexMigrationFlag,
} from '../models/FinanceEntry';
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

    vi.spyOn(FinanceEntryModel.collection, 'indexes').mockResolvedValue([
      { name: 'source_1_date_1_campaignId_1', key: { source: 1, date: 1, campaignId: 1 } },
    ] as never);
    vi.spyOn(AdCampaignBudgetModel, 'find').mockResolvedValue([] as never);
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

  it('campaign budget: distributes remainder to last day, catches up missed days, prevents duplicates, stops after last day, pauses, and coexists with daily rule', async () => {
    vi.spyOn(databaseConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(FinanceEntryModel.collection, 'indexes').mockResolvedValue([
      { name: 'source_1_date_1_campaignId_1', key: { source: 1, date: 1, campaignId: 1 } },
    ] as never);

    const ruleId = new Types.ObjectId('507f1f77bcf86cd799439062');
    let ruleState = {
      _id: ruleId,
      key: 'DEFAULT',
      dailyAmountCents: 100000,
      startDate: '2026-12-10',
      isActive: true,
      lastGeneratedDate: null as string | null,
      note: 'Always-on',
    };

    const campaignId = new Types.ObjectId('507f1f77bcf86cd799439063');
    let campaignState = {
      _id: campaignId,
      campaignName: 'Avurudu Promo',
      totalBudgetCents: 10000, // 10000 / 3 = 3333, 3333, 3334
      days: 3, // Dec 10, Dec 11, Dec 12
      startDate: '2026-12-10',
      isActive: true,
      lastGeneratedDate: null as string | null,
      note: 'Boost',
    };

    const entries: Array<{
      date: string;
      amountCents: number;
      campaignId: string | null;
      campaignName: string;
      note: string;
    }> = [];

    vi.spyOn(AdSpendRuleModel, 'findOne').mockImplementation(async () => ({ ...ruleState }) as never);
    vi.spyOn(AdSpendRuleModel, 'updateOne').mockImplementation(async (_q, update) => {
      ruleState = { ...ruleState, ...(update as { $set: Partial<typeof ruleState> }).$set };
      return {} as never;
    });

    vi.spyOn(AdCampaignBudgetModel, 'find').mockImplementation(async (filter) => {
      const wantActive = (filter as { isActive?: boolean })?.isActive;
      if (wantActive === undefined || campaignState.isActive === wantActive) {
        return [{ ...campaignState }] as never;
      }
      return [] as never;
    });
    vi.spyOn(AdCampaignBudgetModel, 'updateOne').mockImplementation(async (_q, update) => {
      campaignState = {
        ...campaignState,
        ...(update as { $set: Partial<typeof campaignState> }).$set,
      };
      return {} as never;
    });

    vi.spyOn(FinanceEntryModel, 'create').mockImplementation(async (doc) => {
      const payload = doc as {
        date: string;
        amountCents: number;
        campaignId?: Types.ObjectId | null;
        campaignName?: string;
        note?: string;
      };
      const cid = payload.campaignId ? payload.campaignId.toString() : null;
      if (entries.some((e) => e.date === payload.date && e.campaignId === cid)) {
        const dupErr = new Error('Duplicate key') as Error & { code: number };
        dupErr.code = 11000;
        throw dupErr;
      }
      entries.push({
        date: payload.date,
        amountCents: payload.amountCents,
        campaignId: cid,
        campaignName: payload.campaignName ?? '',
        note: payload.note ?? '',
      });
      return {} as never;
    });

    // Catch-up on Dec 11: 2 daily rule entries + 2 campaign entries (both allowed on same day)
    const dec11 = new Date('2026-12-11T10:00:00+05:30');
    const run1 = await runAdSpendCatchUp(dec11);
    expect(run1.createdCount).toBe(4);

    const campaignEntriesAfterDec11 = entries.filter((e) => e.campaignId === campaignId.toString());
    expect(campaignEntriesAfterDec11.map((e) => [e.date, e.amountCents])).toEqual([
      ['2026-12-10', 3333],
      ['2026-12-11', 3333],
    ]);
    expect(campaignEntriesAfterDec11[0].note).toContain('Avurudu Promo');

    // Duplicate run on same day creates 0
    const runDup = await runAdSpendCatchUp(dec11);
    expect(runDup.createdCount).toBe(0);

    // Pause campaign -> Dec 12 is skipped while paused
    campaignState.isActive = false;
    const dec12 = new Date('2026-12-12T10:00:00+05:30');
    await runAdSpendCatchUp(dec12);
    expect(entries.filter((e) => e.campaignId === campaignId.toString())).toHaveLength(2);

    // Resume on Dec 12 -> generates final day (Dec 12) with remainder and stops automatically
    campaignState.isActive = true;
    await runAdSpendCatchUp(dec12);
    const allCampaignEntries = entries.filter((e) => e.campaignId === campaignId.toString());
    expect(allCampaignEntries.map((e) => [e.date, e.amountCents])).toEqual([
      ['2026-12-10', 3333],
      ['2026-12-11', 3333],
      ['2026-12-12', 3334],
    ]);
    expect(allCampaignEntries.reduce((sum, e) => sum + e.amountCents, 0)).toBe(10000);
    expect(campaignState.isActive).toBe(false);

    // Subsequent day does NOT create any more entries for the completed campaign
    const dec13 = new Date('2026-12-13T10:00:00+05:30');
    await runAdSpendCatchUp(dec13);
    expect(entries.filter((e) => e.campaignId === campaignId.toString())).toHaveLength(3);
  });

  it('migrates legacy AD_AUTO { source, date } index to { source, date, campaignId } safely', async () => {
    resetAdAutoIndexMigrationFlag();
    const indexesSpy = vi.spyOn(FinanceEntryModel.collection, 'indexes').mockResolvedValue([
      { name: '_id_', key: { _id: 1 } },
      { name: 'source_1_date_1', key: { source: 1, date: 1 } },
    ] as never);
    const dropSpy = vi
      .spyOn(FinanceEntryModel.collection, 'dropIndex')
      .mockResolvedValue({} as never);
    const createIdxSpy = vi.spyOn(FinanceEntryModel, 'createIndexes').mockResolvedValue([] as never);

    await ensureAdAutoIndexMigration();

    expect(indexesSpy).toHaveBeenCalledTimes(1);
    expect(dropSpy).toHaveBeenCalledWith('source_1_date_1');
    expect(createIdxSpy).toHaveBeenCalledTimes(1);
  });
});
