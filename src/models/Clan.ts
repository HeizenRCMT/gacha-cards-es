import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IClanMember {
  userId: mongoose.Types.ObjectId;
  role: 'leader' | 'officer' | 'member';
  joinedAt: Date;
}

export interface IClan extends Document {
  name: string;
  tag: string;
  description: string;
  accentColor: string;
  imageUrl: string;
  bannerUrl: string;
  leaderId: mongoose.Types.ObjectId;
  joinMode: 'open' | 'request';
  members: IClanMember[];
  joinRequests: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const ClanMemberSchema = new Schema<IClanMember>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['leader', 'officer', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ClanSchema = new Schema<IClan>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 40 },
    tag: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 6 },
    description: { type: String, default: '', trim: true, maxlength: 240 },
    accentColor: { type: String, default: '#9ca3af' },
    imageUrl: { type: String, default: '' },
    bannerUrl: { type: String, default: '' },
    leaderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    joinMode: { type: String, enum: ['open', 'request'], default: 'open' },
    members: [ClanMemberSchema],
    joinRequests: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

if (mongoose.models.Clan) delete mongoose.models.Clan;

export const Clan: Model<IClan> = mongoose.models.Clan || mongoose.model<IClan>('Clan', ClanSchema);
