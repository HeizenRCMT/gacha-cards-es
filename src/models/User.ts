import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IUnlockedAchievement {
  key: string;
  unlockedAt: Date;
}

export interface IUser extends Document {
  email: string;
  passwordHash?: string;
  provider: 'google' | 'microsoft' | 'local';
  providerId?: string;
  role: 'admin' | 'user';
  tags: ('owner' | 'admin' | 'mod' | 'winner')[];
  favoriteCardIds: mongoose.Types.ObjectId[];
  username: string;
  avatarUrl: string;
  bannerUrl: string;
  nameGradient: string;
  bgGradient: string;
  bio: string;
  packCharges: number;
  lastPackRegen: Date;
  packsOpened: number;
  unlockedAchievements: IUnlockedAchievement[];
  createdAt: Date;
  updatedAt: Date;
}

const UnlockedAchievementSchema = new Schema<IUnlockedAchievement>(
  {
    key: { type: String, required: true },
    unlockedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, default: '' },
    provider: { type: String, enum: ['google', 'microsoft', 'local'], default: 'local' },
    providerId: { type: String, default: '' },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
    tags: { type: [String], enum: ['owner', 'admin', 'mod', 'winner'], default: [] },
    favoriteCardIds: { type: [Schema.Types.ObjectId], ref: 'Card', default: [] },
    username: { type: String, required: true, trim: true, maxlength: 40 },
    avatarUrl: { type: String, default: '' },
    bannerUrl: { type: String, default: '' },
    nameGradient: {
      type: String,
      default: 'linear-gradient(90deg, #f3f4f6, #9ca3af)',
    },
    bgGradient: {
      type: String,
      default: 'linear-gradient(135deg, #17181b 0%, #24262b 100%)',
    },
    bio: { type: String, default: '', maxlength: 280 },
    packCharges: { type: Number, default: 10, min: 0 },
    lastPackRegen: { type: Date, default: Date.now },
    packsOpened: { type: Number, default: 0, min: 0 },
    unlockedAchievements: { type: [UnlockedAchievementSchema], default: [] },
  },
  { timestamps: true }
);

if (mongoose.models.User) {
  delete mongoose.models.User;
}

export const User: Model<IUser> = mongoose.model<IUser>('User', UserSchema);
