/**
 * useMyList — localStorage-backed "My List" hook.
 * Works without login. Persists across sessions.
 */
import { useState, useEffect, useCallback } from 'react';
import type { NormalizedTitle } from '../types';

const STORAGE_KEY = 'wc_my_list';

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
}

function readList(): MyListItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeList(items: MyListItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // quota exceeded – ignore
  }
}

export function useMyList() {
  const [list, setList] = useState<MyListItem[]>(() => readList());

  // Sync state → storage whenever list changes
  useEffect(() => {
    writeList(list);
  }, [list]);

  // Listen for changes from other tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setList(readList());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const isInList = useCallback(
    (externalId: string) => list.some((item) => item.externalId === externalId),
    [list]
  );

  const getStatus = useCallback(
    (externalId: string): MyListStatus | null =>
      list.find((item) => item.externalId === externalId)?.status ?? null,
    [list]
  );

  const addToList = useCallback((title: NormalizedTitle, status: MyListStatus = 'watching') => {
    setList((prev) => {
      // If already exists, update its status
      if (prev.some((item) => item.externalId === title.externalId)) {
        return prev.map((item) =>
          item.externalId === title.externalId ? { ...item, status } : item
        );
      }
      const newItem: MyListItem = {
        id: title.id,
        externalId: title.externalId,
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
      return [newItem, ...prev];
    });
  }, []);

  const updateStatus = useCallback((externalId: string, status: MyListStatus) => {
    setList((prev) =>
      prev.map((item) => (item.externalId === externalId ? { ...item, status } : item))
    );
  }, []);

  const removeFromList = useCallback((externalId: string) => {
    setList((prev) => prev.filter((item) => item.externalId !== externalId));
  }, []);

  return { list, isInList, getStatus, addToList, updateStatus, removeFromList };
}
