import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { FinanceCategoryRecord, FinanceEntryType } from '@toms/shared';

export interface FinanceCategoryDocument extends Document {
  _id: Types.ObjectId;
  type: FinanceEntryType;
  name: string;
  isSystem: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const financeCategorySchema = new Schema<FinanceCategoryDocument>(
  {
    type: {
      type: String,
      enum: ['INCOME', 'EXPENSE'],
      required: true,
    },
    name: { type: String, required: true, trim: true },
    isSystem: { type: Boolean, required: true, default: false },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: 'finance_categories',
  },
);

financeCategorySchema.index(
  { type: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);

export function serializeFinanceCategory(doc: FinanceCategoryDocument): FinanceCategoryRecord {
  return {
    id: doc._id.toString(),
    type: doc.type,
    name: doc.name,
    isSystem: doc.isSystem,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const FinanceCategoryModel: Model<FinanceCategoryDocument> =
  mongoose.models.FinanceCategory ||
  mongoose.model<FinanceCategoryDocument>('FinanceCategory', financeCategorySchema);
