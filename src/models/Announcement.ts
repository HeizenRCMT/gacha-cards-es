import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type AnnouncementTone = 'blue' | 'red' | 'yellow';
export const ANNOUNCEMENT_SECTIONS = ['all', 'home', 'collection', 'index', 'leaderboard', 'clans', 'trading', 'friends', 'profile', 'awards', 'surveys', 'admin'] as const;

export interface IAnnouncement extends Document {
  key: string;
  enabled: boolean;
  message: string;
  tone: AnnouncementTone;
  sections: string[];
}

const AnnouncementSchema = new Schema<IAnnouncement>({
  key: { type: String, default: 'main', unique: true },
  enabled: { type: Boolean, default: false },
  message: { type: String, default: '', trim: true, maxlength: 300 },
  tone: { type: String, enum: ['blue', 'red', 'yellow'], default: 'blue' },
  sections: { type: [String], default: ['all'] },
}, { timestamps: true });

export const Announcement: Model<IAnnouncement> = mongoose.models.Announcement || mongoose.model<IAnnouncement>('Announcement', AnnouncementSchema);
