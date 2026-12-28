import crypto from 'crypto';
import { and, desc, eq, inArray, isNull, sql, SQL } from 'drizzle-orm';
import { ExportBatchRecord, OrderRecord } from '@privateprofit/shared';
import { AppError } from '../../middleware/errorHandler';
import { getDb } from '../client';
import { exportBatches, exportBatchOrders, orders } from '../schema';
import { serializeOrderRow } from './ordersRepo';

export function listEligibleOrdersForExportSqlite(input: {
  orderIds?: string[];
  includePreviouslyExported: boolean;
}): OrderRecord[] {
  const db = getDb();
  const conditions: SQL[] = [eq(orders.status, 'CONFIRMED')];

  if (input.orderIds && input.orderIds.length > 0) {
    conditions.push(inArray(orders.id, input.orderIds));
  }
  if (!input.includePreviouslyExported) {
    conditions.push(isNull(orders.exportedAt));
  }

  const rows = db
    .select()
    .from(orders)
    .where(and(...conditions))
    .orderBy(desc(orders.importedDate))
    .all();

  return rows.map(serializeOrderRow);
}

export function createExportBatchSqlite(input: {
  exportedAt: string;
  fileName: string;
  orderIds: string[];
}): ExportBatchRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const batchId = crypto.randomUUID();
    tx.insert(exportBatches)
      .values({
        id: batchId,
        exportedAt: input.exportedAt,
        fileName: input.fileName,
        orderCount: input.orderIds.length,
        processingStatus: 'GENERATED',
        confirmedAt: null,
      })
      .run();

    if (input.orderIds.length > 0) {
      tx.insert(exportBatchOrders)
        .values(
          input.orderIds.map((orderId) => ({
            batchId,
            orderId,
          })),
        )
        .run();
    }

    return {
      id: batchId,
      exportedAt: input.exportedAt,
      fileName: input.fileName,
      orderCount: input.orderIds.length,
      processingStatus: 'GENERATED',
      confirmedAt: null,
    };
  });
}

export function confirmExportBatchProcessedSqlite(batchId: string): ExportBatchRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const batch = tx
      .select()
      .from(exportBatches)
      .where(eq(exportBatches.id, batchId))
      .get();

    if (!batch) {
      throw new AppError('Export batch not found.', 404, 'BATCH_NOT_FOUND');
    }

    if (batch.processingStatus === 'CONFIRMED_PROCESSED') {
      return {
        id: batch.id,
        exportedAt: batch.exportedAt,
        fileName: batch.fileName,
        orderCount: batch.orderCount,
        processingStatus: 'CONFIRMED_PROCESSED',
        confirmedAt: batch.confirmedAt ?? null,
      };
    }

    const confirmedAt = new Date().toISOString();

    tx.update(exportBatches)
      .set({
        processingStatus: 'CONFIRMED_PROCESSED',
        confirmedAt,
      })
      .where(eq(exportBatches.id, batchId))
      .run();

    const linkedRows = tx
      .select({ orderId: exportBatchOrders.orderId })
      .from(exportBatchOrders)
      .where(eq(exportBatchOrders.batchId, batchId))
      .all();

    const linkedOrderIds = linkedRows.map((r) => r.orderId);
    if (linkedOrderIds.length > 0) {
      tx.update(orders)
        .set({
          exportedAt: confirmedAt,
          lastExportBatchId: batch.id,
          updatedDate: confirmedAt,
          version: sql`${orders.version} + 1`,
        })
        .where(and(inArray(orders.id, linkedOrderIds), eq(orders.status, 'CONFIRMED')))
        .run();
    }

    return {
      id: batch.id,
      exportedAt: batch.exportedAt,
      fileName: batch.fileName,
      orderCount: batch.orderCount,
      processingStatus: 'CONFIRMED_PROCESSED',
      confirmedAt,
    };
  });
}

export function listExportHistorySqlite(limit = 100): ExportBatchRecord[] {
  const db = getDb();
  const rows = db
    .select()
    .from(exportBatches)
    .orderBy(desc(exportBatches.exportedAt))
    .limit(limit)
    .all();

  return rows.map((b) => ({
    id: b.id,
    exportedAt: b.exportedAt,
    fileName: b.fileName,
    orderCount: b.orderCount,
    processingStatus: b.processingStatus as ExportBatchRecord['processingStatus'],
    confirmedAt: b.confirmedAt ?? null,
  }));
}

export function listAllExportBatchesForBackupSqlite() {
  const db = getDb();
  const batches = db
    .select()
    .from(exportBatches)
    .orderBy(desc(exportBatches.exportedAt))
    .all();

  const links = db.select().from(exportBatchOrders).all();
  const orderIdsByBatch = new Map<string, string[]>();
  for (const link of links) {
    const arr = orderIdsByBatch.get(link.batchId) ?? [];
    arr.push(link.orderId);
    orderIdsByBatch.set(link.batchId, arr);
  }

  return batches.map((b) => ({
    _id: b.id,
    id: b.id,
    exportedAt: b.exportedAt,
    fileName: b.fileName,
    orderIds: orderIdsByBatch.get(b.id) ?? [],
    orderCount: b.orderCount,
    processingStatus: b.processingStatus,
    confirmedAt: b.confirmedAt ?? null,
  }));
}
