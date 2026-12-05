import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { CARD_CATEGORIES, type CardCategory } from '../lib/constants';

export interface IPack extends Document {
  name: string;
  slug: string;
  description: string;
  categories: CardCategory[];
  cardsPerPack: number;
  cost: number;
  holoChance: number;
  accentColor: string;
  imageUrl: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PackSchema = new Schema<IPack>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 260 },
    categories: [{ type: String, enum: CARD_CATEGORIES, required: true }],
    cardsPerPack: { type: Number, default: 5, min: 1, max: 10 },
    cost: { type: Number, default: 0, min: 0 },
    holoChance: { type: Number, default: 0.14, min: 0, max: 1 },
    accentColor: { type: String, default: '#9ca3af' },
    imageUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

if (mongoose.models.Pack) {
  delete mongoose.models.Pack;
}

export const Pack: Model<IPack> = mongoose.model<IPack>('Pack', PackSchema);
