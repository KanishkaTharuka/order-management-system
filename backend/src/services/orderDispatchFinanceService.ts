import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { OrderRecord } from '@privateprofit/shared';
import { getDb } from '../db/client';
import { OrderRow, serializeOrderRow } from '../db/repositories/ordersRepo';
import { financeEntries, financeSettings, orders, products } from '../db/schema';
import { AppError } from '../middleware/errorHandler';
import { getTodayColomboDate } from './adSpendScheduler';

export const LOCKED_DISPATCH_MESSAGE =
  'Dispatched orders are locked. Return handling comes later.';
export const LOCKED_RETURNED_MESSAGE =
  'Returned orders are locked and cannot be edited.';

export function assertOrderUpdateAllowed(
  existing: Pick<OrderRow, 'financeRecorded' | 'status'>,
  fields: {
    status?: string;
    quantity?: number;
    orderAmount?: number;
    product?: string;
  },
): void {
  if (existing.status === 'RETURNED') {
    throw new AppError(LOCKED_RETURNED_MESSAGE, 400, 'ORDER_LOCKED');
  }

  if (!existing.financeRecorded) return;

  if (fields.status !== undefined && fields.status !== 'DISPATCHED') {
    throw new AppError(LOCKED_DISPATCH_MESSAGE, 400, 'ORDER_LOCKED');
  }
  if (
    fields.quantity !== undefined ||
    fields.orderAmount !== undefined ||
    fields.product !== undefined
  ) {
    throw new AppError(LOCKED_DISPATCH_MESSAGE, 400, 'ORDER_LOCKED');
  }
}

export function dispatchOrderWithFinance(
  orderId: string,
  updateFields: Record<string, unknown>,
  expectedVersion?: number,
): OrderRecord {
  const db = getDb();

  return db.transaction((tx) => {
    const existing = tx.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!existing) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new AppError(
        'This order was updated on another device. Refresh and review the latest details before saving.',
        409,
        'VERSION_CONFLICT',
      );
    }

    if (existing.financeRecorded) {
      assertOrderUpdateAllowed(existing, updateFields);
      // Repeat DISPATCHED update with no locked field changes -> idempotent no-op
      return serializeOrderRow(existing);
    }

    const effectiveProductName = (
      typeof updateFields.product === 'string' ? updateFields.product : existing.product
    ).trim();
    const effectiveQty =
      typeof updateFields.quantity === 'number' ? updateFields.quantity : existing.quantity;
    const effectiveOrderAmount =
      typeof updateFields.orderAmount === 'number'
        ? updateFields.orderAmount
        : existing.orderAmountCents / 100;

    const product = tx
      .select()
      .from(products)
      .where(sql`${products.name} = ${effectiveProductName} COLLATE NOCASE`)
      .get();

    if (!product) {
      throw new AppError(
        `Product not found: ${effectiveProductName}. Create it in Products first.`,
        400,
        'PRODUCT_NOT_FOUND',
      );
    }

    if (product.stockQuantity < effectiveQty) {
      throw new AppError(
        `Insufficient stock for "${product.name}": available ${product.stockQuantity}, required ${effectiveQty}.`,
        400,
        'INSUFFICIENT_STOCK',
      );
    }

    const explicitSellingAmountCents = Math.round(effectiveOrderAmount * 100);
    const sellingAmountCents =
      explicitSellingAmountCents > 0
        ? explicitSellingAmountCents
        : (product.sellingPriceCents ?? 0) * effectiveQty;

    if (sellingAmountCents <= 0) {
      throw new AppError(
        "No selling price. Set the product's selling price first.",
        400,
        'NO_SELLING_PRICE',
      );
    }

    const settings = tx
      .select()
      .from(financeSettings)
      .where(eq(financeSettings.key, 'DEFAULT'))
      .get();
    const packagingCostCents = settings?.packagingCostCents ?? 0;
    const shippingFeeCents = settings?.shippingFeeCents ?? 0;

    const now = new Date().toISOString();

    tx.update(products)
      .set({
        stockQuantity: sql`${products.stockQuantity} - ${effectiveQty}`,
        updatedAt: now,
      })
      .where(eq(products.id, product.id))
      .run();

    const incomeAmountCents = sellingAmountCents + shippingFeeCents;
    const productCostCents = product.costPriceCents * effectiveQty;
    const dispatchDate = getTodayColomboDate();
    const note = `Order #${existing.orderId}`;

    const entriesToCreate: Array<typeof financeEntries.$inferInsert> = [];

    if (incomeAmountCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'INCOME',
        date: dispatchDate,
        amountCents: incomeAmountCents,
        category: 'Order Sales',
        note,
        source: 'ORDER_DISPATCH',
        orderId: existing.id,
        campaignId: null,
        campaignName: '',
        isReversal: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (productCostCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'EXPENSE',
        date: dispatchDate,
        amountCents: productCostCents,
        category: 'Product Cost',
        note,
        source: 'ORDER_DISPATCH',
        orderId: existing.id,
        campaignId: null,
        campaignName: '',
        isReversal: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (packagingCostCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'EXPENSE',
        date: dispatchDate,
        amountCents: packagingCostCents,
        category: 'Packaging',
        note,
        source: 'ORDER_DISPATCH',
        orderId: existing.id,
        campaignId: null,
        campaignName: '',
        isReversal: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (shippingFeeCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'EXPENSE',
        date: dispatchDate,
        amountCents: shippingFeeCents,
        category: 'Courier',
        note,
        source: 'ORDER_DISPATCH',
        orderId: existing.id,
        campaignId: null,
        campaignName: '',
        isReversal: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (entriesToCreate.length > 0) {
      tx.insert(financeEntries).values(entriesToCreate).run();
    }

    const orderUpdate: Partial<typeof orders.$inferInsert> = {
      orderAmountCents: sellingAmountCents,
      status: 'DISPATCHED',
      cancelledAt: null,
      financeRecorded: true,
      dispatchedAt: now,
      updatedDate: now,
      version: existing.version + 1,
    };

    if (typeof updateFields.customerName === 'string') {
      orderUpdate.customerName = updateFields.customerName.trim();
    }
    if (typeof updateFields.phoneNumber === 'string') {
      orderUpdate.phoneNumber = updateFields.phoneNumber.trim();
    }
    if (typeof updateFields.secondaryPhoneNumber === 'string') {
      orderUpdate.secondaryPhoneNumber = updateFields.secondaryPhoneNumber.trim();
    }
    if (typeof updateFields.address === 'string') {
      orderUpdate.address = updateFields.address.trim();
    }
    if (typeof updateFields.province === 'string') {
      orderUpdate.province = updateFields.province.trim();
    }
    if (typeof updateFields.district === 'string') {
      orderUpdate.district = updateFields.district.trim();
    }
    if (typeof updateFields.city === 'string') {
      orderUpdate.city = updateFields.city.trim();
    }
    if (typeof updateFields.product === 'string') {
      orderUpdate.product = updateFields.product.trim();
    }
    if (typeof updateFields.quantity === 'number') {
      orderUpdate.quantity = updateFields.quantity;
    }
    if (typeof updateFields.priority === 'string') {
      orderUpdate.priority = updateFields.priority;
    }
    if (typeof updateFields.callOutcome === 'string') {
      orderUpdate.callOutcome = updateFields.callOutcome;
    }
    if (typeof updateFields.notes === 'string') {
      orderUpdate.notes = updateFields.notes.trim();
    }
    if (typeof updateFields.cancellationReason === 'string') {
      orderUpdate.cancellationReason = updateFields.cancellationReason.trim();
    }

    const whereCond =
      expectedVersion !== undefined
        ? and(eq(orders.id, existing.id), eq(orders.version, expectedVersion))
        : eq(orders.id, existing.id);

    const updated = tx
      .update(orders)
      .set(orderUpdate)
      .where(whereCond)
      .returning()
      .get();

    if (!updated) {
      throw new AppError(
        'This order was updated on another device. Refresh and review the latest details before saving.',
        409,
        'VERSION_CONFLICT',
      );
    }

    return serializeOrderRow(updated);
  });
}
