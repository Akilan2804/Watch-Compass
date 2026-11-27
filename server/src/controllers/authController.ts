import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from '../models/User';
import { config } from '../config';
import { supabase } from '../config/supabase';
import { AuthRequest } from '../middleware/auth';

const createToken = (id: string): string => {
  return jwt.sign({ id }, config.jwt.secret as jwt.Secret, {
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

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0].message });
      return;
    }

    const { name, email, password } = parsed.data;

    if (supabase) {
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

      if (error || !data?.user) {
        const msg = error?.message || 'Registration failed.';
        const isDuplicate = /already|exists|registered/i.test(msg);
        res.status(isDuplicate ? 400 : 500).json({
          success: false,
          message: isDuplicate ? 'Email already registered.' : msg,
        });
        return;
      }

      const token = createToken(data.user.id);
      setCookieToken(res, token);

      res.status(201).json({
        success: true,
        message: 'Account created successfully.',
        user: formatSupabaseUser(data.user),
      });
      return;
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).json({ success: false, message: 'Email already registered.' });
      return;
    }

    const user = await User.create({ name, email, passwordHash: password });
    const token = createToken(String(user._id));
    setCookieToken(res, token);

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        preferences: user.preferences,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error during registration.' });
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid email or password format.' });
      return;
    }

    const { email, password } = parsed.data;

    if (supabase) {
      let { data, error } = await supabase.auth.signInWithPassword({ email, password });

      // Auto-provision demo account in Supabase Auth on first click
      if (error && email === 'cinephile@watchcompass.com' && password === 'Compass123!') {
        const created = await supabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            name: 'Cinephile Demo',
            role: 'user',
            avatar: '',
            preferences: {
              favoriteGenres: [],
              preferredTypes: ['movie', 'series', 'anime'],
              preferredLanguages: [],
            },
          },
        });
        if (created.data?.user) {
          ({ data, error } = await supabase.auth.signInWithPassword({ email, password }));
        }
      }

      if (error || !data?.user) {
        res.status(401).json({ success: false, message: 'Invalid email or password.' });
        return;
      }

      const token = createToken(data.user.id);
      setCookieToken(res, token);

      res.json({
        success: true,
        message: 'Logged in successfully.',
        user: formatSupabaseUser(data.user),
      });
      return;
    }

    const user = await User.findOne({ email });
    if (!user || !(await user.comparePassword(password))) {
      res.status(401).json({ success: false, message: 'Invalid email or password.' });
      return;
    }

    const token = createToken(String(user._id));
    setCookieToken(res, token);

    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        preferences: user.preferences,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error during login.' });
  }
};

export const logout = (_req: Request, res: Response): void => {
  res.clearCookie('token');
  res.json({ success: true, message: 'Logged out successfully.' });
};

export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Not authenticated.' });
    return;
  }
  res.json({ success: true, user: req.user });
};
