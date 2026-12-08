import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import { connectDB } from './config/db';
import { supabase } from './config/supabase';
import { errorHandler, notFound } from './middleware/errorHandler';

// Route imports
import authRoutes from './routes/auth';
import titlesRoutes from './routes/titles';
import finderRoutes from './routes/finder';
import libraryRoutes from './routes/library';
import discoverRoutes from './routes/discover';
import requestRoutes from './routes/requests';

const app = express();
app.set('trust proxy', 1);

const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const isAllowedOrigin = (origin?: string): boolean => {
  if (!origin) return true; // non-browser tools / health checks / server-to-server
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (origin === 'https://watch-compass-web.vercel.app') return true;
  if (/^https:\/\/watch-compass-[a-z0-9-]+\.vercel\.app$/i.test(origin)) return true;
  if (config.clientUrl && origin === config.clientUrl) return true;
  if (EXTRA_ALLOWED_ORIGINS.includes(origin)) return true;
  return false;
};

// ── Security & Parsing ──────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ── Logging ─────────────────────────────────────────────
if (config.nodeEnv === 'development') {
  app.use(morgan('dev'));
}

// ── Rate limiting ───────────────────────────────────────
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 250,
  message: { success: false, message: 'Too many requests. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: { success: false, message: 'Too many authentication attempts. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const requestSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many requests submitted. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.post('/api/requests', requestSubmitLimiter);

// ── Routes ──────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ success: true, message: 'Watch Compass API is running 🧭', env: config.nodeEnv });
});

app.use('/api/auth', authRoutes);
app.use('/api/titles', titlesRoutes);
app.use('/api/finder', finderRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/discover', discoverRoutes);
app.use('/api/requests', requestRoutes);

// ── Error handling ──────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ── Start server ────────────────────────────────────────
const start = () => {
  app.listen(config.port, () => {
    console.log(`🧭 Watch Compass server running on port ${config.port} [${config.nodeEnv}]`);
  });
  if (supabase) {
    console.log('✅ Supabase client initialized (auth & library)');
  } else {
    connectDB().catch((err) => {
      console.warn('⚠️ MongoDB connection notice:', err?.message || err);
    });
  }
};

start();

export default app;
