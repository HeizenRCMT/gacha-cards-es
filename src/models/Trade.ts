import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ITradeHistoryEntry {
  actorId: mongoose.Types.ObjectId;
  action: 'created' | 'countered' | 'accepted' | 'rejected' | 'cancelled';
  initiatorCards: mongoose.Types.ObjectId[];
  recipientCards: mongoose.Types.ObjectId[];
  note: string;
  at: Date;
}

export interface ITrade extends Document {
  initiatorId: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  awaitingUserId: mongoose.Types.ObjectId;
  lastActorId: mongoose.Types.ObjectId;
  initiatorCards: mongoose.Types.ObjectId[];
  recipientCards: mongoose.Types.ObjectId[];
  note: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  counterCount: number;
  history: ITradeHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const TradeHistorySchema = new Schema<ITradeHistoryEntry>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: {
      type: String,
      enum: ['created', 'countered', 'accepted', 'rejected', 'cancelled'],
      required: true,
    },
    initiatorCards: [{ type: Schema.Types.ObjectId, ref: 'UserCard' }],
    recipientCards: [{ type: Schema.Types.ObjectId, ref: 'UserCard' }],
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const TradeSchema = new Schema<ITrade>(
  {
    initiatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    awaitingUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lastActorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    initiatorCards: [{ type: Schema.Types.ObjectId, ref: 'UserCard', required: true }],
    recipientCards: [{ type: Schema.Types.ObjectId, ref: 'UserCard', required: true }],
    note: { type: String, default: '', maxlength: 300 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    counterCount: { type: Number, default: 0 },
    history: [TradeHistorySchema],
  },
  { timestamps: true }
);

export const Trade: Model<ITrade> =
  mongoose.models.Trade || mongoose.model<ITrade>('Trade', TradeSchema);
