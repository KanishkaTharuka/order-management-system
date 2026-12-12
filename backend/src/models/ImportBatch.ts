import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface ImportBatchDocument extends Document {
  _id: Types.ObjectId;
  importedAt: Date;
  sourceFilename: string;
  sheetName: string;
  columnMappingUsed: Record<string, string>;
  totalRows: number;
  importedCount: number;
  failedCount: number;
  duplicateCount: number;
  skippedCount: number;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  errorSamples: { rowNumber: number; reason: string }[];
}

const importBatchSchema = new Schema<ImportBatchDocument>(
  {
    importedAt: { type: Date, required: true, default: Date.now },
    sourceFilename: { type: String, required: true, trim: true },
    sheetName: { type: String, required: true, trim: true },
    columnMappingUsed: { type: Schema.Types.Mixed, default: {} },
    totalRows: { type: Number, required: true, min: 0 },
    importedCount: { type: Number, required: true, min: 0 },
    failedCount: { type: Number, required: true, min: 0 },
    duplicateCount: { type: Number, required: true, min: 0 },
    skippedCount: { type: Number, required: true, min: 0, default: 0 },
    status: {
      type: String,
      enum: ['COMPLETED', 'PARTIAL', 'FAILED'],
      required: true,
    },
    errorSamples: {
      type: [
        {
          rowNumber: { type: Number, required: true },
          reason: { type: String, required: true },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'import_batches',
  },
);

importBatchSchema.index({ importedAt: -1 });

export const ImportBatchModel: Model<ImportBatchDocument> =
  mongoose.models.ImportBatch ||
  mongoose.model<ImportBatchDocument>('ImportBatch', importBatchSchema);
