import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { ProductRecord } from '@toms/shared';

export interface ProductDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  costPriceCents: number;
  sellingPriceCents: number;
  stockQuantity: number;
  createdAt: Date;
  updatedAt: Date;
}

const isNonNegativeInteger = {
  validator: (value: number) => Number.isInteger(value) && value >= 0,
  message: 'Value must be a non-negative integer.',
};

const productSchema = new Schema<ProductDocument>(
  {
    name: { type: String, required: true, trim: true },
    // Stored strictly as integer LKR cents (never float)
    costPriceCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
    sellingPriceCents: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
    stockQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: isNonNegativeInteger,
    },
  },
  {
    timestamps: true,
    collection: 'products',
  },
);

productSchema.index(
  { name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);

export function serializeProduct(doc: ProductDocument): ProductRecord {
  return {
    id: doc._id.toString(),
    name: doc.name,
    costPriceCents: doc.costPriceCents,
    sellingPriceCents: doc.sellingPriceCents ?? 0,
    stockQuantity: doc.stockQuantity,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const ProductModel: Model<ProductDocument> =
  mongoose.models.Product || mongoose.model<ProductDocument>('Product', productSchema);
