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
  CallOutcome,
  DashboardStats,
  OrderListResponse,
  OrderPriority,
  OrderRecord,
  OrderSortOption,
  OrderStatus,
  ReturnCondition,
} from '@privateprofit/shared';
import { AppError } from '../../middleware/errorHandler';
import { getDb } from '../client';
import { orders } from '../schema';

export type OrderRow = typeof orders.$inferSelect;

export const LOCKED_RETURNED_MESSAGE_SQLITE =
  'Returned orders are permanently locked and cannot be edited.';
const LOCKED_DISPATCHED_MESSAGE =
  'This order is already dispatched. Status, quantity, order amount, and product cannot be edited.';

export function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function serializeOrderRow(row: OrderRow): OrderRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    customerName: row.customerName,
    phoneNumber: row.phoneNumber,
    secondaryPhoneNumber: row.secondaryPhoneNumber || undefined,
    address: row.address,
    province: row.province,
    district: row.district,
    city: row.city,
    product: row.product,
    quantity: row.quantity,
    orderAmount: row.orderAmountCents / 100,
    status: row.status as OrderStatus,
    priority: row.priority as OrderPriority,
    callOutcome: row.callOutcome as CallOutcome,
    notes: row.notes ?? '',
    cancellationReason: row.cancellationReason ?? undefined,
    cancelledAt: row.cancelledAt ?? null,
    importedDate: row.importedDate,
    updatedDate: row.updatedDate,
    exportedAt: row.exportedAt ?? null,
    lastExportBatchId: row.lastExportBatchId ?? null,
    financeRecorded: Boolean(row.financeRecorded),
    dispatchedAt: row.dispatchedAt ?? null,
    returnedAt: row.returnedAt ?? null,
    returnCondition: (row.returnCondition as ReturnCondition | null) ?? null,
    returnCourierFeeCents:
      typeof row.returnCourierFeeCents === 'number' ? row.returnCourierFeeCents : null,
    returnNote: row.returnNote || undefined,
    version: row.version,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export interface ListOrdersQuery {
  search?: string;
  status: string;
  returnCondition?: string;
  priority: string;
  province?: string;
  district?: string;
  city?: string;
  product?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy: OrderSortOption;
  page: number;
  limit: number;
}

export function listOrdersSqlite(query: ListOrdersQuery): OrderListResponse {
  const db = getDb();
  const conditions: SQL[] = [];

  if (query.search) {
    const pattern = `%${escapeLike(query.search)}%`;
    const searchCond = or(
      like(orders.orderId, pattern),
      like(orders.customerName, pattern),
      like(orders.phoneNumber, pattern),
      like(orders.product, pattern),
      like(orders.address, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  if (query.status !== 'ALL') conditions.push(eq(orders.status, query.status));
  if (query.returnCondition && query.returnCondition !== 'ALL') {
    conditions.push(eq(orders.returnCondition, query.returnCondition));
  }
  if (query.priority !== 'ALL') conditions.push(eq(orders.priority, query.priority));
  if (query.province) conditions.push(eq(orders.province, query.province));
  if (query.district) conditions.push(eq(orders.district, query.district));
  if (query.city) conditions.push(eq(orders.city, query.city));
  if (query.product) conditions.push(eq(orders.product, query.product));

  if (query.dateFrom) {
    const from = new Date(query.dateFrom);
    if (!Number.isNaN(from.getTime())) {
      conditions.push(gte(orders.importedDate, from.toISOString()));
    }
  }
  if (query.dateTo) {
    const to = new Date(query.dateTo);
    if (!Number.isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(orders.importedDate, to.toISOString()));
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const priorityWeightExpr = sql<number>`CASE ${orders.priority} WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END`;

  const orderByClauses = (() => {
    switch (query.sortBy) {
      case 'OLDEST':
        return [asc(orders.importedDate), asc(orders.id)];
      case 'RECENTLY_UPDATED':
        return [desc(orders.updatedDate), desc(orders.id)];
      case 'HIGH_PRIORITY_FIRST':
        return [desc(priorityWeightExpr), desc(orders.importedDate), desc(orders.id)];
      case 'LOW_PRIORITY_FIRST':
        return [asc(priorityWeightExpr), desc(orders.importedDate), desc(orders.id)];
      case 'NEWEST':
      default:
        return [desc(orders.importedDate), desc(orders.id)];
    }
  })();

  const itemRows = db
    .select()
    .from(orders)
    .where(whereClause)
    .orderBy(...orderByClauses)
    .limit(query.limit)
    .offset(offset)
    .all();

  const totalRow = db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(whereClause)
    .get();
  const total = totalRow?.count ?? 0;

  const statusCountsRows = db
    .select({
      status: orders.status,
      count: sql<number>`count(*)`,
    })
    .from(orders)
    .groupBy(orders.status)
    .all();

  const statusMap = new Map<string, number>();
  let allCount = 0;
  for (const r of statusCountsRows) {
    statusMap.set(r.status, r.count);
    allCount += r.count;
  }

  const productRows = db
    .selectDistinct({ product: orders.product })
    .from(orders)
    .all();

  return {
    items: itemRows.map(serializeOrderRow),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
    counts: {
      all: allCount,
      pending: statusMap.get('PENDING') ?? 0,
      contacting: statusMap.get('CONTACTING_CUSTOMER') ?? 0,
      confirmed: statusMap.get('CONFIRMED') ?? 0,
      dispatched: statusMap.get('DISPATCHED') ?? 0,
      returned: statusMap.get('RETURNED') ?? 0,
      cancelled: statusMap.get('CANCELLED') ?? 0,
    },
    products: productRows
      .map((r) => r.product)
      .filter(Boolean)
      .sort(),
  };
}

export function createOrderSqlite(input: {
  orderId: string;
  dedupeKey: string;
  customerName: string;
  phoneNumber: string;
  secondaryPhoneNumber?: string;
  address: string;
  province: string;
  district: string;
  city: string;
  product: string;
  quantity: number;
  orderAmount: number;
  priority?: OrderPriority;
  notes?: string;
}): OrderRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const row: typeof orders.$inferInsert = {
    id: crypto.randomUUID(),
    orderId: input.orderId.trim(),
    dedupeKey: input.dedupeKey,
    customerName: input.customerName.trim(),
    phoneNumber: input.phoneNumber.trim(),
    secondaryPhoneNumber: (input.secondaryPhoneNumber ?? '').trim(),
    address: input.address.trim(),
    province: input.province.trim(),
    district: input.district.trim(),
    city: input.city.trim(),
    product: input.product.trim(),
    quantity: input.quantity,
    orderAmountCents: Math.round(input.orderAmount * 100),
    status: 'PENDING',
    priority: input.priority ?? 'MEDIUM',
    callOutcome: 'NONE',
    notes: (input.notes ?? '').trim(),
    cancellationReason: null,
    cancelledAt: null,
    importBatchId: null,
    importedDate: now,
    lastExportBatchId: null,
    exportedAt: null,
    financeRecorded: false,
    dispatchedAt: null,
    returnedAt: null,
    returnCondition: null,
    returnCourierFeeCents: null,
    returnNote: '',
    version: 1,
    createdAt: now,
    updatedDate: now,
  };

  const inserted = db.insert(orders).values(row).returning().get();
  return serializeOrderRow(inserted);
}

export function getOrderByIdSqlite(id: string): OrderRow | undefined {
  const db = getDb();
  return db.select().from(orders).where(eq(orders.id, id)).get();
}

export function assertOrderUpdateAllowedSqlite(
  existing: OrderRow,
  fields: {
    status?: OrderStatus;
    quantity?: number;
    orderAmount?: number;
    product?: string;
  },
): void {
  if (existing.status === 'RETURNED') {
    throw new AppError(LOCKED_RETURNED_MESSAGE_SQLITE, 400, 'ORDER_LOCKED');
  }

  if (!existing.financeRecorded) return;

  const touchesLocked =
    (fields.status !== undefined && fields.status !== 'DISPATCHED') ||
    fields.quantity !== undefined ||
    fields.orderAmount !== undefined ||
    fields.product !== undefined;

  if (touchesLocked) {
    throw new AppError(LOCKED_DISPATCHED_MESSAGE, 400, 'ORDER_LOCKED');
  }
}

export function updateOrderSqlite(
  id: string,
  fields: {
    customerName?: string;
    phoneNumber?: string;
    secondaryPhoneNumber?: string;
    address?: string;
    province?: string;
    district?: string;
    city?: string;
    product?: string;
    quantity?: number;
    orderAmount?: number;
    status?: OrderStatus;
    priority?: OrderPriority;
    callOutcome?: CallOutcome;
    notes?: string;
    cancellationReason?: string;
  },
  expectedVersion?: number,
): OrderRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const existing = tx.select().from(orders).where(eq(orders.id, id)).get();
    if (!existing) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    const touchesLockedField =
      fields.status !== undefined ||
      fields.quantity !== undefined ||
      fields.orderAmount !== undefined ||
      fields.product !== undefined;

    if (touchesLockedField) {
      assertOrderUpdateAllowedSqlite(existing, fields);
    }

    const now = new Date().toISOString();
    const updateData: Partial<typeof orders.$inferInsert> = {
      updatedDate: now,
      version: existing.version + 1,
    };

    if (fields.customerName !== undefined) updateData.customerName = fields.customerName.trim();
    if (fields.phoneNumber !== undefined) updateData.phoneNumber = fields.phoneNumber.trim();
    if (fields.secondaryPhoneNumber !== undefined) {
      updateData.secondaryPhoneNumber = fields.secondaryPhoneNumber.trim();
    }
    if (fields.address !== undefined) updateData.address = fields.address.trim();
    if (fields.province !== undefined) updateData.province = fields.province.trim();
    if (fields.district !== undefined) updateData.district = fields.district.trim();
    if (fields.city !== undefined) updateData.city = fields.city.trim();
    if (fields.product !== undefined) updateData.product = fields.product.trim();
    if (fields.quantity !== undefined) updateData.quantity = fields.quantity;
    if (fields.orderAmount !== undefined) {
      updateData.orderAmountCents = Math.round(fields.orderAmount * 100);
    }
    if (fields.priority !== undefined) updateData.priority = fields.priority;
    if (fields.callOutcome !== undefined) updateData.callOutcome = fields.callOutcome;
    if (fields.notes !== undefined) updateData.notes = fields.notes.trim();
    if (fields.cancellationReason !== undefined) {
      updateData.cancellationReason = fields.cancellationReason.trim();
    }
    if (fields.status !== undefined) {
      updateData.status = fields.status;
      updateData.cancelledAt = fields.status === 'CANCELLED' ? now : null;
    }

    const whereCond =
      expectedVersion !== undefined
        ? and(
            eq(orders.id, id),
            ne(orders.status, 'RETURNED'),
            eq(orders.version, expectedVersion),
          )
        : and(eq(orders.id, id), ne(orders.status, 'RETURNED'));

    const updated = tx
      .update(orders)
      .set(updateData)
      .where(whereCond)
      .returning()
      .get();

    if (!updated) {
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new AppError(
          'This order was updated on another device. Refresh and review the latest details before saving.',
          409,
          'VERSION_CONFLICT',
        );
      }
      if (existing.status === 'RETURNED') {
        throw new AppError(LOCKED_RETURNED_MESSAGE_SQLITE, 400, 'ORDER_LOCKED');
      }
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    return serializeOrderRow(updated);
  });
}

export function getDashboardOrderStatsSqlite(): DashboardStats {
  const db = getDb();
  const since48h = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

  const statusRows = db
    .select({
      status: orders.status,
      count: sql<number>`count(*)`,
    })
    .from(orders)
    .groupBy(orders.status)
    .all();

  const statusMap = new Map<string, number>();
  let totalOrders = 0;
  for (const r of statusRows) {
    statusMap.set(r.status, r.count);
    totalOrders += r.count;
  }

  const highPriorityRow = db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(eq(orders.priority, 'HIGH'))
    .get();

  const recentImportsRow = db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(gte(orders.importedDate, since48h))
    .get();

  const recentUpdatesRow = db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(gte(orders.updatedDate, since48h))
    .get();

  return {
    totalOrders,
    pendingOrders: statusMap.get('PENDING') ?? 0,
    contactingOrders: statusMap.get('CONTACTING_CUSTOMER') ?? 0,
    confirmedOrders: statusMap.get('CONFIRMED') ?? 0,
    dispatchedOrders: statusMap.get('DISPATCHED') ?? 0,
    returnedOrders: statusMap.get('RETURNED') ?? 0,
    cancelledOrders: statusMap.get('CANCELLED') ?? 0,
    highPriorityOrders: highPriorityRow?.count ?? 0,
    recentImportsCount: recentImportsRow?.count ?? 0,
    recentUpdatesCount: recentUpdatesRow?.count ?? 0,
  };
}

export function listAllOrdersForBackupSqlite(): OrderRecord[] {
  const db = getDb();
  const rows = db.select().from(orders).orderBy(desc(orders.importedDate)).all();
  return rows.map(serializeOrderRow);
}
