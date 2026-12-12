import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface MappingPresetDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  sheetName?: string;
  mapping: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

const mappingPresetSchema = new Schema<MappingPresetDocument>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    sheetName: { type: String, trim: true },
    mapping: { type: Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
    collection: 'mapping_presets',
  },
);

export const MappingPresetModel: Model<MappingPresetDocument> =
  mongoose.models.MappingPreset ||
  mongoose.model<MappingPresetDocument>('MappingPreset', mappingPresetSchema);
