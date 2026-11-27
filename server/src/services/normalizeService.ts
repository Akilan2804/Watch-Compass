import { config } from '../config';
import type { CuratedTitle } from './curatedCatalog';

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
  rating: number; // 0–10 scale
  voteCount: number;
  genres: string[];
  year: number | null;
  language: string;
  status: string;
  streamingSources?: StreamingSource[];
  trailerKey?: string;
  runtime?: string;
  tagline?: string;
}

const extractProviders = (item: Record<string, unknown>): StreamingSource[] => {
  const wp = item['watch/providers'] as Record<string, any> | undefined;
  const usOrIn = wp?.results?.US || wp?.results?.IN || Object.values(wp?.results || {})[0];
  if (!usOrIn) return [];

  const sources: StreamingSource[] = [];
  if (Array.isArray(usOrIn.flatrate)) {
    usOrIn.flatrate.forEach((p: any) => {
      sources.push({
        name: p.provider_name,
        logoUrl: p.logo_path ? `${config.tmdb.imageBaseUrl}/w92${p.logo_path}` : '',
        streamUrl: usOrIn.link || 'https://www.themoviedb.org',
        type: 'flatrate',
      });
    });
  }
  if (Array.isArray(usOrIn.rent)) {
    usOrIn.rent.forEach((p: any) => {
      if (!sources.some(s => s.name === p.provider_name)) {
        sources.push({
          name: p.provider_name,
          logoUrl: p.logo_path ? `${config.tmdb.imageBaseUrl}/w92${p.logo_path}` : '',
          streamUrl: usOrIn.link || 'https://www.themoviedb.org',
          type: 'rent',
        });
      }
    });
  }
  return sources;
};

const extractTrailerKey = (item: Record<string, unknown>): string | undefined => {
  const vids = (item.videos as any)?.results;
  if (!Array.isArray(vids)) return undefined;
  const t = vids.find((v: any) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));
  return t ? t.key : undefined;
};

export const normalizeTMDBMovie = (item: Record<string, unknown>): NormalizedTitle => {
  const poster = (item.poster_path as string) || (item.backdrop_path as string) || '';
  return {
    id: `tmdb-movie-${item.id}`,
    externalId: String(item.id),
    source: 'tmdb',
    type: 'movie',
    title: (item.title as string) || (item.original_title as string) || '',
    originalTitle: (item.original_title as string) || '',
    overview: (item.overview as string) || '',
    posterPath: poster
      ? (poster.startsWith('http') ? poster : `${config.tmdb.imageBaseUrl}/w500${poster}`)
      : '',
    backdropPath: item.backdrop_path
      ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w1280${item.backdrop_path}`)
      : '',
    rating: Math.round(((item.vote_average as number) || 0) * 10) / 10,
    voteCount: (item.vote_count as number) || 0,
    genres: ((item.genres as Array<{ name: string }>) || []).map((g) => g.name),
    year: item.release_date ? new Date(item.release_date as string).getFullYear() : null,
    language: (item.original_language as string) || '',
    status: (item.status as string) || '',
    streamingSources: extractProviders(item),
    trailerKey: extractTrailerKey(item),
    runtime: item.runtime ? `${item.runtime} mins` : undefined,
    tagline: (item.tagline as string) || undefined,
  };
};

export const normalizeTMDBTV = (item: Record<string, unknown>): NormalizedTitle => {
  const poster = (item.poster_path as string) || (item.backdrop_path as string) || '';
  return {
    id: `tmdb-series-${item.id}`,
    externalId: String(item.id),
    source: 'tmdb',
    type: 'series',
    title: (item.name as string) || (item.original_name as string) || '',
    originalTitle: (item.original_name as string) || '',
    overview: (item.overview as string) || '',
    posterPath: poster
      ? (poster.startsWith('http') ? poster : `${config.tmdb.imageBaseUrl}/w500${poster}`)
      : '',
    backdropPath: item.backdrop_path
      ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w1280${item.backdrop_path}`)
      : '',
    rating: Math.round(((item.vote_average as number) || 0) * 10) / 10,
    voteCount: (item.vote_count as number) || 0,
    genres: ((item.genres as Array<{ name: string }>) || []).map((g) => g.name),
    year: item.first_air_date ? new Date(item.first_air_date as string).getFullYear() : null,
    language: (item.original_language as string) || '',
    status: (item.status as string) || '',
    streamingSources: extractProviders(item),
    trailerKey: extractTrailerKey(item),
    runtime: item.number_of_episodes ? `${item.number_of_episodes} Episodes` : undefined,
    tagline: (item.tagline as string) || undefined,
  };
};

export const normalizeAnilist = (item: Record<string, unknown>): NormalizedTitle => {
  const title = item.title as { romaji?: string; english?: string; native?: string };
  const coverImage = item.coverImage as { large?: string; medium?: string };
  const startDate = item.startDate as { year?: number } | null;

  // AniList score is 0–100, normalize to 0–10
  const rawScore = (item.averageScore as number) || 0;
  const normalizedRating = Math.round((rawScore / 10) * 10) / 10;

  return {
    id: `anilist-anime-${item.id}`,
    externalId: String(item.id),
    source: 'anilist',
    type: 'anime',
    title: title?.english || title?.romaji || '',
    originalTitle: title?.native || title?.romaji || '',
    overview: (item.description as string) || '',
    posterPath: coverImage?.large || coverImage?.medium || '',
    backdropPath: (item.bannerImage as string) || '',
    rating: normalizedRating,
    voteCount: (item.popularity as number) || 0,
    genres: (item.genres as string[]) || [],
    year: startDate?.year || null,
    language: 'ja',
    status: (item.status as string) || '',
    streamingSources: [
      { name: 'Crunchyroll', logoUrl: 'https://image.tmdb.org/t/p/w92/mXeC4TrcgdjvPgae1FUI3JyBmWH.jpg', streamUrl: 'https://www.crunchyroll.com', type: 'flatrate' },
    ],
  };
};

// TMDB Genre IDs to English name mapping
const TMDB_GENRE_ID_TO_NAME: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Science Fiction',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
};

// Normalize search multi-result from TMDB
export const normalizeTMDBSearchResult = (item: Record<string, unknown>): NormalizedTitle | null => {
  const isTv = item.media_type === 'tv' || Boolean(item.first_air_date && !item.release_date);
  const isMovie = item.media_type === 'movie' || Boolean(item.release_date);

  let genres: string[] = [];
  if (Array.isArray(item.genres)) {
    genres = item.genres.map((g: any) => (typeof g === 'string' ? g : g.name)).filter(Boolean);
  } else if (Array.isArray(item.genre_ids)) {
    genres = item.genre_ids.map((id: any) => TMDB_GENRE_ID_TO_NAME[Number(id)]).filter(Boolean);
  }

  const rawSources = item.streamingSources as StreamingSource[] | undefined;
  const providers = (rawSources && rawSources.length > 0) ? rawSources : extractProviders(item);
  const trailerKey = extractTrailerKey(item) || (item.trailerKey as string | undefined);

  if (isMovie || (!isTv && item.title)) {
    return {
      id: `tmdb-movie-${item.id}`,
      externalId: String(item.id),
      source: 'tmdb',
      type: 'movie',
      title: (item.title as string) || (item.original_title as string) || '',
      originalTitle: (item.original_title as string) || '',
      overview: (item.overview as string) || '',
      posterPath: item.poster_path
        ? (String(item.poster_path).startsWith('http') ? String(item.poster_path) : `${config.tmdb.imageBaseUrl}/w500${item.poster_path}`)
        : (item.backdrop_path ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w500${item.backdrop_path}`) : ''),
      backdropPath: item.backdrop_path
        ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w1280${item.backdrop_path}`)
        : '',
      rating: Math.round(((item.vote_average as number) || 0) * 10) / 10,
      voteCount: (item.vote_count as number) || 0,
      genres,
      year: item.release_date ? new Date(item.release_date as string).getFullYear() : null,
      language: (item.original_language as string) || '',
      status: '',
      streamingSources: providers,
      trailerKey,
    };
  }

  if (isTv || item.name) {
    return {
      id: `tmdb-series-${item.id}`,
      externalId: String(item.id),
      source: 'tmdb',
      type: 'series',
      title: (item.name as string) || (item.original_name as string) || '',
      originalTitle: (item.original_name as string) || '',
      overview: (item.overview as string) || '',
      posterPath: item.poster_path
        ? (String(item.poster_path).startsWith('http') ? String(item.poster_path) : `${config.tmdb.imageBaseUrl}/w500${item.poster_path}`)
        : (item.backdrop_path ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w500${item.backdrop_path}`) : ''),
      backdropPath: item.backdrop_path
        ? (String(item.backdrop_path).startsWith('http') ? String(item.backdrop_path) : `${config.tmdb.imageBaseUrl}/w1280${item.backdrop_path}`)
        : '',
      rating: Math.round(((item.vote_average as number) || 0) * 10) / 10,
      voteCount: (item.vote_count as number) || 0,
      genres,
      year: item.first_air_date ? new Date(item.first_air_date as string).getFullYear() : null,
      language: (item.original_language as string) || '',
      status: '',
      streamingSources: providers,
      trailerKey,
    };
  }
  return null;
};

export const normalizeCurated = (item: CuratedTitle): NormalizedTitle => ({
  id: item.id,
  externalId: item.externalId,
  source: item.source,
  type: item.type,
  title: item.title,
  originalTitle: item.originalTitle,
  overview: item.overview,
  posterPath: item.posterPath,
  backdropPath: item.backdropPath,
  rating: item.rating,
  voteCount: item.voteCount,
  genres: item.genres,
  year: item.year,
  language: item.language,
  status: item.status,
  streamingSources: item.streamingSources,
  trailerKey: item.trailerKey,
  runtime: item.runtime,
  tagline: item.tagline,
});
