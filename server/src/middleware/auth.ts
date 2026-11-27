import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { supabase } from '../config/supabase';
import User, { IUser } from '../models/User';

export interface AuthUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatar?: string;
  preferences?: {
    favoriteGenres: string[];
    preferredTypes: ('movie' | 'series' | 'anime')[];
    preferredLanguages: string[];
  };
}

export interface AuthRequest extends Request {
  user?: AuthUser | IUser;
}

export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = req.cookies?.token || req.headers.authorization?.split(' ')[1];

    if (!token) {
      res.status(401).json({ success: false, message: 'Not authorized. No token.' });
      return;
    }

    const decoded = jwt.verify(token, config.jwt.secret) as { id: string };

    if (supabase) {
      const { data, error } = await supabase.auth.admin.getUserById(decoded.id);
      if (error || !data?.user) {
        res.status(401).json({ success: false, message: 'User not found.' });
        return;
      }
      const u = data.user;
      req.user = {
        id: u.id,
        _id: u.id,
        name: (u.user_metadata?.name as string) || u.email?.split('@')[0] || 'User',
        email: u.email || '',
        role: (u.user_metadata?.role as 'user' | 'admin') || 'user',
        avatar: (u.user_metadata?.avatar as string) || '',
        preferences: u.user_metadata?.preferences || {
          favoriteGenres: [],
          preferredTypes: ['movie', 'series', 'anime'],
          preferredLanguages: [],
        },
      };
      next();
      return;
    }

    const user = await User.findById(decoded.id).select('-passwordHash');
    if (!user) {
      res.status(401).json({ success: false, message: 'User not found.' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Not authorized. Invalid token.' });
  }
};

export const adminOnly = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ success: false, message: 'Admin access required.' });
    return;
  }
  next();
};
