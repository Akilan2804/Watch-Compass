import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();

const rawJwtSecret = process.env.JWT_SECRET;
const resolvedNodeEnv = process.env.NODE_ENV || 'development';
const resolvedJwtSecret =
  rawJwtSecret && rawJwtSecret !== 'fallback_secret_change_in_production'
    ? rawJwtSecret
    : resolvedNodeEnv === 'production'
      ? crypto.randomBytes(32).toString('hex')
      : 'watch_compass_dev_secret';

if (resolvedNodeEnv === 'production' && (!rawJwtSecret || rawJwtSecret === 'fallback_secret_change_in_production')) {
  console.warn('⚠️ JWT_SECRET not set in production; using an ephemeral cryptographic signing secret for this instance.');
}

  const cleanEnv = (v?: string): string => (v || '').trim().replace(/^["']|["']$/g, '');

  export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: resolvedNodeEnv,
  mongoUri: cleanEnv(process.env.MONGO_URI),
  jwt: {
    secret: resolvedJwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  tmdb: {
    apiKey: cleanEnv(process.env.TMDB_API_KEY),
    baseUrl: process.env.TMDB_BASE_URL || 'https://api.themoviedb.org/3',
    imageBaseUrl: 'https://image.tmdb.org/t/p',
  },
  anilist: {
    baseUrl: process.env.ANILIST_BASE_URL || 'https://graphql.anilist.co',
  },
  clientUrl: cleanEnv(process.env.CLIENT_URL) || 'http://localhost:5173',
  supabase: {
    url: cleanEnv(process.env.SUPABASE_URL),
    serviceRoleKey: cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY),
    anonKey: cleanEnv(process.env.SUPABASE_ANON_KEY),
  },
};
