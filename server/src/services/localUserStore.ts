import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

export interface LocalUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  avatar: string;
  preferences: {
    favoriteGenres: string[];
    preferredTypes: ('movie' | 'series' | 'anime')[];
    preferredLanguages: string[];
  };
}

const DATA_FILE = path.join(process.cwd(), '.data', 'users.json');
const memoryUsers = new Map<string, LocalUserRecord>();
let hydrated = false;

function hydrateFromDisk(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const u of parsed) {
        if (u?.email && u?.passwordHash) {
          memoryUsers.set(String(u.email).toLowerCase(), u);
        }
      }
    }
  } catch {
    // Non-fatal on ephemeral or read-only filesystems
  }
}

function persistToDisk(): void {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(Array.from(memoryUsers.values()), null, 2));
  } catch {
    // Non-fatal on ephemeral filesystems
  }
}

export async function createFallbackUser(
  name: string,
  email: string,
  password: string
): Promise<LocalUserRecord> {
  hydrateFromDisk();
  const normalizedEmail = email.trim().toLowerCase();
  if (memoryUsers.has(normalizedEmail)) {
    throw new Error('EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const record: LocalUserRecord = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role: 'user',
    avatar: '',
    preferences: {
      favoriteGenres: [],
      preferredTypes: ['movie', 'series', 'anime'],
      preferredLanguages: [],
    },
  };

  memoryUsers.set(normalizedEmail, record);
  persistToDisk();
  return record;
}

export async function verifyFallbackUser(
  email: string,
  password: string
): Promise<LocalUserRecord | null> {
  hydrateFromDisk();
  const normalizedEmail = email.trim().toLowerCase();
  let record = memoryUsers.get(normalizedEmail);

  // Auto-provision demo account if needed
  if (!record && normalizedEmail === 'cinephile@watchcompass.com' && password === 'Compass123!') {
    record = await createFallbackUser('Cinephile Demo', normalizedEmail, password);
  }

  if (!record) return null;
  const ok = await bcrypt.compare(password, record.passwordHash);
  return ok ? record : null;
}

export function isNetworkOrDnsError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    typeof err === 'string'
      ? err
      : `${(err as any)?.message || ''} ${(err as any)?.cause?.message || ''} ${(err as any)?.cause?.code || ''} ${(err as any)?.code || ''}`;
  return /fetch failed|enotfound|econnrefused|econnreset|etimedout|network|dns/i.test(msg);
}

// ── Per-User Isolated Fallback Library Store ─────────────────────────────
export interface LocalLibraryRecord {
  _id: string;
  id: string;
  userId: string;
  externalId: string;
  source: string;
  type: string;
  status: string;
  title: string;
  posterPath: string;
  userRating?: number;
  notes: string;
  watchedEpisodes: number[];
  createdAt: string;
  updatedAt: string;
}

const LIBRARY_FILE = path.join(process.cwd(), '.data', 'library.json');
const libraryStore = new Map<string, LocalLibraryRecord[]>();
let libraryHydrated = false;

function hydrateLibrary(): void {
  if (libraryHydrated) return;
  libraryHydrated = true;
  try {
    if (!fs.existsSync(LIBRARY_FILE)) return;
    const raw = fs.readFileSync(LIBRARY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [uid, items] of Object.entries(parsed)) {
        if (Array.isArray(items)) {
          libraryStore.set(uid, items as LocalLibraryRecord[]);
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

function persistLibrary(): void {
  try {
    const dir = path.dirname(LIBRARY_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const obj: Record<string, LocalLibraryRecord[]> = {};
    for (const [uid, items] of libraryStore.entries()) {
      obj[uid] = items;
    }
    fs.writeFileSync(LIBRARY_FILE, JSON.stringify(obj, null, 2));
  } catch {
    // Non-fatal
  }
}

export function getLocalLibrary(userId: string, status?: string, type?: string): LocalLibraryRecord[] {
  hydrateLibrary();
  let items = libraryStore.get(userId) || [];
  if (status) items = items.filter((e) => e.status === status);
  if (type) items = items.filter((e) => e.type === type);
  return items;
}

export function upsertLocalLibrary(
  userId: string,
  payload: { externalId: string; source: string; type: string; status: string; title: string; posterPath?: string }
): LocalLibraryRecord {
  hydrateLibrary();
  const items = [...(libraryStore.get(userId) || [])];
  const now = new Date().toISOString();
  const idx = items.findIndex(
    (e) => e.externalId === String(payload.externalId) && e.source === payload.source
  );
  if (idx >= 0) {
    items[idx] = {
      ...items[idx],
      status: payload.status,
      title: payload.title,
      posterPath: payload.posterPath || items[idx].posterPath,
      updatedAt: now,
    };
    libraryStore.set(userId, items);
    persistLibrary();
    return items[idx];
  }

  const entryId = crypto.randomUUID();
  const created: LocalLibraryRecord = {
    _id: entryId,
    id: entryId,
    userId,
    externalId: String(payload.externalId),
    source: payload.source,
    type: payload.type,
    status: payload.status,
    title: payload.title,
    posterPath: payload.posterPath || '',
    notes: '',
    watchedEpisodes: [],
    createdAt: now,
    updatedAt: now,
  };
  items.unshift(created);
  libraryStore.set(userId, items);
  persistLibrary();
  return created;
}

export function updateLocalLibrary(
  userId: string,
  entryId: string,
  updates: { status?: string; userRating?: number; notes?: string; watchedEpisodes?: number[] }
): LocalLibraryRecord | null {
  hydrateLibrary();
  const items = [...(libraryStore.get(userId) || [])];
  const idx = items.findIndex((e) => e.id === entryId || e._id === entryId || e.externalId === entryId);
  if (idx < 0) return null;
  items[idx] = {
    ...items[idx],
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  libraryStore.set(userId, items);
  persistLibrary();
  return items[idx];
}

export function deleteLocalLibrary(userId: string, entryId: string): boolean {
  hydrateLibrary();
  const items = libraryStore.get(userId) || [];
  const next = items.filter((e) => e.id !== entryId && e._id !== entryId && e.externalId !== entryId);
  if (next.length === items.length) return false;
  libraryStore.set(userId, next);
  persistLibrary();
  return true;
}

export function markLocalEpisode(userId: string, entryId: string, episodeNumber: number): LocalLibraryRecord | null {
  hydrateLibrary();
  const items = [...(libraryStore.get(userId) || [])];
  const idx = items.findIndex((e) => e.id === entryId || e._id === entryId);
  if (idx < 0) return null;
  const eps = [...(items[idx].watchedEpisodes || [])];
  if (!eps.includes(episodeNumber)) eps.push(episodeNumber);
  items[idx] = {
    ...items[idx],
    watchedEpisodes: eps,
    updatedAt: new Date().toISOString(),
  };
  libraryStore.set(userId, items);
  persistLibrary();
  return items[idx];
}

// ── User Requests / Queries / Issues Persistence ────────────
export interface LocalUserRequestRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: 'movie' | 'series' | 'anime' | 'issue' | 'other';
  subject: string;
  languageOrPlatform: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved';
  ownerReply: string;
  createdAt: string;
  updatedAt: string;
}

const REQUESTS_FILE = path.join(process.cwd(), '.data', 'requests.json');
let requestsStore: LocalUserRequestRecord[] = [];
let requestsHydrated = false;

function hydrateRequests(): void {
  if (requestsHydrated) return;
  requestsHydrated = true;
  try {
    if (!fs.existsSync(REQUESTS_FILE)) return;
    const raw = fs.readFileSync(REQUESTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      requestsStore = parsed as LocalUserRequestRecord[];
    }
  } catch {
    // Non-fatal
  }
}

function persistRequests(): void {
  try {
    const dir = path.dirname(REQUESTS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(REQUESTS_FILE, JSON.stringify(requestsStore, null, 2));
  } catch {
    // Non-fatal
  }
}

export function createLocalRequest(payload: {
  userId: string;
  userName: string;
  userEmail: string;
  category: 'movie' | 'series' | 'anime' | 'issue' | 'other';
  subject: string;
  languageOrPlatform?: string;
  details: string;
}): LocalUserRequestRecord {
  hydrateRequests();
  const now = new Date().toISOString();
  const created: LocalUserRequestRecord = {
    id: crypto.randomUUID(),
    userId: payload.userId,
    userName: payload.userName,
    userEmail: payload.userEmail,
    category: payload.category,
    subject: payload.subject,
    languageOrPlatform: payload.languageOrPlatform || '',
    details: payload.details,
    status: 'open',
    ownerReply: '',
    createdAt: now,
    updatedAt: now,
  };
  requestsStore.unshift(created);
  persistRequests();
  return created;
}

export function getLocalRequestsByUser(userId: string): LocalUserRequestRecord[] {
  hydrateRequests();
  return requestsStore.filter((r) => r.userId === userId);
}

export function getAllLocalRequests(): LocalUserRequestRecord[] {
  hydrateRequests();
  return [...requestsStore];
}

export function updateLocalRequest(
  requestId: string,
  updates: { status?: 'open' | 'reviewed' | 'resolved'; ownerReply?: string }
): LocalUserRequestRecord | null {
  hydrateRequests();
  const idx = requestsStore.findIndex((r) => r.id === requestId);
  if (idx < 0) return null;
  requestsStore[idx] = {
    ...requestsStore[idx],
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  persistRequests();
  return requestsStore[idx];
}
