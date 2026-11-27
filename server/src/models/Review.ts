import mongoose, { Document, Schema } from 'mongoose';

export interface IReview extends Document {
  userId: mongoose.Types.ObjectId;
  externalId: string;
  source: 'tmdb' | 'anilist';
  type: 'movie' | 'series' | 'anime';
  rating: number;
  text: string;
  isSpoiler: boolean;
  reportCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    externalId: { type: String, required: true },
    source: { type: String, enum: ['tmdb', 'anilist'], required: true },
    type: { type: String, enum: ['movie', 'series', 'anime'], required: true },
    rating: { type: Number, required: true, min: 1, max: 10 },
    text: { type: String, required: true, maxlength: 5000 },
    isSpoiler: { type: Boolean, default: false },
    reportCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// One review per user per title
ReviewSchema.index({ userId: 1, externalId: 1, source: 1 }, { unique: true });

export default mongoose.model<IReview>('Review', ReviewSchema);
