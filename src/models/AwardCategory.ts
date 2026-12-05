import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type AwardSection = 'normal' | 'principal';

export interface IAwardOption {
  _id: mongoose.Types.ObjectId;
  name: string;
  subtitle: string;
  imageUrl: string;
  nomineeVotes: number;
  winnerVotes: number;
  isFinalist: boolean;
  isWinner: boolean;
}

export interface IAwardVoteRecord {
  userId: mongoose.Types.ObjectId;
  optionId: mongoose.Types.ObjectId;
}

export interface IAwardCategory extends Document {
  section: AwardSection;
  title: string;
  description: string;
  order: number;
  allowCategoryVote: boolean;
  allowUserNominees: boolean;
  categoryApprovalVotes: number;
  categoryVoterIds: mongoose.Types.ObjectId[];
  options: IAwardOption[];
  nomineeVoters: IAwardVoteRecord[];
  winnerVoters: IAwardVoteRecord[];
  createdAt: Date;
  updatedAt: Date;
}

const AwardOptionSchema = new Schema<IAwardOption>({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  subtitle: { type: String, default: '', trim: true, maxlength: 160 },
  imageUrl: { type: String, default: '' },
  nomineeVotes: { type: Number, default: 0 },
  winnerVotes: { type: Number, default: 0 },
  isFinalist: { type: Boolean, default: true },
  isWinner: { type: Boolean, default: false },
});

const AwardVoteRecordSchema = new Schema<IAwardVoteRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    optionId: { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false }
);

const AwardCategorySchema = new Schema<IAwardCategory>(
  {
    section: { type: String, enum: ['normal', 'principal'], required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    order: { type: Number, default: 0 },
    allowCategoryVote: { type: Boolean, default: true },
    allowUserNominees: { type: Boolean, default: true },
    categoryApprovalVotes: { type: Number, default: 0 },
    categoryVoterIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    options: [AwardOptionSchema],
    nomineeVoters: [AwardVoteRecordSchema],
    winnerVoters: [AwardVoteRecordSchema],
  },
  { timestamps: true }
);

export const AwardCategory: Model<IAwardCategory> =
  mongoose.models.AwardCategory ||
  mongoose.model<IAwardCategory>('AwardCategory', AwardCategorySchema);
