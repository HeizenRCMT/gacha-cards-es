import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type VotePhase = 'categories' | 'nominees' | 'winners' | 'closed';

export interface IAwardSettings extends Document {
  key: string;
  normalPublicVisible: boolean;
  principalPublicVisible: boolean;
  normalVotingOpen: boolean;
  principalVotingOpen: boolean;
  normalVotePhase: VotePhase;
  principalVotePhase: VotePhase;
  normalTitle: string;
  principalTitle: string;
  updatedAt: Date;
}

const AwardSettingsSchema = new Schema<IAwardSettings>(
  {
    key: { type: String, default: 'main', unique: true },
    normalPublicVisible: { type: Boolean, default: false },
    principalPublicVisible: { type: Boolean, default: false },
    normalVotingOpen: { type: Boolean, default: false },
    principalVotingOpen: { type: Boolean, default: false },
    normalVotePhase: {
      type: String,
      enum: ['categories', 'nominees', 'winners', 'closed'],
      default: 'nominees',
    },
    principalVotePhase: {
      type: String,
      enum: ['categories', 'nominees', 'winners', 'closed'],
      default: 'nominees',
    },
    normalTitle: { type: String, default: 'Premios — Categorías Normales' },
    principalTitle: { type: String, default: 'Premios — Categorías Principales' },
  },
  { timestamps: true }
);

export const AwardSettings: Model<IAwardSettings> =
  mongoose.models.AwardSettings || mongoose.model<IAwardSettings>('AwardSettings', AwardSettingsSchema);
