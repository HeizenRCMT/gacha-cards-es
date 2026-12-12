import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface INotification extends Document {
  userId: mongoose.Types.ObjectId;
  actorId?: mongoose.Types.ObjectId;
  type: string;
  message: string;
  href: string;
  readAt?: Date | null;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User' },
  type: { type: String, required: true, maxlength: 40 },
  message: { type: String, required: true, maxlength: 240 },
  href: { type: String, default: '/' },
  readAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

export const Notification: Model<INotification> = mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
