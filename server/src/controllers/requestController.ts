import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { supabase } from '../config/supabase';
import {
  isNetworkOrDnsError,
  createLocalRequest,
  getLocalRequestsByUser,
  getAllLocalRequests,
  updateLocalRequest,
} from '../services/localUserStore';

const OWNER_EMAILS = new Set(
  (process.env.OWNER_EMAIL || 'romanakilan502@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

const ALLOWED_CATEGORIES = new Set(['movie', 'series', 'anime', 'issue', 'other']);
const ALLOWED_STATUSES = new Set(['open', 'reviewed', 'resolved']);

function isOwnerUser(user: any): boolean {
  if (!user) return false;
  return user.role === 'admin' || OWNER_EMAILS.has(String(user.email || '').toLowerCase());
}

function shouldFallbackRequestStore(error: any): boolean {
  if (!error) return false;
  const msg = `${error.message || ''} ${error.code || ''}`;
  const fallback =
    isNetworkOrDnsError(error) ||
    /does not exist|schema cache|42P01|PGRST205|row-level security|42501|invalid api key|permission denied/i.test(msg);
  if (fallback) {
    console.warn('⚠️ Supabase requests fallback triggered:', error.code || 'ERR', error.message || '');
  }
  return fallback;
}

const mapSupabaseRequest = (row: any) => ({
  id: row.id,
  userId: row.user_id,
  userName: row.user_name,
  userEmail: row.user_email,
  category: row.category,
  subject: row.subject,
  languageOrPlatform: row.language_or_platform || '',
  details: row.details,
  status: row.status || 'open',
  ownerReply: row.owner_reply || '',
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// ──────────────────────────────────────────────────────────
// GET /api/requests (?scope=all for owner inbox)
// ──────────────────────────────────────────────────────────
export const getRequests = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = String((req.user as any).id || (req.user as any)._id);
    const owner = isOwnerUser(req.user);
    const wantAll = String(req.query.scope || '').toLowerCase() === 'all' && owner;

    if (supabase) {
      let query = supabase
        .from('user_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!wantAll) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query;
      if (!error) {
        res.json({
          success: true,
          isOwner: owner,
          requests: (data || []).map(mapSupabaseRequest),
        });
        return;
      }
      if (!shouldFallbackRequestStore(error)) {
        throw error;
      }
    }

    const items = wantAll ? getAllLocalRequests() : getLocalRequestsByUser(userId);
    res.json({ success: true, isOwner: owner, requests: items });
  } catch (err) {
    console.error('getRequests error:', err);
    res.status(500).json({ success: false, message: 'Failed to load requests.' });
  }
};

// ──────────────────────────────────────────────────────────
// POST /api/requests
// ──────────────────────────────────────────────────────────
export const submitRequest = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = String((req.user as any).id || (req.user as any)._id);
    const userName = String((req.user as any).name || 'Watch Compass User');
    const userEmail = String((req.user as any).email || '');

    const rawCategory = String(req.body?.category || 'movie').toLowerCase().trim();
    const category = (ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'other') as
      | 'movie'
      | 'series'
      | 'anime'
      | 'issue'
      | 'other';
    const subject = String(req.body?.subject || '').trim().slice(0, 160);
    const languageOrPlatform = String(req.body?.languageOrPlatform || '').trim().slice(0, 120);
    const details = String(req.body?.details || '').trim().slice(0, 2000);

    if (!subject || subject.length < 2) {
      res.status(400).json({ success: false, message: 'Please enter a short title or subject.' });
      return;
    }
    if (!details || details.length < 5) {
      res.status(400).json({ success: false, message: 'Please describe your request or issue (at least 5 characters).' });
      return;
    }

    if (supabase) {
      const { data, error } = await supabase
        .from('user_requests')
        .insert({
          user_id: userId,
          user_name: userName,
          user_email: userEmail,
          category,
          subject,
          language_or_platform: languageOrPlatform,
          details,
          status: 'open',
        })
        .select('*')
        .single();

      if (!error && data) {
        res.status(201).json({ success: true, request: mapSupabaseRequest(data) });
        return;
      }
      if (error && !shouldFallbackRequestStore(error)) {
        throw error;
      }
    }

    const created = createLocalRequest({
      userId,
      userName,
      userEmail,
      category,
      subject,
      languageOrPlatform,
      details,
    });
    res.status(201).json({ success: true, request: created });
  } catch (err) {
    console.error('submitRequest error:', err);
    res.status(500).json({ success: false, message: 'Failed to submit request.' });
  }
};

// ──────────────────────────────────────────────────────────
// PATCH /api/requests/:id (Owner status update & reply)
// ──────────────────────────────────────────────────────────
export const updateRequestStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!isOwnerUser(req.user)) {
      res.status(403).json({ success: false, message: 'Only the site owner can update request status.' });
      return;
    }

    const id = String(req.params.id || '');
    const rawStatus = req.body?.status ? String(req.body.status).toLowerCase().trim() : undefined;
    const ownerReply = typeof req.body?.ownerReply === 'string' ? req.body.ownerReply.trim().slice(0, 500) : undefined;

    if (rawStatus && !ALLOWED_STATUSES.has(rawStatus)) {
      res.status(400).json({ success: false, message: 'Invalid status value.' });
      return;
    }

    if (supabase) {
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (rawStatus) patch.status = rawStatus;
      if (ownerReply !== undefined) patch.owner_reply = ownerReply;

      const { data, error } = await supabase
        .from('user_requests')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();

      if (!error && data) {
        res.json({ success: true, request: mapSupabaseRequest(data) });
        return;
      }
      if (error && !shouldFallbackRequestStore(error)) {
        throw error;
      }
    }

    const updated = updateLocalRequest(id, {
      ...(rawStatus ? { status: rawStatus as 'open' | 'reviewed' | 'resolved' } : {}),
      ...(ownerReply !== undefined ? { ownerReply } : {}),
    });
    if (!updated) {
      res.status(404).json({ success: false, message: 'Request not found.' });
      return;
    }

    res.json({ success: true, request: updated });
  } catch (err) {
    console.error('updateRequestStatus error:', err);
    res.status(500).json({ success: false, message: 'Failed to update request.' });
  }
};
