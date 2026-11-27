import mongoose from 'mongoose';
import { config } from './index';

export const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(config.mongoUri);
    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.warn('⚠️ MongoDB connection failed. Auth and saved watchlists will be unavailable until a MongoDB instance is connected.');
  }
};
