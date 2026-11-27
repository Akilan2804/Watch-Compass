import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  country: string;
  avatar: string;
  bio: string;
  isLibraryPublic: boolean;
  preferences: {
    type: 'movie' | 'series' | 'anime' | '';
    genres: string[];
    minRating: number;
    languages: string[];
    runtime: 'short' | 'medium' | 'long' | '';
    sort: 'rating' | 'popularity' | 'release_date';
  };
  followedPeople: Array<{
    personId: string;
    name: string;
    role: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    country: { type: String, default: 'IN' },
    avatar: { type: String, default: '' },
    bio: { type: String, default: '', maxlength: 500 },
    isLibraryPublic: { type: Boolean, default: false },
    preferences: {
      type: { type: String, enum: ['movie', 'series', 'anime', ''], default: '' },
      genres: [{ type: String }],
      minRating: { type: Number, default: 7, min: 1, max: 10 },
      languages: [{ type: String }],
      runtime: { type: String, enum: ['short', 'medium', 'long', ''], default: '' },
      sort: { type: String, enum: ['rating', 'popularity', 'release_date'], default: 'popularity' },
    },
    followedPeople: [
      {
        personId: { type: String },
        name: { type: String },
        role: { type: String },
      },
    ],
  },
  { timestamps: true }
);

// Hash password before saving
UserSchema.pre('save', async function () {
  if (!this.isModified('passwordHash')) return;
  this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
});

// Compare password method
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

export default mongoose.model<IUser>('User', UserSchema);
