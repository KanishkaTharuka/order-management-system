import mongoose from 'mongoose';
import { ReturnCondition } from '@toms/shared';
import { AppError } from '../middleware/errorHandler';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { OrderDocument, OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';
import { getTodayColomboDate } from './adSpendScheduler';
import { ensureDefaultFinanceCategories } from './categorySeeder';

export interface ReturnOrderInput {
  condition: ReturnCondition;
  returnCourierFeeCents: number;
  note?: string;
  expectedVersion?: number;
}

export async function returnOrderWithFinance(
  orderId: string,
  input: ReturnOrderInput,
): Promise<OrderDocument> {
  await ensureDefaultFinanceCategories();

  const session = await mongoose.startSession();
  try {
    let resultOrder!: OrderDocument;

    await session.withTransaction(async () => {
      const existing = await OrderModel.findById(orderId).session(session);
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

      const dispatchEntries = await FinanceEntryModel.find({
        orderId: existing._id,
        source: 'ORDER_DISPATCH',
      }).session(session);

      const originalIncome = dispatchEntries.find(
        (e) => e.type === 'INCOME' && e.category === 'Order Sales',
      );
      const originalProductCost = dispatchEntries.find(
        (e) => e.type === 'EXPENSE' && e.category === 'Product Cost',
      );

      const returnDate = getTodayColomboDate();
      const baseNote = input.note?.trim()
        ? `Order #${existing.orderId} (${input.condition}) - ${input.note.trim()}`
        : `Order #${existing.orderId} (${input.condition})`;

      const entriesToCreate: Array<{
        type: 'INCOME' | 'EXPENSE';
        date: string;
        amountCents: number;
        category: string;
        note: string;
        source: 'ORDER_RETURN';
        orderId: typeof existing._id;
        isReversal: boolean;
      }> = [];

      if (originalIncome && originalIncome.amountCents > 0) {
        entriesToCreate.push({
          type: 'INCOME',
          date: returnDate,
          amountCents: originalIncome.amountCents,
          category: originalIncome.category,
          note: `Return reversal: ${baseNote}`,
          source: 'ORDER_RETURN',
          orderId: existing._id,
          isReversal: true,
        });
      }

      if (input.condition === 'RESELLABLE') {
        const product = await ProductModel.findOne({
          name: existing.product.trim(),
        })
          .collation({ locale: 'en', strength: 2 })
          .session(session);

        if (!product) {
          throw new AppError(
            `Product not found: ${existing.product}. Cannot restore stock.`,
            400,
            'PRODUCT_NOT_FOUND',
          );
        }

        await ProductModel.updateOne(
          { _id: product._id },
          { $inc: { stockQuantity: existing.quantity } },
          { session },
        );

        if (originalProductCost && originalProductCost.amountCents > 0) {
          entriesToCreate.push({
            type: 'EXPENSE',
            date: returnDate,
            amountCents: originalProductCost.amountCents,
            category: originalProductCost.category,
            note: `Return reversal (resellable): ${baseNote}`,
            source: 'ORDER_RETURN',
            orderId: existing._id,
            isReversal: true,
          });
        }
      }

      if (input.returnCourierFeeCents > 0) {
        entriesToCreate.push({
          type: 'EXPENSE',
          date: returnDate,
          amountCents: input.returnCourierFeeCents,
          category: 'Return Courier',
          note: baseNote,
          source: 'ORDER_RETURN',
          orderId: existing._id,
          isReversal: false,
        });
      }

      if (entriesToCreate.length > 0) {
        await FinanceEntryModel.insertMany(entriesToCreate, { session });
      }

      const updated = await OrderModel.findOneAndUpdate(
        {
          _id: existing._id,
          status: 'DISPATCHED',
          financeRecorded: true,
          ...(input.expectedVersion !== undefined
            ? { version: input.expectedVersion }
            : {}),
        },
        {
          $set: {
            status: 'RETURNED',
            returnedAt: new Date(),
            returnCondition: input.condition,
            returnCourierFeeCents: input.returnCourierFeeCents,
            returnNote: input.note?.trim() ?? '',
          },
          $inc: { version: 1 },
        },
        { new: true, runValidators: true, session },
      );

      if (!updated) {
        throw new AppError(
          'This order was updated on another device. Refresh and review the latest details before saving.',
          409,
          'VERSION_CONFLICT',
        );
      }

      resultOrder = updated;
    });

    return resultOrder;
  } finally {
    await session.endSession();
  }
}
