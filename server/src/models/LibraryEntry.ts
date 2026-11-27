import mongoose, { Document, Schema } from 'mongoose';

export interface ILibraryEntry extends Document {
  userId: mongoose.Types.ObjectId;
  externalId: string;
  source: 'tmdb' | 'anilist';
  type: 'movie' | 'series' | 'anime';
  status: 'plan_to_watch' | 'watching' | 'completed' | 'dropped' | 'favourite';
  watchedEpisodes: number[];
  userRating: number | null;
  title: string;
  posterPath: string;
  addedAt: Date;
  updatedAt: Date;
}

const LibraryEntrySchema = new Schema<ILibraryEntry>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    externalId: { type: String, required: true },
    source: { type: String, enum: ['tmdb', 'anilist'], required: true },
    type: { type: String, enum: ['movie', 'series', 'anime'], required: true },
    status: {
      type: String,
      enum: ['plan_to_watch', 'watching', 'completed', 'dropped', 'favourite'],
      required: true,
    },
    watchedEpisodes: [{ type: Number }],
    userRating: { type: Number, min: 1, max: 10, default: null },
    title: { type: String, required: true },
    posterPath: { type: String, default: '' },
    addedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Unique index: one entry per user per title
LibraryEntrySchema.index({ userId: 1, externalId: 1, source: 1 }, { unique: true });

export default mongoose.model<ILibraryEntry>('LibraryEntry', LibraryEntrySchema);
