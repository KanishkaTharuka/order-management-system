import crypto from 'crypto';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  like,
  lte,
  ne,
  or,
  sql,
  SQL,
} from 'drizzle-orm';
import {
  AdCampaignBudgetRecord,
  AdSpendRuleRecord,
  DEFAULT_LOW_STOCK_THRESHOLD,
  FinanceCategoryRecord,
  FinanceEntryListResponse,
  FinanceEntryRecord,
  FinanceEntrySource,
  FinanceEntryType,
  FinanceSettingsRecord,
} from '@privateprofit/shared';
import { getDb } from '../client';
import {
  adCampaignBudgets,
  adSpendRules,
  financeCategories,
  financeEntries,
  financeSettings,
} from '../schema';
import { seedDefaultFinanceCategoriesSqlite } from '../../services/categorySeeder';

export type FinanceCategoryRow = typeof financeCategories.$inferSelect;
export type FinanceSettingsRow = typeof financeSettings.$inferSelect;
export type FinanceEntryRow = typeof financeEntries.$inferSelect;
export type AdSpendRuleRow = typeof adSpendRules.$inferSelect;
export type AdCampaignBudgetRow = typeof adCampaignBudgets.$inferSelect;

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  return new Date(utc).toISOString().slice(0, 10);
}

function getTodayColomboDateStr(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function serializeFinanceCategoryRow(row: FinanceCategoryRow): FinanceCategoryRecord {
  return {
    id: row.id,
    type: row.type as FinanceEntryType,
    name: row.name,
    isSystem: Boolean(row.isSystem),
    isActive: Boolean(row.isActive),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeFinanceSettingsRow(row: FinanceSettingsRow): FinanceSettingsRecord {
  return {
    id: row.id,
    packagingCostCents: row.packagingCostCents,
    shippingFeeCents: row.shippingFeeCents,
    lowStockThreshold: row.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
    updatedAt: row.updatedAt,
  };
}

export function serializeFinanceEntryRow(row: FinanceEntryRow): FinanceEntryRecord {
  return {
    id: row.id,
    type: row.type as FinanceEntryType,
    date: row.date,
    amountCents: row.amountCents,
    category: row.category,
    note: row.note ?? '',
    source: row.source as FinanceEntrySource,
    orderId: row.orderId ?? undefined,
    campaignId: row.campaignId ?? undefined,
    campaignName: row.campaignName ?? '',
    isReversal: Boolean(row.isReversal),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeAdSpendRuleRow(row: AdSpendRuleRow): AdSpendRuleRecord {
  return {
    id: row.id,
    dailyAmountCents: row.dailyAmountCents,
    startDate: row.startDate,
    isActive: Boolean(row.isActive),
    lastGeneratedDate: row.lastGeneratedDate ?? null,
    note: row.note ?? '',
    updatedAt: row.updatedAt,
  };
}

export function serializeAdCampaignBudgetRow(
  row: AdCampaignBudgetRow,
): AdCampaignBudgetRecord {
  return {
    id: row.id,
    campaignName: row.campaignName,
    totalBudgetCents: row.totalBudgetCents,
    days: row.days,
    startDate: row.startDate,
    endDate: addDaysToDateStr(row.startDate, row.days - 1),
    isActive: Boolean(row.isActive),
    lastGeneratedDate: row.lastGeneratedDate ?? null,
    note: row.note ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// --- Categories ---

export function ensureFinanceCategoriesSqlite(): void {
  seedDefaultFinanceCategoriesSqlite(getDb());
}

export function listFinanceCategoriesSqlite(filters: {
  type?: FinanceEntryType;
  activeOnly?: boolean;
}): FinanceCategoryRecord[] {
  const db = getDb();
  seedDefaultFinanceCategoriesSqlite(db);
  const conditions: SQL[] = [];
  if (filters.type) conditions.push(eq(financeCategories.type, filters.type));
  if (filters.activeOnly) conditions.push(eq(financeCategories.isActive, true));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = db
    .select()
    .from(financeCategories)
    .where(whereClause)
    .orderBy(desc(financeCategories.isSystem), asc(financeCategories.name))
    .all();

  return rows.map(serializeFinanceCategoryRow);
}

export function findFinanceCategoryByNameNocaseSqlite(
  type: FinanceEntryType,
  name: string,
  options?: { activeOnly?: boolean; excludeId?: string },
): FinanceCategoryRow | undefined {
  const db = getDb();
  const trimmed = name.trim();
  const conditions: SQL[] = [
    eq(financeCategories.type, type),
    sql`${financeCategories.name} = ${trimmed} COLLATE NOCASE`,
  ];
  if (options?.activeOnly) conditions.push(eq(financeCategories.isActive, true));
  if (options?.excludeId) conditions.push(ne(financeCategories.id, options.excludeId));

  return db
    .select()
    .from(financeCategories)
    .where(and(...conditions))
    .get();
}

export function getFinanceCategoryByIdSqlite(id: string): FinanceCategoryRow | undefined {
  return getDb().select().from(financeCategories).where(eq(financeCategories.id, id)).get();
}

export function createFinanceCategorySqlite(input: {
  type: FinanceEntryType;
  name: string;
}): FinanceCategoryRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const inserted = db
    .insert(financeCategories)
    .values({
      id: crypto.randomUUID(),
      type: input.type,
      name: input.name.trim(),
      isSystem: false,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeFinanceCategoryRow(inserted);
}

export function updateFinanceCategorySqlite(
  id: string,
  fields: { name?: string; isActive?: boolean },
): FinanceCategoryRecord | null {
  const db = getDb();
  const updateData: Partial<typeof financeCategories.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (fields.name !== undefined) updateData.name = fields.name.trim();
  if (fields.isActive !== undefined) updateData.isActive = fields.isActive;

  const updated = db
    .update(financeCategories)
    .set(updateData)
    .where(eq(financeCategories.id, id))
    .returning()
    .get();
  return updated ? serializeFinanceCategoryRow(updated) : null;
}

// --- Settings ---

export function getOrCreateFinanceSettingsSqlite(): FinanceSettingsRecord {
  const db = getDb();
  const existing = db
    .select()
    .from(financeSettings)
    .where(eq(financeSettings.key, 'DEFAULT'))
    .get();
  if (existing) {
    return serializeFinanceSettingsRow(existing);
  }

  const now = new Date().toISOString();
  const inserted = db
    .insert(financeSettings)
    .values({
      id: crypto.randomUUID(),
      key: 'DEFAULT',
      packagingCostCents: 0,
      shippingFeeCents: 0,
      lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeFinanceSettingsRow(inserted);
}

export function upsertFinanceSettingsSqlite(input: {
  packagingCostCents: number;
  shippingFeeCents: number;
  lowStockThreshold?: number;
}): FinanceSettingsRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(financeSettings)
    .where(eq(financeSettings.key, 'DEFAULT'))
    .get();

  if (existing) {
    const updated = db
      .update(financeSettings)
      .set({
        packagingCostCents: input.packagingCostCents,
        shippingFeeCents: input.shippingFeeCents,
        lowStockThreshold: input.lowStockThreshold ?? existing.lowStockThreshold,
        updatedAt: now,
      })
      .where(eq(financeSettings.id, existing.id))
      .returning()
      .get();
    return serializeFinanceSettingsRow(updated);
  }

  const inserted = db
    .insert(financeSettings)
    .values({
      id: crypto.randomUUID(),
      key: 'DEFAULT',
      packagingCostCents: input.packagingCostCents,
      shippingFeeCents: input.shippingFeeCents,
      lowStockThreshold: input.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeFinanceSettingsRow(inserted);
}

// --- Entries ---

export interface ListFinanceEntriesQuery {
  type: FinanceEntryType;
  search?: string;
  category?: string;
  source?: FinanceEntrySource;
  dateFrom?: string;
  dateTo?: string;
  sortBy: 'NEWEST' | 'OLDEST' | 'HIGHEST_AMOUNT';
  page: number;
  limit: number;
}

export function listFinanceEntriesSqlite(
  query: ListFinanceEntriesQuery,
): FinanceEntryListResponse {
  const db = getDb();
  const conditions: SQL[] = [eq(financeEntries.type, query.type)];

  if (query.category) conditions.push(eq(financeEntries.category, query.category));
  if (query.source) conditions.push(eq(financeEntries.source, query.source));
  if (query.dateFrom) conditions.push(gte(financeEntries.date, query.dateFrom));
  if (query.dateTo) conditions.push(lte(financeEntries.date, query.dateTo));
  if (query.search) {
    const pattern = `%${escapeLike(query.search)}%`;
    const searchCond = or(
      like(financeEntries.category, pattern),
      like(financeEntries.note, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const orderByClauses = (() => {
    switch (query.sortBy) {
      case 'OLDEST':
        return [asc(financeEntries.date), asc(financeEntries.createdAt)];
      case 'HIGHEST_AMOUNT':
        return [desc(financeEntries.amountCents), desc(financeEntries.date)];
      case 'NEWEST':
      default:
        return [desc(financeEntries.date), desc(financeEntries.createdAt)];
    }
  })();

  const items = db
    .select()
    .from(financeEntries)
    .where(whereClause)
    .orderBy(...orderByClauses)
    .limit(query.limit)
    .offset(offset)
    .all();

  const aggRow = db
    .select({
      total: sql<number>`count(*)`,
      signedSum: sql<number>`COALESCE(SUM(CASE WHEN ${financeEntries.isReversal} = 1 THEN -${financeEntries.amountCents} ELSE ${financeEntries.amountCents} END), 0)`,
    })
    .from(financeEntries)
    .where(whereClause)
    .get();

  const total = aggRow?.total ?? 0;

  return {
    items: items.map(serializeFinanceEntryRow),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
    filteredTotalCents: aggRow?.signedSum ?? 0,
  };
}

export function getFinanceEntryByIdSqlite(id: string): FinanceEntryRow | undefined {
  return getDb().select().from(financeEntries).where(eq(financeEntries.id, id)).get();
}

export function createFinanceEntrySqlite(input: {
  type: FinanceEntryType;
  date: string;
  amountCents: number;
  category: string;
  note?: string;
}): FinanceEntryRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const inserted = db
    .insert(financeEntries)
    .values({
      id: crypto.randomUUID(),
      type: input.type,
      date: input.date,
      amountCents: input.amountCents,
      category: input.category,
      note: (input.note ?? '').trim(),
      source: 'MANUAL',
      orderId: null,
      campaignId: null,
      campaignName: '',
      isReversal: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeFinanceEntryRow(inserted);
}

export function updateFinanceEntrySqlite(
  id: string,
  fields: {
    date?: string;
    amountCents?: number;
    category?: string;
    note?: string;
  },
): FinanceEntryRecord | null {
  const db = getDb();
  const updateData: Partial<typeof financeEntries.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (fields.date !== undefined) updateData.date = fields.date;
  if (fields.amountCents !== undefined) updateData.amountCents = fields.amountCents;
  if (fields.category !== undefined) updateData.category = fields.category;
  if (fields.note !== undefined) updateData.note = fields.note.trim();

  const updated = db
    .update(financeEntries)
    .set(updateData)
    .where(eq(financeEntries.id, id))
    .returning()
    .get();
  return updated ? serializeFinanceEntryRow(updated) : null;
}

export function deleteFinanceEntrySqlite(id: string): void {
  getDb().delete(financeEntries).where(eq(financeEntries.id, id)).run();
}

// --- Ads Rule & Campaigns ---

export function getOrCreateAdSpendRuleSqlite(): AdSpendRuleRecord {
  const db = getDb();
  const existing = db
    .select()
    .from(adSpendRules)
    .where(eq(adSpendRules.key, 'DEFAULT'))
    .get();
  if (existing) {
    return serializeAdSpendRuleRow(existing);
  }

  const now = new Date().toISOString();
  const inserted = db
    .insert(adSpendRules)
    .values({
      id: crypto.randomUUID(),
      key: 'DEFAULT',
      dailyAmountCents: 0,
      startDate: getTodayColomboDateStr(),
      isActive: false,
      lastGeneratedDate: null,
      note: '',
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeAdSpendRuleRow(inserted);
}

export function getAdSpendRuleRowSqlite(): AdSpendRuleRow | undefined {
  return getDb()
    .select()
    .from(adSpendRules)
    .where(eq(adSpendRules.key, 'DEFAULT'))
    .get();
}

export function upsertAdSpendRuleSqlite(input: {
  dailyAmountCents: number;
  startDate: string;
  isActive: boolean;
  note: string;
  lastGeneratedDate: string | null;
}): AdSpendRuleRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getAdSpendRuleRowSqlite();

  if (existing) {
    const updated = db
      .update(adSpendRules)
      .set({
        dailyAmountCents: input.dailyAmountCents,
        startDate: input.startDate,
        isActive: input.isActive,
        note: input.note,
        lastGeneratedDate: input.lastGeneratedDate,
        updatedAt: now,
      })
      .where(eq(adSpendRules.id, existing.id))
      .returning()
      .get();
    return serializeAdSpendRuleRow(updated);
  }

  const inserted = db
    .insert(adSpendRules)
    .values({
      id: crypto.randomUUID(),
      key: 'DEFAULT',
      dailyAmountCents: input.dailyAmountCents,
      startDate: input.startDate,
      isActive: input.isActive,
      note: input.note,
      lastGeneratedDate: input.lastGeneratedDate,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeAdSpendRuleRow(inserted);
}

export function listAdCampaignsSqlite(): AdCampaignBudgetRecord[] {
  const db = getDb();
  const rows = db
    .select()
    .from(adCampaignBudgets)
    .orderBy(desc(adCampaignBudgets.createdAt))
    .all();
  return rows.map(serializeAdCampaignBudgetRow);
}

export function getAdCampaignByIdSqlite(id: string): AdCampaignBudgetRow | undefined {
  return getDb()
    .select()
    .from(adCampaignBudgets)
    .where(eq(adCampaignBudgets.id, id))
    .get();
}

export function createAdCampaignSqlite(input: {
  campaignName: string;
  totalBudgetCents: number;
  days: number;
  startDate: string;
  isActive: boolean;
  note: string;
}): AdCampaignBudgetRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const inserted = db
    .insert(adCampaignBudgets)
    .values({
      id: crypto.randomUUID(),
      campaignName: input.campaignName,
      totalBudgetCents: input.totalBudgetCents,
      days: input.days,
      startDate: input.startDate,
      isActive: input.isActive,
      lastGeneratedDate: null,
      note: input.note,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeAdCampaignBudgetRow(inserted);
}

export function updateAdCampaignSqlite(
  id: string,
  input: {
    campaignName: string;
    totalBudgetCents: number;
    days: number;
    startDate: string;
    isActive: boolean;
    note: string;
    lastGeneratedDate: string | null;
  },
): AdCampaignBudgetRecord | null {
  const db = getDb();
  const updated = db
    .update(adCampaignBudgets)
    .set({
      campaignName: input.campaignName,
      totalBudgetCents: input.totalBudgetCents,
      days: input.days,
      startDate: input.startDate,
      isActive: input.isActive,
      note: input.note,
      lastGeneratedDate: input.lastGeneratedDate,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(adCampaignBudgets.id, id))
    .returning()
    .get();
  return updated ? serializeAdCampaignBudgetRow(updated) : null;
}
