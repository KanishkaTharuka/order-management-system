import crypto from 'crypto';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { SupplierRecord } from '@privateprofit/shared';
import { getDb } from '../client';
import { suppliers } from '../schema';

export type SupplierRow = typeof suppliers.$inferSelect;

export function serializeSupplierRow(row: SupplierRow): SupplierRecord {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? '',
    notes: row.notes ?? '',
    isActive: Boolean(row.isActive),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listSuppliersSqlite(activeOnly: boolean): SupplierRecord[] {
  const db = getDb();
  const whereClause = activeOnly ? eq(suppliers.isActive, true) : undefined;
  const rows = db
    .select()
    .from(suppliers)
    .where(whereClause)
    .orderBy(desc(suppliers.isActive), asc(suppliers.name))
    .all();
  return rows.map(serializeSupplierRow);
}

export function findSupplierByNameNocaseSqlite(
  name: string,
  excludeId?: string,
): SupplierRow | undefined {
  const db = getDb();
  const trimmed = name.trim();
  const cond = excludeId
    ? and(ne(suppliers.id, excludeId), sql`${suppliers.name} = ${trimmed} COLLATE NOCASE`)
    : sql`${suppliers.name} = ${trimmed} COLLATE NOCASE`;
  return db.select().from(suppliers).where(cond).get();
}

export function createSupplierSqlite(input: {
  name: string;
  phone?: string;
  notes?: string;
}): SupplierRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const inserted = db
    .insert(suppliers)
    .values({
      id: crypto.randomUUID(),
      name: input.name.trim(),
      phone: (input.phone ?? '').trim(),
      notes: (input.notes ?? '').trim(),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeSupplierRow(inserted);
}

export function updateSupplierSqlite(
  id: string,
  fields: {
    name?: string;
    phone?: string;
    notes?: string;
    isActive?: boolean;
  },
): SupplierRecord | null {
  const db = getDb();
  const updateData: Partial<typeof suppliers.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (fields.name !== undefined) updateData.name = fields.name.trim();
  if (fields.phone !== undefined) updateData.phone = fields.phone.trim();
  if (fields.notes !== undefined) updateData.notes = fields.notes.trim();
  if (fields.isActive !== undefined) updateData.isActive = fields.isActive;

  const updated = db
    .update(suppliers)
    .set(updateData)
    .where(eq(suppliers.id, id))
    .returning()
    .get();
  return updated ? serializeSupplierRow(updated) : null;
}
