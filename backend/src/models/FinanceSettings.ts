import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { FinanceSettingsRecord } from '@toms/shared';

export interface FinanceSettingsDocument extends Document {
  _id: Types.ObjectId;
  key: string;
  packagingCostCents: number;
  shippingFeeCents: number;
  createdAt: Date;
  updatedAt: Date;
}

const isNonNegativeInteger = {
  validator: (value: number) => Number.isInteger(value) && value >= 0,
  message: 'Value must be a non-negative integer in cents.',
};

const financeSettingsSchema = new Schema<FinanceSettingsDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'DEFAULT' },
    packagingCostCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
    shippingFeeCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
  },
  {
    timestamps: true,
    collection: 'finance_settings',
  },
);

export function serializeFinanceSettings(doc: FinanceSettingsDocument): FinanceSettingsRecord {
  return {
    id: doc._id.toString(),
    packagingCostCents: doc.packagingCostCents,
    shippingFeeCents: doc.shippingFeeCents,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const FinanceSettingsModel: Model<FinanceSettingsDocument> =
  mongoose.models.FinanceSettings ||
  mongoose.model<FinanceSettingsDocument>('FinanceSettings', financeSettingsSchema);
