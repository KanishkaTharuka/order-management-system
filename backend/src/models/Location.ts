import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { LocationEntry } from '@toms/shared';

export interface LocationDocument extends Document {
  _id: Types.ObjectId;
  province: string;
  district: string;
  city: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<LocationDocument>(
  {
    province: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: 'locations',
  },
);

locationSchema.index(
  { district: 1, city: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
locationSchema.index({ province: 1, district: 1, city: 1 });

export function serializeLocation(doc: LocationDocument): LocationEntry {
  return {
    id: doc._id.toString(),
    province: doc.province,
    district: doc.district,
    city: doc.city,
    isActive: doc.isActive,
  };
}

export const LocationModel: Model<LocationDocument> =
  mongoose.models.Location || mongoose.model<LocationDocument>('Location', locationSchema);
