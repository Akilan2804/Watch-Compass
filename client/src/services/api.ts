import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const AUTH_TOKEN_KEY = 'wc_auth_token';

export function getStoredAuthToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 60000,
});

// Send Bearer token on every request so auth + library work even when third-party cookies are blocked on mobile/cross-origin browsers
api.interceptors.request.use((reqConfig) => {
  const token = getStoredAuthToken();
  if (token) {
    reqConfig.headers = reqConfig.headers ?? {};
    if (!reqConfig.headers.Authorization) {
      reqConfig.headers.Authorization = `Bearer ${token}`;
    }
  }
  return reqConfig;
});

// Auto-retry idempotent GET requests once on transient network / Render cold-start 502-504 errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const reqConfig = error?.config as (typeof error.config & { _retried?: boolean }) | undefined;
    const method = reqConfig?.method?.toLowerCase();
    const status = error?.response?.status;
    const isTransient = !error?.response || (typeof status === 'number' && status >= 502 && status <= 504);

    if (reqConfig && method === 'get' && !reqConfig._retried && isTransient) {
      reqConfig._retried = true;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return api(reqConfig);
    }
    return Promise.reject(error);
  }
);

// ──────────────────────────────────────────────────────────
// Auth
// ──────────────────────────────────────────────────────────
export const authAPI = {
  register: (data: { name: string; email: string; password: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  getMe: () => api.get('/auth/me'),
};

// ──────────────────────────────────────────────────────────
// Titles
// ──────────────────────────────────────────────────────────
export const titlesAPI = {
  search: (q: string, page = 1, type?: string) =>
    api.get('/titles/search', { params: { q, page, type } }),
  trending: (window: 'day' | 'week' = 'week') =>
    api.get('/titles/trending', { params: { window } }),
  topRated: (page = 1) =>
    api.get('/titles/top-rated', { params: { page } }),
  seasonal: () =>
    api.get('/titles/seasonal'),
  detail: (source: string, id: string, type?: string) =>
    api.get(`/titles/${source}/${id}`, { params: { type } }),
  genres: () =>
    api.get('/titles/genres'),
  premieres: (page = 1) =>
    api.get('/titles/premieres', { params: { page } }),
  trendingDaily: (genre = '28', language = 'all', lang = 'en-US') =>
    api.get('/titles/trending-daily', { params: { genre, language, lang } }),
};

// ──────────────────────────────────────────────────────────
// Finder (Preference-Based)
// ──────────────────────────────────────────────────────────
export interface FinderParams {
  type?: string;
  genre?: string;
  minRating?: number;
  lang?: string;
  yearFrom?: string;
  yearTo?: string;
  runtime?: string;
  sort?: string;
  provider?: string;
  page?: number;
  batchSize?: number;
}

export const finderAPI = {
  find: (params: FinderParams) =>
    api.get('/finder', { params }),
  universe: (params: { industry?: string; era?: string; batch?: 1 | 2 | 3 | 4 } = {}) =>
    api.get('/finder/universe', {
      params: {
        industry: params.industry || 'all',
        era: params.era || 'all',
        batch: params.batch || 1,
      },
    }),
};

// ──────────────────────────────────────────────────────────
// Discover / Mood
// ──────────────────────────────────────────────────────────
export const discoverAPI = {
  mood: (mood: string, page = 1) =>
    api.get('/discover/mood', { params: { mood, page } }),
  searchPeople: (q: string, page = 1) =>
    api.get('/discover/people/search', { params: { q, page } }),
  personDetail: (id: string) =>
    api.get(`/discover/people/${id}`),
};

// ──────────────────────────────────────────────────────────
// Library
// ──────────────────────────────────────────────────────────
export const libraryAPI = {
  getAll: (params?: { status?: string; type?: string }) =>
    api.get('/library', { params }),
  add: (data: {
    externalId: string;
    source: string;
    type: string;
    status: string;
    title: string;
    posterPath?: string;
  }) => api.post('/library', data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/library/${id}`, data),
  remove: (id: string) =>
    api.delete(`/library/${id}`),
  markEpisode: (id: string, episodeNumber: number) =>
    api.post(`/library/${id}/episodes`, { episodeNumber }),
};

// ──────────────────────────────────────────────────────────
// Requests / Queries / Issues
// ──────────────────────────────────────────────────────────
export const requestsAPI = {
  getAll: (scope?: 'mine' | 'all') =>
    api.get('/requests', { params: scope === 'all' ? { scope: 'all' } : undefined }),
  submit: (data: {
    category: 'movie' | 'series' | 'anime' | 'issue' | 'other';
    subject: string;
    languageOrPlatform?: string;
    details: string;
  }) => api.post('/requests', data),
  updateStatus: (id: string, data: { status?: 'open' | 'reviewed' | 'resolved'; ownerReply?: string }) =>
    api.patch(`/requests/${id}`, data),
};

export default api;
