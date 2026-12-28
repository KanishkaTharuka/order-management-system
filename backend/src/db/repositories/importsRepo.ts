import crypto from 'crypto';
import { desc, eq } from 'drizzle-orm';
import {
  ImportBatchRecord,
  ImportColumnMapping,
  MappingPresetDTO,
  OrderPriority,
  ImportPreviewRow,
} from '@privateprofit/shared';
import { getDb } from '../client';
import { importBatches, locations, mappingPresets, orders } from '../schema';

export function listActiveLocationsSqlite(): Array<{
  province: string;
  district: string;
  city: string;
}> {
  const db = getDb();
  return db
    .select({
      province: locations.province,
      district: locations.district,
      city: locations.city,
    })
    .from(locations)
    .where(eq(locations.isActive, true))
    .all();
}

export function listExistingOrderDedupeInfoSqlite(): Array<{
  orderId: string;
  dedupeKey: string;
}> {
  const db = getDb();
  return db
    .select({
      orderId: orders.orderId,
      dedupeKey: orders.dedupeKey,
    })
    .from(orders)
    .all();
}

export function commitImportBatchSqlite(input: {
  sourceFilename: string;
  sheetName: string;
  mapping: ImportColumnMapping;
  totalRows: number;
  validRows: ImportPreviewRow[];
  invalidRows: ImportPreviewRow[];
  duplicateRows: ImportPreviewRow[];
  skippedCount: number;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  defaultPriority: OrderPriority;
}): ImportBatchRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const batchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const errorSamples = input.invalidRows.slice(0, 25).map((r) => ({
      rowNumber: r.rowNumber,
      reason: r.errors.join('; '),
    }));

    tx.insert(importBatches)
      .values({
        id: batchId,
        importedAt,
        sourceFilename: input.sourceFilename,
        sheetName: input.sheetName,
        columnMappingUsed: JSON.stringify(input.mapping ?? {}),
        totalRows: input.totalRows,
        importedCount: input.validRows.length,
        failedCount: input.invalidRows.length,
        duplicateCount: input.duplicateRows.length,
        skippedCount: input.skippedCount,
        status: input.status,
        errorSamples: JSON.stringify(errorSamples),
      })
      .run();

    if (input.validRows.length > 0) {
      tx.insert(orders)
        .values(
          input.validRows.map((row) => ({
            id: crypto.randomUUID(),
            orderId: row.orderId,
            dedupeKey: row.dedupeKey,
            customerName: row.customerName,
            phoneNumber: row.phoneNumber,
            secondaryPhoneNumber: row.secondaryPhoneNumber ?? '',
            address: row.address,
            province: row.province,
            district: row.district,
            city: row.city,
            product: row.product,
            quantity: row.quantity,
            orderAmountCents: Math.round(row.orderAmount * 100),
            status: 'PENDING',
            priority: input.defaultPriority,
            callOutcome: 'NONE',
            notes: row.notes,
            importBatchId: batchId,
            importedDate: importedAt,
            version: 1,
            createdAt: importedAt,
            updatedDate: importedAt,
          })),
        )
        .run();
    }

    return {
      id: batchId,
      importedAt,
      sourceFilename: input.sourceFilename,
      sheetName: input.sheetName,
      totalRows: input.totalRows,
      importedCount: input.validRows.length,
      failedCount: input.invalidRows.length,
      duplicateCount: input.duplicateRows.length,
      status: input.status,
    };
  });
}

export function listImportHistorySqlite(limit = 100): ImportBatchRecord[] {
  const db = getDb();
  const rows = db
    .select()
    .from(importBatches)
    .orderBy(desc(importBatches.importedAt))
    .limit(limit)
    .all();

  return rows.map((b) => ({
    id: b.id,
    importedAt: b.importedAt,
    sourceFilename: b.sourceFilename,
    sheetName: b.sheetName,
    totalRows: b.totalRows,
    importedCount: b.importedCount,
    failedCount: b.failedCount,
    duplicateCount: b.duplicateCount,
    status: b.status as ImportBatchRecord['status'],
  }));
}

export function listAllImportBatchesForBackupSqlite() {
  const db = getDb();
  const rows = db
    .select()
    .from(importBatches)
    .orderBy(desc(importBatches.importedAt))
    .all();

  return rows.map((b) => ({
    _id: b.id,
    id: b.id,
    importedAt: b.importedAt,
    sourceFilename: b.sourceFilename,
    sheetName: b.sheetName,
    columnMappingUsed: JSON.parse(b.columnMappingUsed || '{}'),
    totalRows: b.totalRows,
    importedCount: b.importedCount,
    failedCount: b.failedCount,
    duplicateCount: b.duplicateCount,
    skippedCount: b.skippedCount,
    status: b.status,
    errorSamples: JSON.parse(b.errorSamples || '[]'),
  }));
}

export function listMappingPresetsSqlite(): MappingPresetDTO[] {
  const db = getDb();
  const rows = db
    .select()
    .from(mappingPresets)
    .orderBy(desc(mappingPresets.updatedAt))
    .all();

  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    sheetName: p.sheetName ?? undefined,
    mapping: JSON.parse(p.mapping) as ImportColumnMapping,
  }));
}

export function upsertMappingPresetSqlite(input: {
  name: string;
  sheetName?: string;
  mapping: ImportColumnMapping;
}): MappingPresetDTO {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(mappingPresets)
    .where(eq(mappingPresets.name, input.name))
    .get();

  if (existing) {
    const updated = db
      .update(mappingPresets)
      .set({
        sheetName: input.sheetName ?? null,
        mapping: JSON.stringify(input.mapping),
        updatedAt: now,
      })
      .where(eq(mappingPresets.id, existing.id))
      .returning()
      .get();

    return {
      id: updated.id,
      name: updated.name,
      sheetName: updated.sheetName ?? undefined,
      mapping: JSON.parse(updated.mapping) as ImportColumnMapping,
    };
  }

  const id = crypto.randomUUID();
  const inserted = db
    .insert(mappingPresets)
    .values({
      id,
      name: input.name,
      sheetName: input.sheetName ?? null,
      mapping: JSON.stringify(input.mapping),
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  return {
    id: inserted.id,
    name: inserted.name,
    sheetName: inserted.sheetName ?? undefined,
    mapping: JSON.parse(inserted.mapping) as ImportColumnMapping,
  };
}
