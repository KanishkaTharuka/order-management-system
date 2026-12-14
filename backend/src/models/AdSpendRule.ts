import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { AdSpendRuleRecord } from '@toms/shared';

export interface AdSpendRuleDocument extends Document {
  _id: Types.ObjectId;
  key: string;
  dailyAmountCents: number;
  startDate: string;
  isActive: boolean;
  lastGeneratedDate: string | null;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const adSpendRuleSchema = new Schema<AdSpendRuleDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'DEFAULT' },
    dailyAmountCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 0,
        message: 'Daily amount must be a non-negative integer in cents.',
      },
    },
    startDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Start date must be in YYYY-MM-DD format'],
    },
    isActive: { type: Boolean, required: true, default: false },
    lastGeneratedDate: {
      type: String,
      default: null,
      validate: {
        validator: (value: string | null) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value),
        message: 'lastGeneratedDate must be null or YYYY-MM-DD',
      },
    },
    note: { type: String, default: '', trim: true },
  },
  {
    timestamps: true,
    collection: 'ad_spend_rules',
  },
);

export function serializeAdSpendRule(doc: AdSpendRuleDocument): AdSpendRuleRecord {
  return {
    id: doc._id.toString(),
    dailyAmountCents: doc.dailyAmountCents,
    startDate: doc.startDate,
    isActive: doc.isActive,
    lastGeneratedDate: doc.lastGeneratedDate ?? null,
    note: doc.note || undefined,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const AdSpendRuleModel: Model<AdSpendRuleDocument> =
  mongoose.models.AdSpendRule ||
  mongoose.model<AdSpendRuleDocument>('AdSpendRule', adSpendRuleSchema);
