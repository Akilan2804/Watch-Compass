import mongoose, { Document, Schema } from 'mongoose';

export interface IList extends Document {
  userId: mongoose.Types.ObjectId;
  title: string;
  slug: string;
  isPublic: boolean;
  items: Array<{
    externalId: string;
    source: 'tmdb' | 'anilist';
    type: 'movie' | 'series' | 'anime';
    title: string;
    posterPath: string;
    note: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const ListSchema = new Schema<IList>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true },
    isPublic: { type: Boolean, default: false },
    items: [
      {
        externalId: { type: String, required: true },
        source: { type: String, enum: ['tmdb', 'anilist'], required: true },
        type: { type: String, enum: ['movie', 'series', 'anime'], required: true },
        title: { type: String, default: '' },
        posterPath: { type: String, default: '' },
        note: { type: String, default: '' },
      },
    ],
  },
  { timestamps: true }
);

export default mongoose.model<IList>('List', ListSchema);
