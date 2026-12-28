import crypto from 'crypto';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { ProductRecord, UnmatchedOrderProduct } from '@privateprofit/shared';
import { getDb } from '../client';
import { orders, products } from '../schema';

export type ProductRow = typeof products.$inferSelect;

export function serializeProductRow(row: ProductRow): ProductRecord {
  return {
    id: row.id,
    name: row.name,
    costPriceCents: row.costPriceCents,
    sellingPriceCents: row.sellingPriceCents,
    stockQuantity: row.stockQuantity,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listProductsSqlite(): ProductRecord[] {
  const db = getDb();
  const rows = db
    .select()
    .from(products)
    .orderBy(sql`${products.name} COLLATE NOCASE ASC`, asc(products.name))
    .all();
  return rows.map(serializeProductRow);
}

export function findProductByNameNocaseSqlite(
  name: string,
  excludeId?: string,
): ProductRow | undefined {
  const db = getDb();
  const trimmed = name.trim();
  const cond = excludeId
    ? and(ne(products.id, excludeId), sql`${products.name} = ${trimmed} COLLATE NOCASE`)
    : sql`${products.name} = ${trimmed} COLLATE NOCASE`;
  return db.select().from(products).where(cond).get();
}

export function createProductSqlite(input: {
  name: string;
  costPriceCents?: number;
  sellingPriceCents?: number;
  stockQuantity?: number;
}): ProductRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const inserted = db
    .insert(products)
    .values({
      id: crypto.randomUUID(),
      name: input.name.trim(),
      costPriceCents: input.costPriceCents ?? 0,
      sellingPriceCents: input.sellingPriceCents ?? 0,
      stockQuantity: input.stockQuantity ?? 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeProductRow(inserted);
}

export function updateProductSqlite(
  id: string,
  fields: {
    name?: string;
    costPriceCents?: number;
    sellingPriceCents?: number;
    stockQuantity?: number;
  },
): ProductRecord | null {
  const db = getDb();
  const updateData: Partial<typeof products.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (fields.name !== undefined) updateData.name = fields.name.trim();
  if (fields.costPriceCents !== undefined) updateData.costPriceCents = fields.costPriceCents;
  if (fields.sellingPriceCents !== undefined) {
    updateData.sellingPriceCents = fields.sellingPriceCents;
  }
  if (fields.stockQuantity !== undefined) updateData.stockQuantity = fields.stockQuantity;

  const updated = db
    .update(products)
    .set(updateData)
    .where(eq(products.id, id))
    .returning()
    .get();
  return updated ? serializeProductRow(updated) : null;
}

export function listUnmatchedOrderNamesSqlite(): UnmatchedOrderProduct[] {
  const db = getDb();
  const allProducts = db.select({ name: products.name }).from(products).all();
  const knownNames = new Set(allProducts.map((p) => p.name.trim().toLowerCase()));

  const orderCounts = db
    .select({
      product: orders.product,
      orderCount: sql<number>`count(*)`,
    })
    .from(orders)
    .groupBy(orders.product)
    .all();

  const merged = new Map<string, { name: string; orderCount: number }>();
  for (const row of orderCounts) {
    const trimmed = (row.product ?? '').trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (knownNames.has(lower)) continue;
    const existing = merged.get(lower);
    if (existing) {
      existing.orderCount += row.orderCount;
    } else {
      merged.set(lower, { name: trimmed, orderCount: row.orderCount });
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => b.orderCount - a.orderCount || a.name.localeCompare(b.name),
  );
}
