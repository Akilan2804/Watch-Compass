import { Response } from 'express';
import mongoose from 'mongoose';
import LibraryEntry, { ILibraryEntry } from '../models/LibraryEntry';
import { AuthRequest } from '../middleware/auth';
import { supabase } from '../config/supabase';
import {
  isNetworkOrDnsError,
  getLocalLibrary,
  upsertLocalLibrary,
  updateLocalLibrary,
  deleteLocalLibrary,
  markLocalEpisode,
} from '../services/localUserStore';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractExternalId(idParam: string): string {
  return idParam.replace(/^(tmdb-movie-|tmdb-series-|anilist-anime-|curated-\w+-)/, '');
}

function shouldFallbackLibrary(error: any): boolean {
  if (!error) return false;
  const msg = `${error.message || ''} ${error.code || ''}`;
  const fallback =
    isNetworkOrDnsError(error) ||
    /schema cache|row-level security|42501|invalid api key|permission denied/i.test(msg);
  if (fallback) {
    console.warn('⚠️ Supabase library fallback triggered:', error.code || 'ERR', error.message || '');
  }
  return fallback;
}

const mapSupabaseEntry = (row: any) => ({
  _id: row.id,
  id: row.id,
  userId: row.user_id,
  externalId: row.external_id,
  source: row.source,
  type: row.type,
  status: row.status === 'on_hold' ? 'favourite' : row.status,
  title: row.title,
  posterPath: row.poster_path || '',
  userRating: row.user_rating,
  notes: row.notes || '',
  watchedEpisodes: row.watched_episodes || [],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const getLibrary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status, type } = req.query;
    const userId = String((req.user as any).id || (req.user as any)._id);

    if (supabase) {
      let query = supabase
        .from('library_entries')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (status) query = query.eq('status', String(status));
      if (type) query = query.eq('type', String(type));

      const { data, error } = await query;
      if (!error) {
        const mapped = (data || []).map(mapSupabaseEntry);
        if (mapped.length > 0) {
          res.json({ success: true, library: mapped, entries: mapped });
          return;
        }
      }
      if (error && !shouldFallbackLibrary(error)) {
        throw error;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const query: Record<string, unknown> = { userId };
      if (status) query.status = status;
      if (type) query.type = type;

      const entries = await LibraryEntry.find(query).sort({ updatedAt: -1 });
      res.json({ success: true, library: entries, entries });
      return;
    }

    const localEntries = getLocalLibrary(
      userId,
      status ? String(status) : undefined,
      type ? String(type) : undefined
    );
    res.json({ success: true, library: localEntries, entries: localEntries });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch library.' });
  }
};

export const addToLibrary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { externalId, source, type, status, title, posterPath } = req.body;
    const userId = String((req.user as any).id || (req.user as any)._id);

    if (!externalId || !source || !type || !status || !title) {
      res.status(400).json({ success: false, message: 'Missing required fields.' });
      return;
    }

    if (supabase) {
      let { data, error } = await supabase
        .from('library_entries')
        .upsert(
          {
            user_id: userId,
            external_id: String(externalId),
            source,
            type,
            status,
            title,
            poster_path: posterPath || '',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,external_id,source' }
        )
        .select()
        .single();

      // Fallback if Postgres check constraint doesn't include 'favourite' yet
      if (error && status === 'favourite' && /check constraint|status_check|23514/i.test(`${error.message} ${error.code || ''}`)) {
        ({ data, error } = await supabase
          .from('library_entries')
          .upsert(
            {
              user_id: userId,
              external_id: String(externalId),
              source,
              type,
              status: 'on_hold',
              title,
              poster_path: posterPath || '',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,external_id,source' }
          )
          .select()
          .single());
      }

      if (!error && data) {
        res.json({ success: true, message: 'Added to library.', entry: mapSupabaseEntry(data) });
        return;
      }
      if (error && !shouldFallbackLibrary(error)) {
        throw error;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const entry = await LibraryEntry.findOneAndUpdate(
        { userId, externalId, source },
        { userId, externalId, source, type, status, title, posterPath: posterPath || '' },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      res.json({ success: true, message: 'Added to library.', entry });
      return;
    }

    const localEntry = upsertLocalLibrary(userId, {
      externalId: String(externalId),
      source,
      type,
      status,
      title,
      posterPath: posterPath || '',
    });
    res.json({ success: true, message: 'Added to library.', entry: localEntry });
  } catch (err: any) {
    console.error('addToLibrary error:', err);
    res.status(500).json({ success: false, message: err?.message || 'Failed to add to library.' });
  }
};

export const updateLibraryEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const userId = String((req.user as any).id || (req.user as any)._id);
    const updates = req.body as Partial<ILibraryEntry> & { notes?: string };

    if (supabase) {
      const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.userRating !== undefined) payload.user_rating = updates.userRating;
      if (updates.notes !== undefined) payload.notes = updates.notes;
      if (updates.watchedEpisodes !== undefined) payload.watched_episodes = updates.watchedEpisodes;

      const matchCol = UUID_REGEX.test(id) ? 'id' : 'external_id';
      const matchVal = matchCol === 'id' ? id : extractExternalId(id);

      let { data, error } = await supabase
        .from('library_entries')
        .update(payload)
        .eq(matchCol, matchVal)
        .eq('user_id', userId)
        .select()
        .single();

      if (error && updates.status === 'favourite' && /check constraint|status_check|23514/i.test(`${error.message} ${error.code || ''}`)) {
        ({ data, error } = await supabase
          .from('library_entries')
          .update({ ...payload, status: 'on_hold' })
          .eq(matchCol, matchVal)
          .eq('user_id', userId)
          .select()
          .single());
      }

      if (!error && data) {
        res.json({ success: true, entry: mapSupabaseEntry(data) });
        return;
      }
      if (error && error.code !== 'PGRST116' && !shouldFallbackLibrary(error)) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const entry = await LibraryEntry.findOneAndUpdate(
        { _id: id, userId },
        updates,
        { new: true }
      );
      if (!entry) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
      res.json({ success: true, entry });
      return;
    }

    const updated = updateLocalLibrary(userId, id, {
      status: updates.status,
      userRating: updates.userRating ?? undefined,
      notes: updates.notes,
      watchedEpisodes: updates.watchedEpisodes,
    });
    if (!updated) {
      res.status(404).json({ success: false, message: 'Library entry not found.' });
      return;
    }
    res.json({ success: true, entry: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to update library entry.' });
  }
};

export const removeFromLibrary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const userId = String((req.user as any).id || (req.user as any)._id);

    if (supabase) {
      const matchCol = UUID_REGEX.test(id) ? 'id' : 'external_id';
      const matchVal = matchCol === 'id' ? id : extractExternalId(id);

      const { data, error } = await supabase
        .from('library_entries')
        .delete()
        .eq(matchCol, matchVal)
        .eq('user_id', userId)
        .select();

      if (!error && Array.isArray(data) && data.length > 0) {
        res.json({ success: true, message: 'Removed from library.' });
        return;
      }
      if (error && error.code !== 'PGRST116' && !shouldFallbackLibrary(error)) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const deleted = await LibraryEntry.findOneAndDelete({ _id: id, userId });
      if (!deleted) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
      res.json({ success: true, message: 'Removed from library.' });
      return;
    }

    const ok = deleteLocalLibrary(userId, id);
    if (!ok) {
      res.status(404).json({ success: false, message: 'Library entry not found.' });
      return;
    }
    res.json({ success: true, message: 'Removed from library.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to remove from library.' });
  }
};

export const markEpisodeWatched = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const userId = String((req.user as any).id || (req.user as any)._id);
    const { episodeNumber } = req.body;

    if (supabase) {
      const matchCol = UUID_REGEX.test(id) ? 'id' : 'external_id';
      const matchVal = matchCol === 'id' ? id : extractExternalId(id);

      const { data: existing, error: fetchErr } = await supabase
        .from('library_entries')
        .select('*')
        .eq(matchCol, matchVal)
        .eq('user_id', userId)
        .single();

      if (!fetchErr && existing) {
        const episodes: number[] = existing.watched_episodes || [];
        if (!episodes.includes(episodeNumber)) {
          episodes.push(episodeNumber);
        }

        const { data: updated, error: updateErr } = await supabase
          .from('library_entries')
          .update({ watched_episodes: episodes, updated_at: new Date().toISOString() })
          .eq(matchCol, matchVal)
          .eq('user_id', userId)
          .select()
          .single();

        if (!updateErr && updated) {
          res.json({ success: true, entry: mapSupabaseEntry(updated) });
          return;
        }
      }
      if (fetchErr && !shouldFallbackLibrary(fetchErr)) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
    }

    if (mongoose.connection.readyState === 1) {
      const entry = await LibraryEntry.findOne({ _id: id, userId });
      if (!entry) {
        res.status(404).json({ success: false, message: 'Library entry not found.' });
        return;
      }
      if (!entry.watchedEpisodes.includes(episodeNumber)) {
        entry.watchedEpisodes.push(episodeNumber);
        await entry.save();
      }
      res.json({ success: true, entry });
      return;
    }

    const updated = markLocalEpisode(userId, id, Number(episodeNumber));
    if (!updated) {
      res.status(404).json({ success: false, message: 'Library entry not found.' });
      return;
    }
    res.json({ success: true, entry: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to mark episode.' });
  }
};
