import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type SurveyQuestionType = 'short' | 'long' | 'single' | 'multiple';
export interface ISurvey extends Document {
  title: string;
  description: string;
  active: boolean;
  questions: { _id: mongoose.Types.ObjectId; prompt: string; type: SurveyQuestionType; options: string[]; required: boolean }[];
  responses: { userId: mongoose.Types.ObjectId; answers: { questionId: mongoose.Types.ObjectId; value: string[] }[]; updatedAt: Date }[];
  createdAt: Date;
}
const SurveySchema = new Schema<ISurvey>({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', trim: true, maxlength: 500 },
  active: { type: Boolean, default: true },
  questions: [{ prompt: { type: String, required: true, trim: true, maxlength: 300 }, type: { type: String, enum: ['short', 'long', 'single', 'multiple'], required: true }, options: [{ type: String, trim: true, maxlength: 120 }], required: { type: Boolean, default: true } }],
  responses: [{ userId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, answers: [{ questionId: { type: Schema.Types.ObjectId, required: true }, value: [{ type: String, maxlength: 2000 }] }], updatedAt: { type: Date, default: Date.now } }],
}, { timestamps: true });
export const Survey: Model<ISurvey> = mongoose.models.Survey || mongoose.model<ISurvey>('Survey', SurveySchema);
