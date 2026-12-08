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

// ── Security & Parsing ──────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      callback(null, true);
    } else {
      callback(null, true);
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
  max: 200,
  message: { success: false, message: 'Too many requests. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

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
