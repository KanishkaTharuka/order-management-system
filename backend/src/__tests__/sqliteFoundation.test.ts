import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { SRI_LANKA_LOCATIONS_SEED } from '@privateprofit/shared';
import { createInMemoryTestDb } from '../db/client';
import {
  adCampaignBudgets,
  financeCategories,
  financeEntries,
  locations,
  orders,
  products,
} from '../db/schema';
import { seedDefaultFinanceCategoriesSqlite } from '../services/categorySeeder';
import { seedLocationsIfEmptySqlite } from '../services/locationSeeder';

describe('SQLite foundation & seeders', () => {
  it('runs migrations, enables foreign keys, and creates all 15 tables', () => {
    const conn = createInMemoryTestDb();
    try {
      const fk = conn.sqlite.pragma('foreign_keys', { simple: true });
      expect(fk).toBe(1);

      const tables = conn.sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '__drizzle_migrations'",
        )
        .all() as Array<{ name: string }>;

      const tableNames = tables.map((t) => t.name).sort();
      expect(tableNames).toEqual([
        'ad_campaign_budgets',
        'ad_spend_rules',
        'app_profile',
        'export_batch_orders',
        'export_batches',
        'finance_categories',
        'finance_entries',
        'finance_settings',
        'import_batches',
        'locations',
        'mapping_presets',
        'orders',
        'products',
        'stock_purchases',
        'suppliers',
      ]);
    } finally {
      conn.sqlite.close();
    }
  });

  it('enforces case-insensitive uniqueness on products.name and non-unique orders.dedupe_key', () => {
    const conn = createInMemoryTestDb();
    try {
      const { db } = conn;
      db.insert(products)
        .values({ id: crypto.randomUUID(), name: 'Widget Pro' })
        .run();

      expect(() =>
        db.insert(products)
          .values({ id: crypto.randomUUID(), name: 'widget pro' })
          .run(),
      ).toThrow();

      // orders.dedupe_key is intentionally non-unique
      const dupKey = 'abc123dedupe';
      const baseOrder = {
        orderId: 'ORD-1',
        dedupeKey: dupKey,
        customerName: 'Test Customer',
        phoneNumber: '0771234567',
        address: '123 Main St',
        province: 'Western',
        district: 'Colombo',
        city: 'Colombo 01',
        product: 'Widget Pro',
        quantity: 1,
        orderAmountCents: 150000,
      };
      db.insert(orders).values({ id: crypto.randomUUID(), ...baseOrder }).run();
      db.insert(orders).values({ id: crypto.randomUUID(), ...baseOrder }).run();

      const allOrders = db.select().from(orders).all();
      expect(allOrders).toHaveLength(2);
    } finally {
      conn.sqlite.close();
    }
  });

  it('enforces finance_entries partial unique indexes and ON DELETE RESTRICT on order_id', () => {
    const conn = createInMemoryTestDb();
    try {
      const { db } = conn;

      // Daily AD_AUTO (campaignId NULL): cannot insert two on the same date
      db.insert(financeEntries)
        .values({
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-15',
          amountCents: 50000,
          category: 'Ads',
          source: 'AD_AUTO',
          campaignId: null,
        })
        .run();

      expect(() =>
        db.insert(financeEntries)
          .values({
            id: crypto.randomUUID(),
            type: 'EXPENSE',
            date: '2026-12-15',
            amountCents: 50000,
            category: 'Ads',
            source: 'AD_AUTO',
            campaignId: null,
          })
          .run(),
      ).toThrow();

      // Campaign AD_AUTO on the same date is allowed, but duplicate for same campaign+date is blocked
      const campaignId = crypto.randomUUID();
      db.insert(adCampaignBudgets)
        .values({
          id: campaignId,
          campaignName: 'Dec Promo',
          totalBudgetCents: 300000,
          days: 3,
          startDate: '2026-12-15',
        })
        .run();

      db.insert(financeEntries)
        .values({
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: '2026-12-15',
          amountCents: 100000,
          category: 'Ads',
          source: 'AD_AUTO',
          campaignId,
          campaignName: 'Dec Promo',
        })
        .run();

      expect(() =>
        db.insert(financeEntries)
          .values({
            id: crypto.randomUUID(),
            type: 'EXPENSE',
            date: '2026-12-15',
            amountCents: 100000,
            category: 'Ads',
            source: 'AD_AUTO',
            campaignId,
            campaignName: 'Dec Promo',
          })
          .run(),
      ).toThrow();

      // ORDER_DISPATCH + ON DELETE RESTRICT on order_id
      const orderUuid = crypto.randomUUID();
      db.insert(orders)
        .values({
          id: orderUuid,
          orderId: 'ORD-2',
          dedupeKey: 'key-2',
          customerName: 'A',
          phoneNumber: '0771234567',
          address: 'Addr',
          province: 'Western',
          district: 'Colombo',
          city: 'Colombo 01',
          product: 'Widget Pro',
          quantity: 1,
          orderAmountCents: 200000,
        })
        .run();

      db.insert(financeEntries)
        .values({
          id: crypto.randomUUID(),
          type: 'INCOME',
          date: '2026-12-15',
          amountCents: 200000,
          category: 'Order Sales',
          source: 'ORDER_DISPATCH',
          orderId: orderUuid,
        })
        .run();

      expect(() =>
        db.insert(financeEntries)
          .values({
            id: crypto.randomUUID(),
            type: 'INCOME',
            date: '2026-12-15',
            amountCents: 200000,
            category: 'Order Sales',
            source: 'ORDER_DISPATCH',
            orderId: orderUuid,
          })
          .run(),
      ).toThrow();

      expect(() => db.delete(orders).where(eq(orders.id, orderUuid)).run()).toThrow();
    } finally {
      conn.sqlite.close();
    }
  });

  it('seeds default finance categories idempotently and preserves Other Income as non-system', () => {
    const conn = createInMemoryTestDb();
    try {
      const { db } = conn;
      seedDefaultFinanceCategoriesSqlite(db);
      seedDefaultFinanceCategoriesSqlite(db);

      const all = db.select().from(financeCategories).all();
      expect(all).toHaveLength(8);

      const otherIncome = all.find(
        (c) => c.type === 'INCOME' && c.name === 'Other Income',
      );
      expect(otherIncome?.isSystem).toBe(false);

      const ads = all.find((c) => c.type === 'EXPENSE' && c.name === 'Ads');
      expect(ads?.isSystem).toBe(true);
    } finally {
      conn.sqlite.close();
    }
  });

  it('seeds Sri Lanka locations when empty and skips when already populated', () => {
    const conn = createInMemoryTestDb();
    try {
      const { db } = conn;
      const expectedTotal = SRI_LANKA_LOCATIONS_SEED.reduce(
        (sum, group) => sum + group.cities.length,
        0,
      );

      const firstCount = seedLocationsIfEmptySqlite(db);
      expect(firstCount).toBe(expectedTotal);

      const secondCount = seedLocationsIfEmptySqlite(db);
      expect(secondCount).toBe(0);

      const rows = db.select().from(locations).all();
      expect(rows).toHaveLength(expectedTotal);
    } finally {
      conn.sqlite.close();
    }
  });
});
