import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { SupplierRecord } from '@toms/shared';

export interface SupplierDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  phone?: string;
  notes?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const supplierSchema = new Schema<SupplierDocument>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: 'suppliers',
  },
);

supplierSchema.index(
  { name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
supplierSchema.index({ isActive: 1, name: 1 });

export function serializeSupplier(doc: SupplierDocument): SupplierRecord {
  return {
    id: doc._id.toString(),
    name: doc.name,
    phone: doc.phone || undefined,
    notes: doc.notes || undefined,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const SupplierModel: Model<SupplierDocument> =
  mongoose.models.Supplier || mongoose.model<SupplierDocument>('Supplier', supplierSchema);
