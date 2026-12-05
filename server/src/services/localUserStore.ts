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
