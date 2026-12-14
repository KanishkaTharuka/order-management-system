import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { PurchasePaymentStatus, StockPurchaseRecord } from '@toms/shared';

export interface StockPurchaseDocument extends Document {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  productName: string;
  supplierId: Types.ObjectId;
  supplierName: string;
  quantity: number;
  unitPriceCents: number;
  transportCostCents: number;
  totalCostCents: number;
  purchaseDate: Date;
  paymentStatus: PurchasePaymentStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const isNonNegativeInteger = {
  validator: (value: number) => Number.isInteger(value) && value >= 0,
  message: 'Value must be a non-negative integer.',
};

const isPositiveInteger = {
  validator: (value: number) => Number.isInteger(value) && value >= 1,
  message: 'Value must be an integer >= 1.',
};

const stockPurchaseSchema = new Schema<StockPurchaseDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
    supplierName: { type: String, required: true, trim: true },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: isPositiveInteger,
    },
    unitPriceCents: {
      type: Number,
      required: true,
      min: 0,
      validate: isNonNegativeInteger,
    },
    transportCostCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
    totalCostCents: {
      type: Number,
      required: true,
      min: 0,
      validate: isNonNegativeInteger,
    },
    purchaseDate: { type: Date, required: true },
    paymentStatus: {
      type: String,
      enum: ['PAID', 'UNPAID'],
      required: true,
      default: 'PAID',
    },
    notes: { type: String, default: '', trim: true },
  },
  {
    timestamps: true,
    collection: 'stock_purchases',
  },
);

stockPurchaseSchema.index({ purchaseDate: -1, createdAt: -1 });
stockPurchaseSchema.index({ productId: 1, purchaseDate: -1 });
stockPurchaseSchema.index({ supplierId: 1, purchaseDate: -1 });

export function serializeStockPurchase(doc: StockPurchaseDocument): StockPurchaseRecord {
  return {
    id: doc._id.toString(),
    productId: doc.productId.toString(),
    productName: doc.productName,
    supplierId: doc.supplierId.toString(),
    supplierName: doc.supplierName,
    quantity: doc.quantity,
    unitPriceCents: doc.unitPriceCents,
    transportCostCents: doc.transportCostCents,
    totalCostCents: doc.totalCostCents,
    purchaseDate: doc.purchaseDate.toISOString(),
    paymentStatus: doc.paymentStatus,
    notes: doc.notes || undefined,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const StockPurchaseModel: Model<StockPurchaseDocument> =
  mongoose.models.StockPurchase ||
  mongoose.model<StockPurchaseDocument>('StockPurchase', stockPurchaseSchema);
