/**
 * useMyList — Account-isolated "My List" hook.
 * Strictly scopes localStorage per authenticated user (email/id) and syncs
 * within the same tab + across tabs, plus syncs with backend /api/library when logged in.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { libraryAPI } from '../services/api';
import { useAuth } from './useAuth';
import type { NormalizedTitle } from '../types';

const LEGACY_SHARED_KEY = 'wc_my_list';
const SYNC_EVENT = 'wc_mylist_changed';

export type MyListStatus = 'plan_to_watch' | 'watching' | 'completed' | 'favourite';

export interface MyListItem {
  id: string;
  externalId: string;
  source: string;
  type: 'movie' | 'series' | 'anime';
  title: string;
  posterPath: string;
  rating: number;
  year: number | null;
  genres: string[];
  status: MyListStatus;
  addedAt: string;
  syncedToCloud?: boolean;
}

function getStorageKey(user: { id?: string; email?: string } | null): string {
  if (!user) return 'wc_my_list_guest';
  const ident = user.email?.trim().toLowerCase() || user.id || 'guest';
  return `wc_my_list_${ident}`;
}

function readList(key: string): MyListItem[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, items: MyListItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: key }));
  } catch {
    // quota exceeded – ignore
  }
}

const activeSyncMap = new Map<string, Promise<void>>();

/**
 * Synchronize per-user localStorage with /api/library (downloads cloud items
 * and pushes any unsynced local additions up to Supabase). Deduplicated per account key.
 */
export async function syncUserLibrary(user: { id?: string; email?: string } | null): Promise<void> {
  if (!user) return;
  const storageKey = getStorageKey(user);
  const existing = activeSyncMap.get(storageKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await libraryAPI.getAll();
      const remoteEntries: any[] = res.data?.entries || [];
      const remoteExtIds = new Set(remoteEntries.map((e) => String(e.externalId)));

      const currentLocal = readList(storageKey);
      const localByExtId = new Map<string, MyListItem>();
      for (const item of currentLocal) {
        localByExtId.set(String(item.externalId), item);
      }

      const mergedMap = new Map<string, MyListItem>();
      const unsyncedToPush: MyListItem[] = [];

      for (const item of currentLocal) {
        const extId = String(item.externalId);
        if (!remoteExtIds.has(extId) && !item.syncedToCloud) {
          mergedMap.set(extId, item);
          unsyncedToPush.push(item);
        }
      }

      for (const e of remoteEntries) {
        const extId = String(e.externalId);
        const localMatch = localByExtId.get(extId);
        const rawStatus = String(e.status || 'watching');
        const status: MyListStatus =
          rawStatus === 'completed' || rawStatus === 'favourite' || rawStatus === 'watching'
            ? rawStatus
            : 'watching';
        mergedMap.set(extId, {
          id: String(e._id || e.id || localMatch?.id || `${e.source}-${extId}`),
          externalId: extId,
          source: String(e.source || localMatch?.source || 'tmdb'),
          type: (e.type as MyListItem['type']) || localMatch?.type || 'movie',
          title: String(e.title || localMatch?.title || ''),
          posterPath: String(e.posterPath || localMatch?.posterPath || ''),
          rating: localMatch?.rating || Number(e.userRating) || 0,
          year: localMatch?.year ?? null,
          genres: localMatch?.genres || [],
          status,
          addedAt: e.createdAt || localMatch?.addedAt || new Date().toISOString(),
          syncedToCloud: true,
        });
      }

      const merged = Array.from(mergedMap.values());
      writeList(storageKey, merged);

      for (const item of unsyncedToPush) {
        try {
          const addRes = await libraryAPI.add({
            externalId: String(item.externalId),
            source: item.source,
            type: item.type,
            status: item.status === 'plan_to_watch' ? 'watching' : item.status,
            title: item.title,
            posterPath: item.posterPath,
          });
          const dbId = addRes.data?.entry?.id || addRes.data?.entry?._id;
          const latest = readList(storageKey).map((entry) =>
            entry.externalId === String(item.externalId)
              ? { ...entry, id: dbId ? String(dbId) : entry.id, syncedToCloud: true }
              : entry
          );
          writeList(storageKey, latest);
        } catch {
          // Keep unsynced local item so future retry can backfill it
        }
      }
    } catch {
      // Offline or backend unavailable — isolated per-user localStorage still active
    } finally {
      activeSyncMap.delete(storageKey);
    }
  })();

  activeSyncMap.set(storageKey, task);
  return task;
}

export function useMyList() {
  const { user } = useAuth();
  const storageKey = getStorageKey(user);
  const storageKeyRef = useRef(storageKey);

  useEffect(() => {
    storageKeyRef.current = storageKey;
  }, [storageKey]);

  const [listState, setListState] = useState<{ key: string; items: MyListItem[] }>(() => ({
    key: storageKey,
    items: readList(storageKey),
  }));
  const list = listState.key === storageKey ? listState.items : readList(storageKey);

  // Clear legacy un-scoped shared key once so old items never leak between accounts
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_SHARED_KEY);
    } catch {}
  }, []);

  // Fetch & merge user's cloud library on login / account switch, and push any local-only items up to cloud
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    syncUserLibrary(user).then(() => {
      if (!cancelled) {
        setListState({ key: storageKey, items: readList(storageKey) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, user]);

  // Listen for changes from other components in the same tab AND other tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setListState({ key: storageKey, items: readList(storageKey) });
      }
    };
    const onLocalSync = (e: Event) => {
      const detailKey = (e as CustomEvent<string>).detail;
      if (detailKey === storageKey) {
        setListState({ key: storageKey, items: readList(storageKey) });
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(SYNC_EVENT, onLocalSync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SYNC_EVENT, onLocalSync);
    };
  }, [storageKey]);

  const isInList = useCallback(
    (externalId: string) => list.some((item) => item.externalId === String(externalId)),
    [list]
  );

  const getStatus = useCallback(
    (externalId: string): MyListStatus | null =>
      list.find((item) => item.externalId === String(externalId))?.status ?? null,
    [list]
  );

  const addToList = useCallback(
    (title: NormalizedTitle, status: MyListStatus = 'watching') => {
      const key = storageKeyRef.current;
      const current = readList(key);
      const extId = String(title.externalId);
      let next: MyListItem[];
      if (current.some((item) => item.externalId === extId)) {
        next = current.map((item) => (item.externalId === extId ? { ...item, status } : item));
      } else {
        const newItem: MyListItem = {
          id: title.id,
          externalId: extId,
          source: title.source,
          type: title.type,
          title: title.title,
          posterPath: title.posterPath,
          rating: title.rating,
          year: title.year,
          genres: title.genres,
          status,
          addedAt: new Date().toISOString(),
        };
        next = [newItem, ...current];
      }
      writeList(key, next);
      setListState({ key, items: next });

      if (user) {
        libraryAPI
          .add({
            externalId: extId,
            source: title.source,
            type: title.type,
            status,
            title: title.title,
            posterPath: title.posterPath,
          })
          .then((res) => {
            const dbId = res.data?.entry?.id || res.data?.entry?._id;
            const latest = readList(key).map((item) =>
              item.externalId === extId
                ? { ...item, id: dbId ? String(dbId) : item.id, syncedToCloud: true }
                : item
            );
            writeList(key, latest);
            setListState({ key, items: latest });
          })
          .catch(() => {});
      }
    },
    [user]
  );

  const updateStatus = useCallback(
    (externalId: string, status: MyListStatus) => {
      const key = storageKeyRef.current;
      const extId = String(externalId);
      const current = readList(key);
      const target = current.find((item) => item.externalId === extId);
      const next = current.map((item) => (item.externalId === extId ? { ...item, status } : item));
      writeList(key, next);
      setListState({ key, items: next });

      if (user) {
        libraryAPI.update(target?.id || extId, { status }).catch(() => {});
      }
    },
    [user]
  );

  const removeFromList = useCallback(
    (externalId: string) => {
      const key = storageKeyRef.current;
      const extId = String(externalId);
      const current = readList(key);
      const target = current.find((item) => item.externalId === extId);
      const next = current.filter((item) => item.externalId !== extId);
      writeList(key, next);
      setListState({ key, items: next });

      if (user) {
        libraryAPI.remove(target?.id || extId).catch(() => {});
      }
    },
    [user]
  );

  return { list, isInList, getStatus, addToList, updateStatus, removeFromList };
}
