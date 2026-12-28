import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { OrderRecord, ReturnCondition } from '@privateprofit/shared';
import { getDb } from '../db/client';
import { serializeOrderRow } from '../db/repositories/ordersRepo';
import { financeEntries, orders, products } from '../db/schema';
import { AppError } from '../middleware/errorHandler';
import { getTodayColomboDate } from './adSpendScheduler';
import { seedDefaultFinanceCategoriesSqlite } from './categorySeeder';

export interface ReturnOrderInput {
  condition: ReturnCondition;
  returnCourierFeeCents: number;
  note?: string;
  expectedVersion?: number;
}

export function returnOrderWithFinance(
  orderId: string,
  input: ReturnOrderInput,
): OrderRecord {
  const db = getDb();
  seedDefaultFinanceCategoriesSqlite(db);

  return db.transaction((tx) => {
    const existing = tx.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!existing) {
      throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
    }

    if (
      input.expectedVersion !== undefined &&
      existing.version !== input.expectedVersion
    ) {
      throw new AppError(
        'This order was updated on another device. Refresh and review the latest details before saving.',
        409,
        'VERSION_CONFLICT',
      );
    }

    if (existing.status === 'RETURNED') {
      throw new AppError(
        'Order is already marked as returned.',
        400,
        'ALREADY_RETURNED',
      );
    }

    if (existing.status !== 'DISPATCHED' || !existing.financeRecorded) {
      throw new AppError(
        'Only dispatched orders with recorded finance entries can be marked as returned.',
        400,
        'RETURN_NOT_ALLOWED',
      );
    }

    const dispatchEntries = tx
      .select()
      .from(financeEntries)
      .where(
        and(
          eq(financeEntries.orderId, existing.id),
          eq(financeEntries.source, 'ORDER_DISPATCH'),
        ),
      )
      .all();

    const originalIncome = dispatchEntries.find(
      (e) => e.type === 'INCOME' && e.category === 'Order Sales',
    );
    const originalProductCost = dispatchEntries.find(
      (e) => e.type === 'EXPENSE' && e.category === 'Product Cost',
    );

    const returnDate = getTodayColomboDate();
    const now = new Date().toISOString();
    const baseNote = input.note?.trim()
      ? `Order #${existing.orderId} (${input.condition}) - ${input.note.trim()}`
      : `Order #${existing.orderId} (${input.condition})`;

    const entriesToCreate: Array<typeof financeEntries.$inferInsert> = [];

    if (originalIncome && originalIncome.amountCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'INCOME',
        date: returnDate,
        amountCents: originalIncome.amountCents,
        category: originalIncome.category,
        note: `Return reversal: ${baseNote}`,
        source: 'ORDER_RETURN',
        orderId: existing.id,
        campaignId: null,
        campaignName: '',
        isReversal: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (input.condition === 'RESELLABLE') {
      const trimmedProduct = existing.product.trim();
      const product = tx
        .select()
        .from(products)
        .where(sql`${products.name} = ${trimmedProduct} COLLATE NOCASE`)
        .get();

      if (!product) {
        throw new AppError(
          `Product not found: ${existing.product}. Cannot restore stock.`,
          400,
          'PRODUCT_NOT_FOUND',
        );
      }

      tx.update(products)
        .set({
          stockQuantity: sql`${products.stockQuantity} + ${existing.quantity}`,
          updatedAt: now,
        })
        .where(eq(products.id, product.id))
        .run();

      if (originalProductCost && originalProductCost.amountCents > 0) {
        entriesToCreate.push({
          id: crypto.randomUUID(),
          type: 'EXPENSE',
          date: returnDate,
          amountCents: originalProductCost.amountCents,
          category: originalProductCost.category,
          note: `Return reversal (resellable): ${baseNote}`,
          source: 'ORDER_RETURN',
          orderId: existing.id,
          campaignId: null,
          campaignName: '',
          isReversal: true,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if (input.returnCourierFeeCents > 0) {
      entriesToCreate.push({
        id: crypto.randomUUID(),
        type: 'EXPENSE',
        date: returnDate,
        amountCents: input.returnCourierFeeCents,
        category: 'Return Courier',
        note: baseNote,
        source: 'ORDER_RETURN',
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

    const whereCond =
      input.expectedVersion !== undefined
        ? and(
            eq(orders.id, existing.id),
            eq(orders.status, 'DISPATCHED'),
            eq(orders.financeRecorded, true),
            eq(orders.version, input.expectedVersion),
          )
        : and(
            eq(orders.id, existing.id),
            eq(orders.status, 'DISPATCHED'),
            eq(orders.financeRecorded, true),
          );

    const updated = tx
      .update(orders)
      .set({
        status: 'RETURNED',
        returnedAt: now,
        returnCondition: input.condition,
        returnCourierFeeCents: input.returnCourierFeeCents,
        returnNote: input.note?.trim() ?? '',
        updatedDate: now,
        version: existing.version + 1,
      })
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
