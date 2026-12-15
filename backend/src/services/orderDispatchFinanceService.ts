import mongoose from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { FinanceSettingsModel } from '../models/FinanceSettings';
import { OrderDocument, OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';
import { getTodayColomboDate } from './adSpendScheduler';

export const LOCKED_DISPATCH_MESSAGE =
  'Dispatched orders are locked. Return handling comes later.';
export const LOCKED_RETURNED_MESSAGE =
  'Returned orders are locked and cannot be edited.';

export function assertOrderUpdateAllowed(
  existing: Pick<OrderDocument, 'financeRecorded' | 'status'>,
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

export async function dispatchOrderWithFinance(
  orderId: string,
  updateFields: Record<string, unknown>,
  expectedVersion?: number,
): Promise<OrderDocument> {
  const session = await mongoose.startSession();
  try {
    let resultOrder!: OrderDocument;

    await session.withTransaction(async () => {
      const existing = await OrderModel.findById(orderId).session(session);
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
        resultOrder = existing;
        return;
      }

      const effectiveProductName = (
        typeof updateFields.product === 'string' ? updateFields.product : existing.product
      ).trim();
      const effectiveQty =
        typeof updateFields.quantity === 'number' ? updateFields.quantity : existing.quantity;
      const effectiveOrderAmount =
        typeof updateFields.orderAmount === 'number'
          ? updateFields.orderAmount
          : existing.orderAmount;

      const product = await ProductModel.findOne({ name: effectiveProductName })
        .collation({ locale: 'en', strength: 2 })
        .session(session);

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

      const finalOrderAmountLkr = Number((sellingAmountCents / 100).toFixed(2));

      const settings = await FinanceSettingsModel.findOne({ key: 'DEFAULT' }).session(session);
      const packagingCostCents = settings?.packagingCostCents ?? 0;
      const shippingFeeCents = settings?.shippingFeeCents ?? 0;

      await ProductModel.updateOne(
        { _id: product._id },
        { $inc: { stockQuantity: -effectiveQty } },
        { session },
      );

      const incomeAmountCents = sellingAmountCents + shippingFeeCents;
      const productCostCents = product.costPriceCents * effectiveQty;
      const dispatchDate = getTodayColomboDate();
      const note = `Order #${existing.orderId}`;

      const entriesToCreate: Array<{
        type: 'INCOME' | 'EXPENSE';
        date: string;
        amountCents: number;
        category: string;
        note: string;
        source: 'ORDER_DISPATCH';
        orderId: typeof existing._id;
      }> = [];

      if (incomeAmountCents > 0) {
        entriesToCreate.push({
          type: 'INCOME',
          date: dispatchDate,
          amountCents: incomeAmountCents,
          category: 'Order Sales',
          note,
          source: 'ORDER_DISPATCH',
          orderId: existing._id,
        });
      }
      if (productCostCents > 0) {
        entriesToCreate.push({
          type: 'EXPENSE',
          date: dispatchDate,
          amountCents: productCostCents,
          category: 'Product Cost',
          note,
          source: 'ORDER_DISPATCH',
          orderId: existing._id,
        });
      }
      if (packagingCostCents > 0) {
        entriesToCreate.push({
          type: 'EXPENSE',
          date: dispatchDate,
          amountCents: packagingCostCents,
          category: 'Packaging',
          note,
          source: 'ORDER_DISPATCH',
          orderId: existing._id,
        });
      }
      if (shippingFeeCents > 0) {
        entriesToCreate.push({
          type: 'EXPENSE',
          date: dispatchDate,
          amountCents: shippingFeeCents,
          category: 'Courier',
          note,
          source: 'ORDER_DISPATCH',
          orderId: existing._id,
        });
      }

      if (entriesToCreate.length > 0) {
        await FinanceEntryModel.insertMany(entriesToCreate, { session });
      }

      const updated = await OrderModel.findOneAndUpdate(
        {
          _id: existing._id,
          ...(expectedVersion !== undefined ? { version: expectedVersion } : {}),
        },
        {
          $set: {
            ...updateFields,
            orderAmount: finalOrderAmountLkr,
            status: 'DISPATCHED',
            cancelledAt: null,
            financeRecorded: true,
            dispatchedAt: new Date(),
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
