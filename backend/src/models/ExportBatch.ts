import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface ExportBatchDocument extends Document {
  _id: Types.ObjectId;
  exportedAt: Date;
  fileName: string;
  orderIds: Types.ObjectId[];
  orderCount: number;
  processingStatus: 'GENERATED' | 'CONFIRMED_PROCESSED';
  confirmedAt?: Date | null;
}

const exportBatchSchema = new Schema<ExportBatchDocument>(
  {
    exportedAt: { type: Date, required: true, default: Date.now },
    fileName: { type: String, required: true, trim: true },
    orderIds: [{ type: Schema.Types.ObjectId, ref: 'Order', required: true }],
    orderCount: { type: Number, required: true, min: 0 },
    processingStatus: {
      type: String,
      enum: ['GENERATED', 'CONFIRMED_PROCESSED'],
      required: true,
      default: 'GENERATED',
    },
    confirmedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'export_batches',
  },
);

exportBatchSchema.index({ exportedAt: -1 });

export const ExportBatchModel: Model<ExportBatchDocument> =
  mongoose.models.ExportBatch ||
  mongoose.model<ExportBatchDocument>('ExportBatch', exportBatchSchema);
