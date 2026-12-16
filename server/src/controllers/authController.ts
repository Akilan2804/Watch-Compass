import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { z } from 'zod';
import User from '../models/User';
import { config } from '../config';
import { supabase, supabaseUser } from '../config/supabase';
import { AuthRequest } from '../middleware/auth';
import {
  createFallbackUser,
  verifyFallbackUser,
  isNetworkOrDnsError,
} from '../services/localUserStore';

// Embed name + email in JWT so middleware doesn't need Supabase admin lookup
const createToken = (id: string, name?: string, email?: string): string => {
  return jwt.sign({ id, name: name || '', email: email || '' }, config.jwt.secret as jwt.Secret, {
    expiresIn: config.jwt.expiresIn,
  } as jwt.SignOptions);
};

const setCookieToken = (res: Response, token: string): void => {
  res.cookie('token', token, {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
};

const registerSchema = z.object({
  name: z.string().min(2).max(50),
  email: z.string().email(),
  password: z.string().min(6).max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const formatSupabaseUser = (u: any) => ({
  id: u.id,
  name: (u.user_metadata?.name as string) || u.email?.split('@')[0] || 'User',
  email: u.email || '',
  role: (u.user_metadata?.role as string) || 'user',
  avatar: (u.user_metadata?.avatar as string) || '',
  preferences: u.user_metadata?.preferences || {
    favoriteGenres: [],
    preferredTypes: ['movie', 'series', 'anime'],
    preferredLanguages: [],
  },
});

// ── Register ─────────────────────────────────────────────
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0].message });
      return;
    }

    const name = parsed.data.name.trim();
    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;

    // ── Supabase path ──
    let useLocalFallback = !supabase && !supabaseUser;
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            name,
            role: 'user',
            avatar: '',
            preferences: {
              favoriteGenres: [],
              preferredTypes: ['movie', 'series', 'anime'],
              preferredLanguages: [],
            },
          },
        });

        const isSupaEmailRateLimit = Boolean(error && /rate limit|too many requests/i.test(error.message || ''));
        if (error && (isNetworkOrDnsError(error) || isSupaEmailRateLimit)) {
          console.warn('⚠️ Supabase admin unavailable/rate-limited during registration, falling back:', error.message);
          useLocalFallback = true;
        } else if (error || !data?.user) {
          const msg = error?.message || 'Registration failed.';
          const isDuplicate = /already|exists|registered/i.test(msg);
          res.status(400).json({
            success: false,
            message: isDuplicate ? 'Email already registered.' : msg,
          });
          return;
        } else {
          const resolvedName = (data.user.user_metadata?.name as string) || name;
          const token = createToken(data.user.id, resolvedName, data.user.email);
          setCookieToken(res, token);

          res.status(201).json({
            success: true,
            message: 'Account created successfully.',
            token,
            user: formatSupabaseUser(data.user),
          });
          return;
        }
      } catch (supaErr) {
        if (isNetworkOrDnsError(supaErr)) {
          console.warn('⚠️ Supabase admin network exception during registration, using fallback.');
          useLocalFallback = true;
        } else {
          throw supaErr;
        }
      }
    } else if (supabaseUser) {
      try {
        const { data, error } = await supabaseUser.auth.signUp({
          email,
          password,
          options: {
            data: {
              name,
              role: 'user',
              avatar: '',
              preferences: {
                favoriteGenres: [],
                preferredTypes: ['movie', 'series', 'anime'],
                preferredLanguages: [],
              },
            },
          },
        });

        const isSupaEmailRateLimit = Boolean(error && /rate limit|too many requests/i.test(error.message || ''));
        if (error && (isNetworkOrDnsError(error) || isSupaEmailRateLimit)) {
          console.warn('⚠️ Supabase unavailable/rate-limited during registration, using resilient fallback:', error.message);
          useLocalFallback = true;
        } else if (error || !data?.user) {
          const msg = error?.message || 'Registration failed.';
          const isDuplicate = /already|exists|registered/i.test(msg);
          res.status(400).json({
            success: false,
            message: isDuplicate ? 'Email already registered.' : msg,
          });
          return;
        } else {
          const resolvedName = (data.user.user_metadata?.name as string) || name;
          const token = createToken(data.user.id, resolvedName, data.user.email);
          setCookieToken(res, token);

          res.status(201).json({
            success: true,
            message: 'Account created successfully.',
            token,
            user: formatSupabaseUser(data.user),
          });
          return;
        }
      } catch (supaErr) {
        if (isNetworkOrDnsError(supaErr)) {
          console.warn('⚠️ Supabase network exception during registration, using fallback.');
          useLocalFallback = true;
        } else {
          throw supaErr;
        }
      }
    }

    // ── MongoDB fallback (if connected) ──
    if (useLocalFallback && mongoose.connection.readyState === 1) {
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        res.status(400).json({ success: false, message: 'Email already registered.' });
        return;
      }

      const user = await User.create({ name, email, passwordHash: password });
      const token = createToken(String(user._id), user.name, user.email);
      setCookieToken(res, token);

      res.status(201).json({
        success: true,
        message: 'Account created successfully.',
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          preferences: user.preferences,
        },
      });
      return;
    }

    // ── Resilient local file/memory fallback when neither Supabase nor Mongo is reachable ──
    try {
      const localUser = await createFallbackUser(name, email, password);
      const token = createToken(localUser.id, localUser.name, localUser.email);
      setCookieToken(res, token);

      res.status(201).json({
        success: true,
        message: 'Account created successfully.',
        token,
        user: {
          id: localUser.id,
          name: localUser.name,
          email: localUser.email,
          role: localUser.role,
          avatar: localUser.avatar,
          preferences: localUser.preferences,
        },
      });
    } catch (localErr: any) {
      if (localErr?.message === 'EMAIL_EXISTS') {
        res.status(400).json({ success: false, message: 'Email already registered.' });
        return;
      }
      throw localErr;
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error during registration.' });
  }
};

// ── Login ────────────────────────────────────────────────
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid email or password format.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;

    // ── Supabase path ──
    let useLocalFallback = !supabaseUser;
    if (supabaseUser) {
      try {
        const { data, error } = await supabaseUser.auth.signInWithPassword({ email, password });

        if (error && isNetworkOrDnsError(error)) {
          console.warn('⚠️ Supabase unreachable during login, using resilient fallback:', error.message);
          useLocalFallback = true;
        } else {
          if (error || !data?.user) {
            // Check local/Mongo fallback for legacy accounts created during earlier fallbacks
            useLocalFallback = true;
          } else {
            const u = data.user;
            const resolvedName = (u.user_metadata?.name as string) || u.email?.split('@')[0] || 'User';
            const token = createToken(u.id, resolvedName, u.email);
            setCookieToken(res, token);

            res.json({
              success: true,
              message: 'Logged in successfully.',
              token,
              user: formatSupabaseUser(u),
            });
            return;
          }
        }
      } catch (supaErr) {
        if (isNetworkOrDnsError(supaErr)) {
          console.warn('⚠️ Supabase network exception during login, using fallback.');
          useLocalFallback = true;
        } else {
          throw supaErr;
        }
      }
    }

    // ── MongoDB fallback (if connected) ──
    if (useLocalFallback && mongoose.connection.readyState === 1) {
      const user = await User.findOne({ email });
      if (!user || !(await user.comparePassword(password))) {
        res.status(401).json({ success: false, message: 'Invalid email or password.' });
        return;
      }

      const token = createToken(String(user._id), user.name, user.email);
      setCookieToken(res, token);

      res.json({
        success: true,
        message: 'Logged in successfully.',
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          preferences: user.preferences,
        },
      });
      return;
    }

    // ── Resilient local file/memory fallback ──
    const localUser = await verifyFallbackUser(email, password);
    if (!localUser) {
      res.status(401).json({ success: false, message: 'Invalid email or password.' });
      return;
    }

    const token = createToken(localUser.id, localUser.name, localUser.email);
    setCookieToken(res, token);

    res.json({
      success: true,
      message: 'Logged in successfully.',
      token,
      user: {
        id: localUser.id,
        name: localUser.name,
        email: localUser.email,
        role: localUser.role,
        avatar: localUser.avatar,
        preferences: localUser.preferences,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error during login.' });
  }
};

// ── Logout ───────────────────────────────────────────────
export const logout = (_req: Request, res: Response): void => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
  });
  res.json({ success: true, message: 'Logged out successfully.' });
};

// ── Get Current User ─────────────────────────────────────
export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Not authenticated.' });
    return;
  }
  res.json({ success: true, user: req.user });
};
