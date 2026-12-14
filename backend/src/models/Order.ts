import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import {
  CALL_OUTCOMES,
  CallOutcome,
  ORDER_PRIORITIES,
  ORDER_STATUSES,
  OrderPriority,
  OrderRecord,
  OrderStatus,
  RETURN_CONDITIONS,
  ReturnCondition,
} from '@toms/shared';

export interface OrderDocument extends Document {
  _id: Types.ObjectId;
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
  status: OrderStatus;
  priority: OrderPriority;
  callOutcome: CallOutcome;
  notes: string;
  cancellationReason?: string;
  cancelledAt?: Date | null;
  importBatchId?: Types.ObjectId | null;
  importedDate: Date;
  lastExportBatchId?: Types.ObjectId | null;
  exportedAt?: Date | null;
  financeRecorded: boolean;
  dispatchedAt?: Date | null;
  returnedAt?: Date | null;
  returnCondition?: ReturnCondition | null;
  returnCourierFeeCents?: number | null;
  returnNote?: string;
  version: number;
  createdAt: Date;
  updatedDate: Date;
}

const orderSchema = new Schema<OrderDocument>(
  {
    orderId: { type: String, required: true, trim: true },
    dedupeKey: { type: String, required: true, trim: true },
    customerName: { type: String, required: true, trim: true },
    // Stored strictly as string to preserve leading zeros and country codes
    phoneNumber: { type: String, required: true, trim: true },
    secondaryPhoneNumber: { type: String, default: '', trim: true },
    address: { type: String, required: true, trim: true },
    province: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    product: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1 },
    orderAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
      default: 'PENDING',
    },
    priority: {
      type: String,
      enum: ORDER_PRIORITIES,
      required: true,
      default: 'MEDIUM',
    },
    callOutcome: {
      type: String,
      enum: CALL_OUTCOMES,
      required: true,
      default: 'NONE',
    },
    notes: { type: String, default: '', trim: true },
    cancellationReason: { type: String, trim: true },
    cancelledAt: { type: Date, default: null },
    importBatchId: { type: Schema.Types.ObjectId, ref: 'ImportBatch', default: null },
    importedDate: { type: Date, required: true, default: Date.now },
    lastExportBatchId: { type: Schema.Types.ObjectId, ref: 'ExportBatch', default: null },
    exportedAt: { type: Date, default: null },
    financeRecorded: { type: Boolean, required: true, default: false },
    dispatchedAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    returnCondition: {
      type: String,
      enum: [...RETURN_CONDITIONS, null],
      default: null,
    },
    returnCourierFeeCents: { type: Number, default: null, min: 0 },
    returnNote: { type: String, default: '', trim: true },
    version: { type: Number, required: true, default: 1, min: 1 },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedDate' },
    collection: 'orders',
  },
);

orderSchema.index({ status: 1, priority: 1, district: 1, city: 1, importedDate: -1 });
orderSchema.index({ updatedDate: -1 });
orderSchema.index({ phoneNumber: 1 });
orderSchema.index({ orderId: 1 });
orderSchema.index({ dedupeKey: 1 });

export function serializeOrder(doc: OrderDocument): OrderRecord {
  return {
    id: doc._id.toString(),
    orderId: doc.orderId,
    customerName: doc.customerName,
    phoneNumber: doc.phoneNumber,
    secondaryPhoneNumber: doc.secondaryPhoneNumber || undefined,
    address: doc.address,
    province: doc.province,
    district: doc.district,
    city: doc.city,
    product: doc.product,
    quantity: doc.quantity,
    orderAmount: doc.orderAmount,
    status: doc.status,
    priority: doc.priority,
    callOutcome: doc.callOutcome,
    notes: doc.notes ?? '',
    cancellationReason: doc.cancellationReason,
    cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
    importedDate: doc.importedDate.toISOString(),
    updatedDate: doc.updatedDate.toISOString(),
    exportedAt: doc.exportedAt ? doc.exportedAt.toISOString() : null,
    lastExportBatchId: doc.lastExportBatchId ? doc.lastExportBatchId.toString() : null,
    financeRecorded: Boolean(doc.financeRecorded),
    dispatchedAt: doc.dispatchedAt ? doc.dispatchedAt.toISOString() : null,
    returnedAt: doc.returnedAt ? doc.returnedAt.toISOString() : null,
    returnCondition: doc.returnCondition ?? null,
    returnCourierFeeCents:
      typeof doc.returnCourierFeeCents === 'number' ? doc.returnCourierFeeCents : null,
    returnNote: doc.returnNote || undefined,
    version: doc.version,
  };
}

export const OrderModel: Model<OrderDocument> =
  mongoose.models.Order || mongoose.model<OrderDocument>('Order', orderSchema);
