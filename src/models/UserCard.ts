import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IUserCard extends Document {
  ownerId: mongoose.Types.ObjectId;
  cardId: mongoose.Types.ObjectId;
  isHolographic: boolean;
  variant: 'normal' | 'inverted' | 'abnormal';
  value: number;
  obtainedFrom: string;
  obtainedAt: Date;
}

const UserCardSchema = new Schema<IUserCard>({
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  cardId: { type: Schema.Types.ObjectId, ref: 'Card', required: true, index: true },
  isHolographic: { type: Boolean, default: false },
  variant: { type: String, enum: ['normal', 'inverted', 'abnormal'], default: 'normal', index: true },
  value: { type: Number, required: true, min: 0 },
  obtainedFrom: { type: String, default: 'pack' },
  obtainedAt: { type: Date, default: Date.now },
});

export const UserCard: Model<IUserCard> =
  mongoose.models.UserCard || mongoose.model<IUserCard>('UserCard', UserCardSchema);
