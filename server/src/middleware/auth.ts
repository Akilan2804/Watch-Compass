import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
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

    const decoded = jwt.verify(token, config.jwt.secret) as {
      id: string;
      name?: string;
      email?: string;
      role?: string;
    };

    // If the JWT was issued by us (login/register), it contains the user id.
    // We trust our own signed JWT — no extra Supabase admin lookup needed.
    if (decoded.id) {
      // Build a minimal AuthUser from whatever the JWT carries
      // For Supabase users the JWT only contains the id; name/email are in Supabase.
      // We store name/email in user_metadata on login/register, but to avoid an
      // admin API call we simply carry them in the JWT payload.
      req.user = {
        id: decoded.id,
        _id: decoded.id,
        name: decoded.name || 'User',
        email: decoded.email || '',
        role: (decoded.role as 'user' | 'admin') || 'user',
        avatar: '',
        preferences: {
          favoriteGenres: [],
          preferredTypes: ['movie', 'series', 'anime'],
          preferredLanguages: [],
        },
      };
      next();
      return;
    }

    // Fallback: MongoDB user lookup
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
