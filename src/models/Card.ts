import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { CARD_CATEGORIES, CARD_CLASSES, type CardCategory, type CardClass } from '../lib/constants';

export interface ICard extends Document {
  cardType: 'normal' | 'abnormal';
  parentCardId?: mongoose.Types.ObjectId | null;
  name: string;
  description: string;
  imageUrl: string;
  category: CardCategory;
  categories: CardCategory[];
  cardClass: CardClass;
  baseValue?: number | null;
  canBeHolographic: boolean;
  canBeInverted: boolean;
  canBeAbnormal: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CardSchema = new Schema<ICard>(
  {
    cardType: { type: String, enum: ['normal', 'abnormal'], default: 'normal', index: true },
    parentCardId: { type: Schema.Types.ObjectId, ref: 'Card', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    imageUrl: { type: String, required: true },
    category: { type: String, enum: CARD_CATEGORIES, required: true, index: true },
    categories: { type: [{ type: String, enum: CARD_CATEGORIES }], default: [] },
    cardClass: { type: String, enum: CARD_CLASSES, required: true, index: true },
    baseValue: { type: Number, default: null },
    canBeHolographic: { type: Boolean, default: true },
    canBeInverted: { type: Boolean, default: true },
    canBeAbnormal: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// Refresh model if HMR cached stale enums
if (mongoose.models.Card) {
  delete mongoose.models.Card;
}

export const Card: Model<ICard> = mongoose.model<ICard>('Card', CardSchema);
