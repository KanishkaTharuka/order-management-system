import crypto from 'crypto';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  like,
  lte,
  or,
  sql,
  SQL,
} from 'drizzle-orm';
import {
  PurchasePaymentStatus,
  StockPurchaseListResponse,
  StockPurchaseRecord,
} from '@privateprofit/shared';
import { AppError } from '../../middleware/errorHandler';
import { getDb } from '../client';
import { products, stockPurchases, suppliers } from '../schema';

export type StockPurchaseRow = typeof stockPurchases.$inferSelect;

export function serializeStockPurchaseRow(row: StockPurchaseRow): StockPurchaseRecord {
  return {
    id: row.id,
    productId: row.productId,
    productName: row.productName,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    quantity: row.quantity,
    unitPriceCents: row.unitPriceCents,
    transportCostCents: row.transportCostCents,
    totalCostCents: row.totalCostCents,
    purchaseDate: row.purchaseDate,
    paymentStatus: row.paymentStatus as PurchasePaymentStatus,
    notes: row.notes ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getTodayColomboDateString(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function parsePurchaseDateIso(value?: string): string {
  const raw = value?.trim() || getTodayColomboDateString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T00:00:00.000+05:30`).toISOString();
  }
  return new Date(raw).toISOString();
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export interface ListStockPurchasesQuery {
  search?: string;
  supplierId?: string;
  productId?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: 'NEWEST' | 'OLDEST' | 'HIGHEST_TOTAL';
  page: number;
  limit: number;
}

export function listStockPurchasesSqlite(
  query: ListStockPurchasesQuery,
): StockPurchaseListResponse {
  const db = getDb();
  const conditions: SQL[] = [];

  if (query.supplierId) conditions.push(eq(stockPurchases.supplierId, query.supplierId));
  if (query.productId) conditions.push(eq(stockPurchases.productId, query.productId));
  if (query.dateFrom) {
    conditions.push(
      gte(
        stockPurchases.purchaseDate,
        new Date(`${query.dateFrom}T00:00:00.000+05:30`).toISOString(),
      ),
    );
  }
  if (query.dateTo) {
    conditions.push(
      lte(
        stockPurchases.purchaseDate,
        new Date(`${query.dateTo}T23:59:59.999+05:30`).toISOString(),
      ),
    );
  }
  if (query.search) {
    const pattern = `%${escapeLike(query.search)}%`;
    const searchCond = or(
      like(stockPurchases.productName, pattern),
      like(stockPurchases.supplierName, pattern),
      like(stockPurchases.notes, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const orderByClauses = (() => {
    switch (query.sortBy) {
      case 'OLDEST':
        return [asc(stockPurchases.purchaseDate), asc(stockPurchases.createdAt)];
      case 'HIGHEST_TOTAL':
        return [desc(stockPurchases.totalCostCents), desc(stockPurchases.purchaseDate)];
      case 'NEWEST':
      default:
        return [desc(stockPurchases.purchaseDate), desc(stockPurchases.createdAt)];
    }
  })();

  const items = db
    .select()
    .from(stockPurchases)
    .where(whereClause)
    .orderBy(...orderByClauses)
    .limit(query.limit)
    .offset(offset)
    .all();

  const totalRow = db
    .select({ count: sql<number>`count(*)` })
    .from(stockPurchases)
    .where(whereClause)
    .get();
  const total = totalRow?.count ?? 0;

  return {
    items: items.map(serializeStockPurchaseRow),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export function createStockPurchaseSqlite(input: {
  productId: string;
  supplierId: string;
  quantity: number;
  unitPriceCents: number;
  transportCostCents: number;
  purchaseDate?: string;
  paymentStatus: PurchasePaymentStatus;
  notes?: string;
}): StockPurchaseRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const product = tx
      .select()
      .from(products)
      .where(eq(products.id, input.productId))
      .get();
    if (!product) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const supplier = tx
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, input.supplierId))
      .get();
    if (!supplier) {
      throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
    }
    if (!supplier.isActive) {
      throw new AppError(
        'Archived suppliers cannot be selected for new purchases.',
        400,
        'ARCHIVED_SUPPLIER',
      );
    }

    const totalCostCents =
      input.quantity * input.unitPriceCents + input.transportCostCents;
    const newCostPriceCents = Math.round(
      input.unitPriceCents + input.transportCostCents / input.quantity,
    );
    const now = new Date().toISOString();

    const inserted = tx
      .insert(stockPurchases)
      .values({
        id: crypto.randomUUID(),
        productId: product.id,
        productName: product.name,
        supplierId: supplier.id,
        supplierName: supplier.name,
        quantity: input.quantity,
        unitPriceCents: input.unitPriceCents,
        transportCostCents: input.transportCostCents,
        totalCostCents,
        purchaseDate: parsePurchaseDateIso(input.purchaseDate),
        paymentStatus: input.paymentStatus,
        notes: (input.notes ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    tx.update(products)
      .set({
        stockQuantity: sql`${products.stockQuantity} + ${input.quantity}`,
        costPriceCents: newCostPriceCents,
        updatedAt: now,
      })
      .where(eq(products.id, product.id))
      .run();

    return serializeStockPurchaseRow(inserted);
  });
}

export function updateStockPurchaseSqlite(
  id: string,
  fields: {
    paymentStatus?: PurchasePaymentStatus;
    notes?: string;
  },
): StockPurchaseRecord | null {
  const db = getDb();
  const updateData: Partial<typeof stockPurchases.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (fields.paymentStatus !== undefined) updateData.paymentStatus = fields.paymentStatus;
  if (fields.notes !== undefined) updateData.notes = fields.notes.trim();

  const updated = db
    .update(stockPurchases)
    .set(updateData)
    .where(eq(stockPurchases.id, id))
    .returning()
    .get();
  return updated ? serializeStockPurchaseRow(updated) : null;
}
