import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { AdCampaignBudgetRecord } from '@toms/shared';

function computeEndDate(startDate: string, days: number): string {
  const [y, m, d] = startDate.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + (days - 1));
  return new Date(utc).toISOString().slice(0, 10);
}

export interface AdCampaignBudgetDocument extends Document {
  _id: Types.ObjectId;
  campaignName: string;
  totalBudgetCents: number;
  days: number;
  startDate: string;
  isActive: boolean;
  lastGeneratedDate: string | null;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const adCampaignBudgetSchema = new Schema<AdCampaignBudgetDocument>(
  {
    campaignName: { type: String, required: true, trim: true, maxlength: 120 },
    totalBudgetCents: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value > 0,
        message: 'Total budget must be a positive integer in cents.',
      },
    },
    days: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 1,
        message: 'Days must be an integer >= 1.',
      },
    },
    startDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Start date must be in YYYY-MM-DD format'],
    },
    isActive: { type: Boolean, required: true, default: true },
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
    collection: 'ad_campaign_budgets',
  },
);

export function serializeAdCampaignBudget(
  doc: AdCampaignBudgetDocument,
): AdCampaignBudgetRecord {
  return {
    id: doc._id.toString(),
    campaignName: doc.campaignName,
    totalBudgetCents: doc.totalBudgetCents,
    days: doc.days,
    startDate: doc.startDate,
    endDate: computeEndDate(doc.startDate, doc.days),
    isActive: doc.isActive,
    lastGeneratedDate: doc.lastGeneratedDate ?? null,
    note: doc.note || undefined,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const AdCampaignBudgetModel: Model<AdCampaignBudgetDocument> =
  mongoose.models.AdCampaignBudget ||
  mongoose.model<AdCampaignBudgetDocument>('AdCampaignBudget', adCampaignBudgetSchema);
