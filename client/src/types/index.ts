export interface StreamingSource {
  name: string;
  logoUrl?: string;
  streamUrl?: string;
  type?: 'flatrate' | 'rent' | 'buy';
}

export interface NormalizedTitle {
  id: string;
  externalId: string;
  source: 'tmdb' | 'anilist' | 'curated';
  type: 'movie' | 'series' | 'anime';
  title: string;
  originalTitle: string;
  overview: string;
  posterPath: string;
  backdropPath: string;
  rating: number;
  voteCount: number;
  genres: string[];
  year: number | null;
  language: string;
  status: string;
  streamingSources?: StreamingSource[];
  trailerKey?: string;
  runtime?: string;
  cast?: Array<{ name: string; character: string; profilePath?: string }>;
}

export const STREAMING_PROVIDERS = [
  { id: '', label: 'All Platforms', icon: '🌐' },
  { id: 'netflix', label: 'Netflix', icon: '🔴' },
  { id: 'prime', label: 'Prime Video', icon: '🔵' },
  { id: 'disney', label: 'Disney+', icon: '✨' },
  { id: 'apple', label: 'Apple TV', icon: '🍏' },
  { id: 'crunchyroll', label: 'Crunchyroll', icon: '🟠' },
  { id: 'max', label: 'HBO Max', icon: '🟣' },
  { id: 'paramount', label: 'Paramount+', icon: '🏔️' },
  { id: 'zee5', label: 'ZEE5', icon: '🟪' },
  { id: 'sonyliv', label: 'SonyLIV', icon: '🟨' },
];

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatar: string;
  preferences: UserPreferences;
}

export interface UserPreferences {
  type: 'movie' | 'series' | 'anime' | '';
  genres: string[];
  minRating: number;
  languages: string[];
  runtime: 'short' | 'medium' | 'long' | '';
  sort: 'rating' | 'popularity' | 'release_date';
}

export interface LibraryEntry {
  _id: string;
  userId: string;
  externalId: string;
  source: 'tmdb' | 'anilist';
  type: 'movie' | 'series' | 'anime';
  status: 'plan_to_watch' | 'watching' | 'completed' | 'dropped' | 'favourite';
  watchedEpisodes: number[];
  userRating: number | null;
  title: string;
  posterPath: string;
  addedAt: string;
  updatedAt: string;
}

export interface Genre {
  id: number;
  name: string;
}

export type MediaType = 'movie' | 'series' | 'anime';
export type LibraryStatus = 'plan_to_watch' | 'watching' | 'completed' | 'dropped' | 'favourite';

export interface Mood {
  key: string;
  label: string;
  emoji: string;
  description: string;
}

export const MOODS: Mood[] = [
  { key: 'dark_thriller', label: 'Dark Thriller', emoji: '🔪', description: 'Suspense & mystery' },
  { key: 'feel_good', label: 'Feel Good', emoji: '☀️', description: 'Heartwarming & light' },
  { key: 'mind_bending', label: 'Mind Bending', emoji: '🧠', description: 'Twists & sci-fi' },
  { key: 'short_funny', label: 'Short & Funny', emoji: '😂', description: 'Quick comedies' },
  { key: 'action_packed', label: 'Action Packed', emoji: '💥', description: 'Adrenaline rush' },
  { key: 'heartwarming', label: 'Heartwarming', emoji: '💛', description: 'Drama & romance' },
  { key: 'scary', label: 'Scary', emoji: '👻', description: 'Horror & terror' },
  { key: 'epic_fantasy', label: 'Epic Fantasy', emoji: '🐉', description: 'Grand adventures' },
];

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'ta', name: 'Tamil' },
  { code: 'hi', name: 'Hindi' },
  { code: 'te', name: 'Telugu' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'kn', name: 'Kannada' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'fr', name: 'French' },
  { code: 'es', name: 'Spanish' },
];
