import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { FinanceEntryRecord, FinanceEntrySource, FinanceEntryType } from '@toms/shared';

export interface FinanceEntryDocument extends Document {
  _id: Types.ObjectId;
  type: FinanceEntryType;
  date: string;
  amountCents: number;
  category: string;
  note?: string;
  source: FinanceEntrySource;
  orderId?: Types.ObjectId | null;
  campaignId?: Types.ObjectId | null;
  campaignName?: string;
  isReversal: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const financeEntrySchema = new Schema<FinanceEntryDocument>(
  {
    type: {
      type: String,
      enum: ['INCOME', 'EXPENSE'],
      required: true,
    },
    // Stored as "YYYY-MM-DD" in Asia/Colombo to avoid timezone shift bugs
    date: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'],
    },
    amountCents: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value > 0,
        message: 'Amount must be a positive integer in cents.',
      },
    },
    category: { type: String, required: true, trim: true },
    note: { type: String, default: '', trim: true },
    source: {
      type: String,
      enum: ['MANUAL', 'AD_AUTO', 'ORDER_DISPATCH', 'ORDER_RETURN'],
      required: true,
      default: 'MANUAL',
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    campaignId: { type: Schema.Types.ObjectId, ref: 'AdCampaignBudget', default: null },
    campaignName: { type: String, default: '', trim: true },
    isReversal: { type: Boolean, required: true, default: false },
  },
  {
    timestamps: true,
    collection: 'finance_entries',
  },
);

financeEntrySchema.index({ type: 1, date: -1, createdAt: -1 });
financeEntrySchema.index({ type: 1, category: 1, date: -1 });
financeEntrySchema.index(
  { source: 1, date: 1, campaignId: 1 },
  { unique: true, partialFilterExpression: { source: 'AD_AUTO' } },
);
financeEntrySchema.index(
  { source: 1, orderId: 1, category: 1 },
  { unique: true, partialFilterExpression: { source: 'ORDER_DISPATCH' } },
);
financeEntrySchema.index(
  { source: 1, orderId: 1, category: 1, isReversal: 1 },
  { unique: true, partialFilterExpression: { source: 'ORDER_RETURN' } },
);

export function serializeFinanceEntry(doc: FinanceEntryDocument): FinanceEntryRecord {
  return {
    id: doc._id.toString(),
    type: doc.type,
    date: doc.date,
    amountCents: doc.amountCents,
    category: doc.category,
    note: doc.note || undefined,
    source: doc.source,
    orderId: doc.orderId ? doc.orderId.toString() : undefined,
    campaignId: doc.campaignId ? doc.campaignId.toString() : undefined,
    campaignName: doc.campaignName || undefined,
    isReversal: Boolean(doc.isReversal),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const FinanceEntryModel: Model<FinanceEntryDocument> =
  mongoose.models.FinanceEntry ||
  mongoose.model<FinanceEntryDocument>('FinanceEntry', financeEntrySchema);

let migratedAdAutoIndex = false;

export async function ensureAdAutoIndexMigration(): Promise<void> {
  if (migratedAdAutoIndex) return;
  try {
    const indexes = await FinanceEntryModel.collection.indexes();
    const legacyIndex = indexes.find(
      (idx) =>
        idx.key &&
        idx.key.source === 1 &&
        idx.key.date === 1 &&
        idx.key.campaignId === undefined,
    );
    if (legacyIndex?.name) {
      await FinanceEntryModel.collection.dropIndex(legacyIndex.name);
      await FinanceEntryModel.createIndexes();
    }
    migratedAdAutoIndex = true;
  } catch (err) {
    // Collection may not exist yet on first boot; createIndexes will create the new index
    const mongoErr = err as { code?: number; codeName?: string };
    if (mongoErr?.code === 26 || mongoErr?.codeName === 'NamespaceNotFound') {
      await FinanceEntryModel.createIndexes();
      migratedAdAutoIndex = true;
      return;
    }
    throw err;
  }
}

export function resetAdAutoIndexMigrationFlag(): void {
  migratedAdAutoIndex = false;
}
