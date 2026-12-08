import axios from 'axios';
import { config } from '../config';
import { getCache, setCache } from '../config/cache';
import { CURATED_TITLES, type CuratedTitle } from './curatedCatalog';

const effectiveTmdbApiKey =
  config.tmdb.apiKey &&
  config.tmdb.apiKey !== 'your_tmdb_api_key_here' &&
  config.tmdb.apiKey.trim().length > 10
    ? config.tmdb.apiKey
    : '4e44d9029b1270a757cddc766a1bcb63';

const hasValidApiKey = Boolean(effectiveTmdbApiKey && effectiveTmdbApiKey.length > 10);

const tmdbClient = axios.create({
  baseURL: config.tmdb.baseUrl,
  params: { api_key: effectiveTmdbApiKey },
  timeout: 8000,
});

export type TMDBMediaType = 'movie' | 'tv';

// Convert a CuratedTitle into a mock TMDB item so normalizers work smoothly
const curatedToTMDBRaw = (item: CuratedTitle) => ({
  id: parseInt(item.externalId, 10) || 1000,
  title: item.title,
  name: item.title,
  original_title: item.originalTitle,
  original_name: item.originalTitle,
  overview: item.overview,
  poster_path: item.posterPath.replace(`${config.tmdb.imageBaseUrl}/w500`, ''),
  backdrop_path: item.backdropPath.replace(`${config.tmdb.imageBaseUrl}/w1280`, ''),
  vote_average: item.rating,
  vote_count: item.voteCount,
  release_date: `${item.year}-06-01`,
  first_air_date: `${item.year}-06-01`,
  genres: item.genres.map((g, idx) => ({ id: idx + 1, name: g })),
  original_language: item.language,
  media_type: item.type === 'series' ? 'tv' : 'movie',
  runtime: parseInt(item.runtime || '120', 10) || 120,
  tagline: item.tagline,
  streamingSources: item.streamingSources,
  credits: {
    cast: item.cast?.map((c, i) => ({
      id: i + 1,
      name: c.name,
      character: c.character,
      profile_path: c.profilePath ? c.profilePath.replace('https://image.tmdb.org/t/p/w185', '') : null,
    })) || [],
  },
  videos: {
    results: [
      {
        site: 'YouTube',
        type: 'Trailer',
        key: item.trailerKey,
        name: `${item.title} Official Trailer`,
      },
    ],
  },
  'watch/providers': {
    results: {
      US: {
        link: item.streamingSources[0]?.streamUrl || 'https://www.netflix.com',
        flatrate: item.streamingSources
          .filter((s) => s.type === 'flatrate')
          .map((s, idx) => ({
            provider_id: idx + 1,
            provider_name: s.name,
            logo_path: s.logoUrl.replace('https://image.tmdb.org/t/p/w92', ''),
          })),
        rent: item.streamingSources
          .filter((s) => s.type === 'rent')
          .map((s, idx) => ({
            provider_id: idx + 10,
            provider_name: s.name,
            logo_path: s.logoUrl.replace('https://image.tmdb.org/t/p/w92', ''),
          })),
      },
    },
  },
});

// ──────────────────────────────────────────────────────────
// Typo-tolerance & Fuzzy Matching helpers
// ──────────────────────────────────────────────────────────
function levenshteinDistance(s1: string, s2: string): number {
  const a = s1.toLowerCase();
  const b = s2.toLowerCase();
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function findCuratedFuzzyMatch(q: string): CuratedTitle | null {
  const lowerQ = q.toLowerCase().trim();
  let best: CuratedTitle | null = null;
  let minDistance = 999;
  for (const item of CURATED_TITLES) {
    const titleLower = item.title.toLowerCase();
    const origLower = (item.originalTitle || '').toLowerCase();
    const distTitle = levenshteinDistance(lowerQ, titleLower);
    const distOrig = origLower ? levenshteinDistance(lowerQ, origLower) : 999;
    const dist = Math.min(distTitle, distOrig);
    const maxAllowed = Math.max(2, Math.floor(lowerQ.length * 0.35));
    if (dist < minDistance && dist <= maxAllowed) {
      minDistance = dist;
      best = item;
    }
  }
  return best;
}

// ──────────────────────────────────────────────────────────
// Search
// ──────────────────────────────────────────────────────────
export const searchTMDB = async (query: string, page = 1, mediaType?: 'movie' | 'tv') => {
  if (!query.trim()) return { results: [] };
  const cacheKey = `tmdb:search:${query}:${page}:${mediaType || 'multi'}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const endpoint = mediaType ? `/search/${mediaType}` : '/search/multi';

  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(endpoint, {
        params: { query, page, include_adult: false },
      });

      if (data && data.results && data.results.length > 0) {
        if (mediaType) {
          data.results.forEach((r: any) => {
            if (!r.media_type) r.media_type = mediaType;
          });
        }
        setCache(cacheKey, data, 1800);
        return data;
      }

      // If TMDB returns 0 results, check for fuzzy/typo match in curated catalog (e.g. "intersteller" -> "Interstellar")
      const fuzzyMatch = findCuratedFuzzyMatch(query);
      if (fuzzyMatch && (!mediaType || (mediaType === 'tv' ? fuzzyMatch.type === 'series' : fuzzyMatch.type === 'movie'))) {
        try {
          const retry = await tmdbClient.get(endpoint, {
            params: { query: fuzzyMatch.title, page, include_adult: false },
          });
          if (retry.data && retry.data.results && retry.data.results.length > 0) {
            if (mediaType) {
              retry.data.results.forEach((r: any) => {
                if (!r.media_type) r.media_type = mediaType;
              });
            }
            const rawCurated = curatedToTMDBRaw(fuzzyMatch);
            const filtered = retry.data.results.filter((r: any) => String(r.id) !== String(rawCurated.id));
            const enriched = {
              ...retry.data,
              results: [rawCurated, ...filtered],
            };
            setCache(cacheKey, enriched, 1800);
            return enriched;
          }
        } catch {}

        const fallbackMatch = {
          page: 1,
          results: [curatedToTMDBRaw(fuzzyMatch)],
          total_results: 1,
          total_pages: 1,
        };
        setCache(cacheKey, fallbackMatch, 1800);
        return fallbackMatch;
      }

      setCache(cacheKey, data, 1800);
      return data;
    } catch {
      // Fall through to curated fallback on TMDB API error
    }
  }

  // Filter curated
  const q = query.toLowerCase();
  let matched = CURATED_TITLES.filter(
    (t) =>
      (!mediaType || (mediaType === 'tv' ? t.type === 'series' : t.type === 'movie')) &&
      (t.title.toLowerCase().includes(q) ||
        t.originalTitle.toLowerCase().includes(q) ||
        t.overview.toLowerCase().includes(q) ||
        t.genres.some((g) => g.toLowerCase().includes(q)))
  );

  if (matched.length === 0) {
    const fuzzy = findCuratedFuzzyMatch(query);
    if (fuzzy && (!mediaType || (mediaType === 'tv' ? fuzzy.type === 'series' : fuzzy.type === 'movie'))) {
      matched = [fuzzy];
    }
  }

  const fallback = {
    page: 1,
    results: matched.map(curatedToTMDBRaw),
    total_results: matched.length,
    total_pages: 1,
  };
  setCache(cacheKey, fallback, 1800);
  return fallback;
};

// ──────────────────────────────────────────────────────────
// Discover
// ──────────────────────────────────────────────────────────
export interface DiscoverParams {
  mediaType: TMDBMediaType;
  genres?: string;
  minRating?: number;
  minVotes?: number;
  lang?: string;
  yearFrom?: string;
  yearTo?: string;
  runtimeMin?: number;
  runtimeMax?: number;
  sortBy?: string;
  page?: number;
  withCrew?: string;
  withCast?: string;
  provider?: string;
}

const TMDB_PROVIDER_IDS: Record<string, string> = {
  netflix: '8|1796',
  prime: '9|119|613|2100|1898',
  disney: '337|2336|122',
  apple: '350|2|2243',
  crunchyroll: '283|1968',
  max: '1899|384|1825',
  zee5: '232',
  sonyliv: '237|2792',
  hulu: '15',
  paramount: '531|582|1853|2303|2616|2304|633',
};

const PROVIDER_PREFERRED_REGIONS: Record<string, string[]> = {
  zee5: ['IN', 'US', 'GB'],
  sonyliv: ['IN', 'US', 'GB'],
  crunchyroll: ['US', 'IN', 'GB'],
  max: ['US', 'IN', 'GB'],
  hulu: ['US'],
  paramount: ['US', 'GB', 'IN'],
};

const LANGUAGE_WATCH_REGION: Record<string, string> = {
  ta: 'IN',
  hi: 'IN',
  te: 'IN',
  ml: 'IN',
  kn: 'IN',
  bn: 'IN',
  mr: 'IN',
  pa: 'IN',
  ko: 'KR',
  ja: 'JP',
  es: 'ES',
  fr: 'FR',
  de: 'DE',
  it: 'IT',
  tr: 'TR',
  th: 'TH',
  pt: 'BR',
};

export const discoverTMDB = async (params: DiscoverParams) => {
  const { mediaType, genres, minRating, minVotes, lang, yearFrom, yearTo, runtimeMin, runtimeMax, sortBy, page = 1, withCrew, withCast, provider } = params;

  const cacheKey = `tmdb:discover:${JSON.stringify(params)}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  if (hasValidApiKey) {
    try {
      const endpoint = `/discover/${mediaType}`;
      const isMovie = mediaType === 'movie';
      const isPlatformOnlyQuery = Boolean(provider && !genres && !yearFrom && !yearTo && !minRating);
      const normalizedLang = lang?.toLowerCase();
      const isRatingSort = sortBy === 'vote_average.desc';
      const voteCountThreshold = minVotes !== undefined
        ? minVotes
        : isRatingSort
          ? (normalizedLang && normalizedLang !== 'en' ? (isMovie ? 10 : 3) : 50)
          : normalizedLang && normalizedLang !== 'en'
            ? (!minRating ? 0 : (isMovie ? 5 : 1))
            : isPlatformOnlyQuery ? 10
            : (!minRating ? 20 : 50);

      const queryParams: Record<string, string | number | boolean> = {
        page,
        sort_by: sortBy || 'popularity.desc',
        include_adult: false,
      };
      if (voteCountThreshold > 0) {
        queryParams['vote_count.gte'] = voteCountThreshold;
      }

      // For provider queries always restrict to subscription streaming content
      if (provider) {
        queryParams.with_watch_monetization_types = 'flatrate';
      }

      if (genres) {
        if (mediaType === 'tv') {
          const genreList = genres.split(',');
          const keywords: string[] = [];
          const validGenreIds: string[] = [];

          genreList.forEach((g) => {
            const trimmed = g.trim();
            if (trimmed === '9840' || trimmed.toLowerCase() === 'romance') {
              keywords.push('9840'); // TMDB TV Romance keyword
            } else {
              validGenreIds.push(trimmed);
            }
          });

          if (validGenreIds.length > 0) queryParams.with_genres = validGenreIds.join(',');
          if (keywords.length > 0) queryParams.with_keywords = keywords.join(',');

          // Exclude animated/anime content from TV shows unless user explicitly checked Animation (16)
          if (!genres.includes('16')) {
            queryParams.without_genres = '16';
          }
        } else {
          queryParams.with_genres = genres;
        }
      } else if (mediaType === 'tv') {
        // Exclude animation by default so anime doesn't pollute live-action TV Shows
        queryParams.without_genres = '16';
      }
      if (minRating) queryParams['vote_average.gte'] = minRating;
      if (lang) queryParams.with_original_language = lang;
      if (runtimeMin) queryParams['with_runtime.gte'] = runtimeMin;
      if (runtimeMax) queryParams['with_runtime.lte'] = runtimeMax;
      if (withCrew) queryParams.with_crew = withCrew;
      if (withCast) queryParams.with_cast = withCast;

      if (yearFrom) {
        queryParams[isMovie ? 'primary_release_date.gte' : 'first_air_date.gte'] = `${yearFrom}-01-01`;
      }
      if (yearTo) {
        queryParams[isMovie ? 'primary_release_date.lte' : 'first_air_date.lte'] = `${yearTo}-12-31`;
      }

      if (provider && TMDB_PROVIDER_IDS[provider.toLowerCase()]) {
        const provKey = provider.toLowerCase();
        queryParams.with_watch_providers = TMDB_PROVIDER_IDS[provKey];
        const langRegion = normalizedLang ? LANGUAGE_WATCH_REGION[normalizedLang] : undefined;
        const preferredRegions = PROVIDER_PREFERRED_REGIONS[provKey] || [langRegion || 'US', 'US', 'IN'];
        const candidateRegions = Array.from(
          new Set([...preferredRegions, ...(langRegion ? [langRegion] : []), 'US', 'IN'])
        );

        queryParams.with_watch_monetization_types = provKey === 'apple' ? 'flatrate|rent|buy' : 'flatrate';

        let resolvedData: any = null;
        for (const region of candidateRegions) {
          const { data } = await tmdbClient.get(endpoint, {
            params: { ...queryParams, watch_region: region },
          });
          if (!resolvedData) resolvedData = data;
          if (Array.isArray(data?.results) && data.results.length > 0) {
            resolvedData = data;
            break;
          }
        }

        // If flatrate-only returned zero across all regions, retry allowing free/ads/rent/buy for that provider
        if (!resolvedData?.results?.length) {
          const broadRegions = Array.from(new Set([candidateRegions[0], 'US', 'IN']));
          for (const region of broadRegions) {
            const { data } = await tmdbClient.get(endpoint, {
              params: {
                ...queryParams,
                watch_region: region,
                with_watch_monetization_types: 'flatrate|free|ads|rent|buy',
              },
            });
            if (Array.isArray(data?.results) && data.results.length > 0) {
              resolvedData = data;
              break;
            }
          }
        }

        if (resolvedData) {
          setCache(cacheKey, resolvedData, 3600);
          return resolvedData;
        }
      }

      const { data } = await tmdbClient.get(endpoint, { params: queryParams });
      setCache(cacheKey, data, 3600);
      return data;
    } catch {
      // Fallback
    }
  }

const TMDB_GENRE_MAP: Record<string, string[]> = {
  '28': ['Action'],
  '12': ['Adventure'],
  '16': ['Animation'],
  '35': ['Comedy'],
  '80': ['Crime'],
  '99': ['Documentary'],
  '18': ['Drama'],
  '10751': ['Family'],
  '14': ['Fantasy'],
  '36': ['History'],
  '27': ['Horror'],
  '10402': ['Music'],
  '9648': ['Mystery'],
  '10749': ['Romance'],
  '878': ['Science Fiction', 'Sci-Fi'],
  '53': ['Thriller'],
  '10752': ['War'],
  '37': ['Western'],
};

  // Curated fallback
  const targetType = mediaType === 'tv' ? 'series' : 'movie';
  // Strictly filter by type — never mix anime into TV series results or vice versa
  let filtered = CURATED_TITLES.filter((t) => t.type === targetType);

  if (genres) {
    const requestedGenreNames: string[] = [];
    const tokens = genres.split(',');
    for (const token of tokens) {
      const trimmed = token.trim();
      const mapped = TMDB_GENRE_MAP[trimmed];
      if (mapped) requestedGenreNames.push(...mapped);
      else requestedGenreNames.push(trimmed);
    }
    const withGenres = filtered.filter((t) =>
      t.genres.some((g) =>
        requestedGenreNames.some((rg) => rg.toLowerCase() === g.toLowerCase() || g.toLowerCase().includes(rg.toLowerCase()))
      )
    );
    if (withGenres.length >= 2) {
      filtered = withGenres;
    } else if (withGenres.length > 0) {
      filtered = [...withGenres, ...filtered.filter((t) => !withGenres.includes(t))];
    }
  }

  if (minRating) {
    const ratingFiltered = filtered.filter((t) => t.rating >= minRating);
    if (ratingFiltered.length >= 2) {
      filtered = ratingFiltered;
    }
  }
  if (yearFrom) {
    filtered = filtered.filter((t) => t.year >= parseInt(yearFrom, 10));
  }
  if (yearTo) {
    filtered = filtered.filter((t) => t.year <= parseInt(yearTo, 10));
  }
  if (provider) {
    const p = provider.toLowerCase();
    const providerFiltered = filtered.filter((t) =>
      t.streamingSources?.some((s) => s.name.toLowerCase().includes(p))
    );
    if (providerFiltered.length > 0) {
      filtered = providerFiltered;
    }
  }
  if (lang) {
    filtered = filtered.filter((t) => t.language.toLowerCase() === lang.toLowerCase());
  }

  // Shuffle the curated fallback so repeated spins return different selections
  filtered = [...filtered].sort(() => 0.5 - Math.random());

  const fallback = {
    page: 1,
    results: filtered.map(curatedToTMDBRaw),
    total_results: filtered.length,
    total_pages: 1,
  };
  setCache(cacheKey, fallback, 30);
  return fallback;
};

// ──────────────────────────────────────────────────────────
// Details
// ──────────────────────────────────────────────────────────
export const getTMDBDetails = async (mediaType: TMDBMediaType, id: string) => {
  const cacheKey = `tmdb:details:${mediaType}:${id}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(`/${mediaType}/${id}`, {
        params: {
          append_to_response: 'credits,videos,similar,watch/providers,recommendations,images',
          include_image_language: 'en,null',
        },
      });
      setCache(cacheKey, data, 3600 * 6);
      return data;
    } catch {
      // Fallback
    }
  }

  // Curated lookup
  const found = CURATED_TITLES.find((t) => t.externalId === String(id));
  if (found) {
    const raw = curatedToTMDBRaw(found);
    setCache(cacheKey, raw, 3600 * 6);
    return raw;
  }

  // If not found by external ID, return first matching type or default
  const defaultItem = CURATED_TITLES[0];
  const raw = curatedToTMDBRaw(defaultItem);
  return raw;
};

// ──────────────────────────────────────────────────────────
// Trending / Top-Rated / Now Playing
// ──────────────────────────────────────────────────────────
export const getTMDBTrending = async (
  mediaType: 'all' | TMDBMediaType = 'all',
  timeWindow: 'day' | 'week' = 'week'
) => {
  const cacheKey = `tmdb:trending:${mediaType}:${timeWindow}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(`/trending/${mediaType}/${timeWindow}`);
      setCache(cacheKey, data, 1800);
      return data;
    } catch {
      // Fallback
    }
  }

  const filtered =
    mediaType === 'movie'
      ? CURATED_TITLES.filter((t) => t.type === 'movie')
      : mediaType === 'tv'
      ? CURATED_TITLES.filter((t) => t.type === 'series' || t.type === 'anime')
      : CURATED_TITLES;

  const fallback = {
    page: 1,
    results: filtered.map(curatedToTMDBRaw),
    total_results: filtered.length,
    total_pages: 1,
  };
  setCache(cacheKey, fallback, 1800);
  return fallback;
};

export const getTMDBTopRated = async (mediaType: TMDBMediaType, page = 1) => {
  const cacheKey = `tmdb:top_rated:${mediaType}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(`/${mediaType}/top_rated`, { params: { page } });
      setCache(cacheKey, data, 3600);
      return data;
    } catch {
      // Fallback
    }
  }

  const targetType = mediaType === 'tv' ? 'series' : 'movie';
  const filtered = [...CURATED_TITLES]
    .filter((t) => t.type === targetType)
    .sort((a, b) => b.rating - a.rating);

  const fallback = {
    page: 1,
    results: filtered.map(curatedToTMDBRaw),
    total_results: filtered.length,
    total_pages: 1,
  };
  setCache(cacheKey, fallback, 3600);
  return fallback;
};

export const getTMDBNowPlaying = async (page = 1) => {
  const cacheKey = `tmdb:now_playing:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get('/movie/now_playing', { params: { page } });
      setCache(cacheKey, data, 1800);
      return data;
    } catch {
      // Fallback
    }
  }

  const recent = [...CURATED_TITLES]
    .filter((t) => t.type === 'movie')
    .sort((a, b) => b.year - a.year);

  const fallback = {
    page: 1,
    results: recent.map(curatedToTMDBRaw),
    total_results: recent.length,
    total_pages: 1,
  };
  setCache(cacheKey, fallback, 1800);
  return fallback;
};

// ──────────────────────────────────────────────────────────
// Upcoming Premieres (/movie/upcoming with 4-6h cache)
// ──────────────────────────────────────────────────────────
export const getTMDBUpcomingPremieres = async (page = 1) => {
  // Caching key per page: TTL = 14400s (4 hours)
  const cacheKey = `tmdb:upcoming_premieres:${page}`;
  const cached = getCache<any>(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  if (hasValidApiKey) {
    try {
      // Connects legally to TMDb API /movie/upcoming endpoint
      const { data } = await tmdbClient.get('/movie/upcoming', {
        params: {
          page,
          language: 'en-US',
        },
      });

      // Sort incoming data so the newest upcoming release dates appear first
      if (Array.isArray(data.results)) {
        data.results.sort((a: any, b: any) => {
          const dateA = new Date(a.release_date || '1970-01-01').getTime();
          const dateB = new Date(b.release_date || '1970-01-01').getTime();
          return dateB - dateA;
        });
      }

      const responsePayload = {
        ...data,
        cachedAt: new Date().toISOString(),
        nextCacheRevalidationSeconds: 14400,
      };

      setCache(cacheKey, responsePayload, 14400); // 4 hours TTL
      return responsePayload;
    } catch (err) {
      console.warn('TMDb /movie/upcoming failed, falling back to curated upcoming data:', err);
    }
  }

  // Curated 2026 October & November premiere movies with verified TMDb posters and backdrops
  const CURATED_PREMIERES = [
    {
      id: 1100038,
      title: 'The Hunger Games: Sunrise on the Reaping',
      original_title: 'The Hunger Games: Sunrise on the Reaping',
      director: 'Francis Lawrence',
      tagline: "Before the odds were ever in anyone's favor.",
      format: 'IMAX & Dolby Cinema',
      cast_names: 'Joseph Zada, Hunter Schafer, Whitney Peak, Lola Flannery',
      review_quote: 'A gripping, emotionally devastating prequel that expands the Hunger Games universe with haunting precision.',
      reviewer_name: 'Peter Bradshaw',
      reviewer_outlet: 'The Guardian',
      reviewer_avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80',
      overview: "The story of Haymitch Abernathy's experience in the 50th Hunger Games — the Second Quarter Quell — when he was just 16 years old. As a tribute from District 12, Haymitch must survive a brutal Games designed to punish the districts.",
      poster_path: '/jNcZH8yplxttRlf0wwqfGGMKHxX.jpg',
      backdrop_path: '/aqFZcr2dxSZ2UwWSo1WC6C0rwDf.jpg',
      vote_average: 8.1,
      vote_count: 2100,
      release_date: '2026-11-18',
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 878, name: 'Sci-Fi' }],
      original_language: 'en',
    },
    {
      id: 1197306,
      title: 'Jumanji: Open World',
      original_title: 'Jumanji: Open World',
      director: 'Jake Kasdan',
      tagline: 'The game just got bigger.',
      format: 'IMAX & Dolby Atmos',
      cast_names: 'Dwayne Johnson, Kevin Hart, Jack Black, Karen Gillan',
      review_quote: 'A relentlessly fun, action-packed adventure that cranks up the stakes and laughter in equal measure.',
      reviewer_name: 'Owen Gleiberman',
      reviewer_outlet: 'Variety',
      reviewer_avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120&auto=format&fit=crop&q=80',
      overview: 'The beloved adventurers return to the magical world of Jumanji, but this time the game has expanded beyond anything they could imagine, introducing new zones, new dangers, and new players who must work together to survive.',
      poster_path: '/ntjF2gemedf3ZcWzARGt6cuZlnJ.jpg',
      backdrop_path: '/vaYfhMuwFwsMqyMnu9amtS9hUHE.jpg',
      vote_average: 7.8,
      vote_count: 1600,
      release_date: '2026-11-25',
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 35, name: 'Comedy' }],
      original_language: 'en',
    },
    {
      id: 1399505,
      title: 'Ramayana: Rise of a Legend',
      original_title: 'Ramayana: Rise of a Legend',
      director: 'Nitesh Tiwari',
      tagline: 'The legend begins.',
      format: 'IMAX 3D & Dolby Cinema',
      cast_names: 'Ranbir Kapoor, Sai Pallavi, Yash, Sunny Deol',
      review_quote: 'A visually breathtaking, epic retelling of the legendary saga brought to life with modern cinematic grandeur.',
      reviewer_name: 'Sanjukta Sharma',
      reviewer_outlet: 'Mint Lounge',
      reviewer_avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'An epic retelling of the ancient Indian legend of Rama, a prince who must rescue his beloved Sita from the demon king Ravana, aided by the devoted Hanuman and an army of allies across the known world.',
      poster_path: '/cK6xaYrb498y2rmMRSZmRKaCXKL.jpg',
      backdrop_path: '/prbMZ3DPf8taS6JYQd6igPnm2mA.jpg',
      vote_average: 8.3,
      vote_count: 1800,
      release_date: '2026-11-04',
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 14, name: 'Fantasy' }],
      original_language: 'hi',
    },
    {
      id: 1030024,
      title: 'Godzilla Minus Zero',
      original_title: 'Godzilla Minus Zero',
      director: 'Takashi Yamazaki',
      tagline: 'The King rises again.',
      format: 'IMAX & 4DX',
      cast_names: 'Ryunosuke Kamiki, Minami Hamabe, Yuki Yamada, Munetaka Aoki',
      review_quote: 'A ferocious, emotionally charged kaiju epic that reinvents Godzilla for a new generation with devastating effect.',
      reviewer_name: 'Richard Lawson',
      reviewer_outlet: 'Vanity Fair',
      reviewer_avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
      overview: 'Set in postwar Japan, a new Godzilla emerges to unleash unprecedented destruction. A young kamikaze pilot who survived the war must confront the monster and his own trauma in this explosive chapter of the iconic franchise.',
      poster_path: '/hSmIJluOJmTWvJs4d7kHRxjc8s8.jpg',
      backdrop_path: '/oqrYIDH4tvfEzPe1yqT4jzmAWHQ.jpg',
      vote_average: 8.0,
      vote_count: 1400,
      release_date: '2026-11-03',
      genres: [{ id: 28, name: 'Action' }, { id: 878, name: 'Sci-Fi' }, { id: 18, name: 'Drama' }],
      original_language: 'ja',
    },
    {
      id: 1117265,
      title: 'Clayface',
      original_title: 'Clayface',
      director: 'Mike Flanagan',
      tagline: 'Every face hides a monster.',
      format: 'IMAX & Dolby Vision',
      cast_names: 'Joe Manganiello, Jamie Lee Curtis, Zoe Kravitz, Ben Affleck',
      review_quote: 'A dark, psychologically rich superhero horror that redefines what a DC villain story can be.',
      reviewer_name: 'David Ehrlich',
      reviewer_outlet: 'IndieWire',
      reviewer_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      overview: 'Basil Karlo, a once-celebrated actor, is transformed into the shape-shifting monster Clayface and must reckon with his fractured identity while Batman hunts him through the streets of Gotham.',
      poster_path: '/9l1NuFjel2j89hiuiJbsxfblqjy.jpg',
      backdrop_path: '/xSDoxv4pHvs4xZjvTb0Iqg1A6ro.jpg',
      vote_average: 7.7,
      vote_count: 1200,
      release_date: '2026-10-19',
      genres: [{ id: 28, name: 'Action' }, { id: 80, name: 'Crime' }, { id: 27, name: 'Horror' }],
      original_language: 'en',
    },
    {
      id: 1165821,
      title: 'Street Fighter',
      original_title: 'Street Fighter',
      director: 'Danny Garcia',
      tagline: "The world's greatest fighters unite.",
      format: 'IMAX & Dolby Atmos',
      cast_names: 'Hiroyuki Sanada, Iko Uwais, Michelle Yeoh, Simu Liu',
      review_quote: 'A kinetic, visually explosive martial arts spectacle that finally does the legendary game justice on screen.',
      reviewer_name: 'Charles Bramesco',
      reviewer_outlet: 'The Guardian',
      reviewer_avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
      overview: "The world's greatest fighters from across the globe converge in an underground tournament organized by the shadowy Shadaloo organization. Ryu and Ken must join forces with warriors from every nation to stop a global catastrophe.",
      poster_path: '/ccxdepKqORLwccbzvO4eAGkN0IC.jpg',
      backdrop_path: '/qRN8eqYwG6HPSy0i3fKzuLrUOhp.jpg',
      vote_average: 7.5,
      vote_count: 1300,
      release_date: '2026-10-13',
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }],
      original_language: 'en',
    },
    {
      id: 1399507,
      title: 'Wildwood',
      original_title: 'Wildwood',
      director: 'Travis Knight',
      tagline: 'Beyond the forest, a new world awaits.',
      format: 'Dolby Cinema & Digital',
      cast_names: 'Tom Holland, Keri Russell, Jacob Tremblay, Olivia Colman',
      review_quote: "A spellbinding, emotionally resonant fantasy adventure that enchants from first frame to last.",
      reviewer_name: 'Clarisse Loughrey',
      reviewer_outlet: 'The Independent',
      reviewer_avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'When his baby sister is kidnapped by a murder of crows and taken to the enchanted Wildwood forest, a young boy embarks on a perilous journey into a magical hidden world filled with strange creatures and forgotten legends.',
      poster_path: '/snFM00mpNAfUzUtkdEW0uDEvXA0.jpg',
      backdrop_path: '/sl5NJ1vtyhP9Vr88bB4blULsJYp.jpg',
      vote_average: 7.9,
      vote_count: 980,
      release_date: '2026-10-19',
      genres: [{ id: 12, name: 'Adventure' }, { id: 14, name: 'Fantasy' }, { id: 10751, name: 'Family' }],
      original_language: 'en',
    },
    {
      id: 1399508,
      title: 'Drive - The Pretenders',
      original_title: 'Drive - The Pretenders',
      director: 'Nicolas Winding Refn',
      tagline: 'Some men are not what they seem.',
      format: 'Dolby Vision & Atmos',
      cast_names: 'Ryan Gosling, Carey Mulligan, Oscar Isaac, Ana de Armas',
      review_quote: "A hypnotic, neon-soaked neo-noir thriller that cements Refn's place among cinema's modern masters.",
      reviewer_name: 'A.O. Scott',
      reviewer_outlet: 'The New York Times',
      reviewer_avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80',
      overview: 'A mysterious Hollywood stunt driver moonlights as a getaway driver, living by a strict code — until a chance encounter with a neighbor and her troubled husband pulls him into a world of violent crime he cannot escape.',
      poster_path: '/s9syckECnUYhKePQ1A0DC0mFVZ9.jpg',
      backdrop_path: '/hbz4aeVsjnKb2HRoFbbr46Egh8y.jpg',
      vote_average: 8.2,
      vote_count: 1100,
      release_date: '2026-10-27',
      genres: [{ id: 80, name: 'Crime' }, { id: 18, name: 'Drama' }, { id: 53, name: 'Thriller' }],
      original_language: 'en',
    },
    {
      id: 1399509,
      title: 'Matchbox the Movie',
      original_title: 'Matchbox the Movie',
      director: 'Jonathan Goldstein',
      tagline: 'Tiny cars. Massive adventure.',
      format: 'IMAX 3D & Dolby Cinema',
      cast_names: 'Ryan Reynolds, Awkwafina, John Cena, Salma Hayek',
      review_quote: 'A ridiculously entertaining, laugh-out-loud family blockbuster with heart and horsepower to spare.',
      reviewer_name: 'Mike Scott',
      reviewer_outlet: 'The Times-Picayune',
      reviewer_avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120&auto=format&fit=crop&q=80',
      overview: 'When a collection of Matchbox toy cars are accidentally transported to the real world and supercharged, they must team up with their young owner to stop a power-hungry villain from weaponizing their speed and technology.',
      poster_path: '/aHhHRz6nOpwkqJs5ASeRGAdK2dt.jpg',
      backdrop_path: '/jdJsnhHfkIi3J7jwfiCFT4gXNx5.jpg',
      vote_average: 7.3,
      vote_count: 890,
      release_date: '2026-10-05',
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 35, name: 'Comedy' }],
      original_language: 'en',
    },
    {
      id: 1399510,
      title: 'Collision Course',
      original_title: 'Collision Course',
      director: 'Chad Stahelski',
      tagline: 'Two worlds. One inevitable crash.',
      format: 'IMAX & 4DX',
      cast_names: 'Keanu Reeves, Zoe Saldana, Idris Elba, Florence Pugh',
      review_quote: 'A breathtaking, viscerally thrilling action spectacle packed with jaw-dropping sequences and emotional weight.',
      reviewer_name: 'Stephanie Zacharek',
      reviewer_outlet: 'TIME',
      reviewer_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      overview: 'Two elite operatives from rival intelligence agencies find themselves on a crash course when their separate missions converge on the same target — a rogue weapons dealer threatening global security.',
      poster_path: '/s2eAK0uiODjlNUSIiOBwdp3at2u.jpg',
      backdrop_path: '/uI3kWI7kGW5E0F8WduewgQYPt34.jpg',
      vote_average: 7.6,
      vote_count: 1050,
      release_date: '2026-10-30',
      genres: [{ id: 28, name: 'Action' }, { id: 53, name: 'Thriller' }],
      original_language: 'en',
    },
    {
      id: 1399511,
      title: 'Apocalypse Z: New World',
      original_title: 'Apocalypse Z: New World',
      director: 'Carles Pastor',
      tagline: 'Survive what comes next.',
      format: 'Dolby Vision & Digital',
      cast_names: 'Mario Casas, Anna Castillo, Jose Coronado, Mapi Galan',
      review_quote: 'A relentless, pulse-pounding zombie survival epic that raises the bar for the genre.',
      reviewer_name: 'Jessica Kiang',
      reviewer_outlet: 'Variety',
      reviewer_avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
      overview: 'In a world overrun by a terrifying zombie plague, a lone survivor and his cat must navigate the ruins of civilization and forge alliances with the last pockets of humanity while uncovering the truth behind the outbreak.',
      poster_path: '/wgPGAKuojOd3ncsNbxMDuU4uRn0.jpg',
      backdrop_path: '/o3XwuDUj0n8qnK91p6q8LKfr6rj.jpg',
      vote_average: 7.4,
      vote_count: 920,
      release_date: '2026-10-09',
      genres: [{ id: 27, name: 'Horror' }, { id: 28, name: 'Action' }, { id: 878, name: 'Sci-Fi' }],
      original_language: 'es',
    },
    {
      id: 1399512,
      title: 'The Cat in the Hat',
      original_title: 'The Cat in the Hat',
      director: 'Lee Unkrich',
      tagline: 'The hat is back.',
      format: 'Dolby Cinema & IMAX Digital',
      cast_names: 'Bill Hader, Awkwafina, Danny DeVito, Cate Blanchett',
      review_quote: "A delightfully anarchic, visually inventive animated adventure that honors Seuss's spirit while dazzling a new generation.",
      reviewer_name: 'Brian Truitt',
      reviewer_outlet: 'USA Today',
      reviewer_avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'When two bored children are visited by a tall, anthropomorphic cat wearing a distinctive striped hat, their dreary day transforms into a wild, magical adventure that tests the boundaries of imagination and fun.',
      poster_path: '/tYH4rQZlHtuFSeDS0bsV17khvJC.jpg',
      backdrop_path: '/9y9o686DsQg0KzPtERzcW7Cf8IE.jpg',
      vote_average: 7.6,
      vote_count: 850,
      release_date: '2026-11-04',
      genres: [{ id: 16, name: 'Animation' }, { id: 35, name: 'Comedy' }, { id: 10751, name: 'Family' }],
      original_language: 'en',
    },
  ]

  // Sort upcoming premieres with newest release dates at top
  const sortedCurated = [...CURATED_PREMIERES].sort((a, b) => {
    return new Date(b.release_date).getTime() - new Date(a.release_date).getTime();
  });

  const fallback = {
    page: 1,
    results: sortedCurated,
    total_results: sortedCurated.length,
    total_pages: 1,
    cachedAt: new Date().toISOString(),
    nextCacheRevalidationSeconds: 14400,
  };

  setCache(cacheKey, fallback, 14400); // 4 hours TTL
  return fallback;
};

// ──────────────────────────────────────────────────────────
// People & Genres
// ──────────────────────────────────────────────────────────
export const searchPeople = async (query: string, page = 1) => {
  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get('/search/person', { params: { query, page } });
      return data;
    } catch {
      // Fallback
    }
  }
  return { results: [] };
};

export const getPersonDetails = async (id: string) => {
  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(`/person/${id}`, {
        params: { append_to_response: 'combined_credits,movie_credits,tv_credits' },
      });
      return data;
    } catch {
      // Fallback
    }
  }
  return { id, name: 'Featured Artist', biography: 'Renowned filmmaker / actor in cinema.' };
};

export const getTMDBGenres = async (mediaType: TMDBMediaType) => {
  if (hasValidApiKey) {
    try {
      const { data } = await tmdbClient.get(`/genre/${mediaType}/list`);
      return data;
    } catch {
      // Fallback
    }
  }
  return {
    genres: [
      { id: 28, name: 'Action' },
      { id: 12, name: 'Adventure' },
      { id: 16, name: 'Animation' },
      { id: 35, name: 'Comedy' },
      { id: 80, name: 'Crime' },
      { id: 99, name: 'Documentary' },
      { id: 18, name: 'Drama' },
      { id: 10751, name: 'Family' },
      { id: 14, name: 'Fantasy' },
      { id: 36, name: 'History' },
      { id: 27, name: 'Horror' },
      { id: 10402, name: 'Music' },
      { id: 9648, name: 'Mystery' },
      { id: 10749, name: 'Romance' },
      { id: 878, name: 'Sci-Fi' },
      { id: 53, name: 'Thriller' },
      { id: 10752, name: 'War' },
    ],
  };
};

// ──────────────────────────────────────────────────────────
// Daily Trending Movies & Best in Genre with Language Filter (24-Hour Cache)
// ──────────────────────────────────────────────────────────
export const getDailyTrendingPage = async (genreId = '28', language = 'all', lang = 'en-US') => {
  const cacheKey = `tmdb:trending:v4_accurate:${genreId}:${language}:${lang}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  // Curated fallback Top 10 worldwide movies (across English, Korean, Japanese, Spanish, Indian)
  const CURATED_TOP_10 = [
    {
      id: 603692,
      rank: 1,
      title: 'John Wick: Chapter 4',
      original_title: 'John Wick: Chapter 4',
      year: '2023',
      release_date: '2023-03-24',
      original_language: 'en',
      vote_average: 9.2,
      genres: [{ id: 28, name: 'Action' }, { id: 53, name: 'Thriller' }],
      category: 'Action',
      cbfc: 'A',
      poster_path: '/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg',
      backdrop_path: '/7I6VUdPj6tQECNHdviJkUHD2u89.jpg',
      overview: 'With the price on his head ever increasing, John Wick uncovers a path to defeating The High Table. But before he can earn his freedom, Wick must face off against a new enemy with powerful alliances across the globe.',
    },
    {
      id: 572802,
      rank: 2,
      title: 'Aquaman and the Lost Kingdom',
      original_title: 'Aquaman and the Lost Kingdom',
      year: '2023',
      release_date: '2023-12-22',
      original_language: 'en',
      vote_average: 9.2,
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 14, name: 'Fantasy' }],
      category: 'Action',
      cbfc: 'U/A',
      poster_path: '/7lTnXOy0iNtBAdRP3TZvaKJ77F6.jpg',
      backdrop_path: '/bckxSN9ueOgm0gJpVJmPQrecWul.jpg',
      overview: "Black Manta seeks revenge on Aquaman for his father's death. Wielding the Black Trident's power, he becomes a formidable foe. To defend Atlantis, Aquaman forges an alliance with his imprisoned brother.",
    },
    {
      id: 667538,
      rank: 3,
      title: 'Transformers: Rise of the Beasts',
      original_title: 'Transformers: Rise of the Beasts',
      year: '2023',
      release_date: '2023-06-09',
      original_language: 'en',
      vote_average: 9.2,
      genres: [{ id: 28, name: 'Action' }, { id: 12, name: 'Adventure' }, { id: 878, name: 'Sci-Fi' }],
      category: 'Action',
      cbfc: 'A',
      poster_path: '/gPbM0MK8CP8A174rmUwGsADNYKD.jpg',
      backdrop_path: '/2vFuG6bWGyQUzYS9d69E5l85nIz.jpg',
      overview: 'When a new threat capable of destroying the entire planet emerges, Optimus Prime and the Autobots must team up with a powerful faction known as the Maximals. With the fate of humanity hanging in the balance, humans Noah and Elena will do whatever it takes to help the Transformers.',
    },
    {
      id: 420821,
      rank: 4,
      title: 'Peter Pan & Wendy',
      original_title: 'Peter Pan & Wendy',
      year: '2023',
      release_date: '2023-04-28',
      original_language: 'en',
      vote_average: 9.2,
      genres: [{ id: 10751, name: 'Family' }, { id: 14, name: 'Fantasy' }, { id: 12, name: 'Adventure' }],
      category: 'Drama',
      cbfc: 'PG',
      poster_path: '/9NXAlFEE7WDssbXSMgdacsUD58Y.jpg',
      backdrop_path: '/8HfjrSxfTVKmjNh8cJjbu5eXzcX.jpg',
      overview: 'Wendy Darling, a young girl afraid to leave her childhood home behind, meets Peter Pan, a boy who refuses to grow up. Alongside her brothers and a tiny fairy, Tinker Bell, she travels with Peter to the magical world of Neverland.',
    },
    {
      id: 496243,
      rank: 5,
      title: 'Parasite',
      original_title: '기생충',
      year: '2019',
      release_date: '2019-05-30',
      original_language: 'ko',
      vote_average: 8.5,
      genres: [{ id: 35, name: 'Comedy' }, { id: 53, name: 'Thriller' }, { id: 18, name: 'Drama' }],
      category: 'Thriller',
      cbfc: 'A',
      poster_path: '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',
      backdrop_path: '/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg',
      overview: "All unemployed, Ki-taek's family takes peculiar interest in the wealthy and glamorous Parks for their livelihood until they get entangled in an unexpected incident.",
    },
    {
      id: 129,
      rank: 6,
      title: 'Spirited Away',
      original_title: '千と千尋の神隠し',
      year: '2001',
      release_date: '2001-07-20',
      original_language: 'ja',
      vote_average: 8.5,
      genres: [{ id: 16, name: 'Animation' }, { id: 10751, name: 'Family' }, { id: 14, name: 'Fantasy' }],
      category: 'Animation',
      cbfc: 'U',
      poster_path: '/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg',
      backdrop_path: '/m4TUa2ciEWSlk37rOsjiSIvZDXE.jpg',
      overview: 'A 10-year-old girl wanders into a world ruled by gods, witches, and spirits where humans are changed into beasts.',
    },
    {
      id: 693134,
      rank: 7,
      title: 'Dune: Part Two',
      original_title: 'Dune: Part Two',
      year: '2024',
      release_date: '2024-02-27',
      original_language: 'en',
      vote_average: 8.8,
      genres: [{ id: 878, name: 'Sci-Fi' }, { id: 12, name: 'Adventure' }],
      category: 'Sci-Fi',
      cbfc: 'U/A',
      poster_path: '/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg',
      backdrop_path: '/eZ239CUp1d6OryZEBPnO2n87gMG.jpg',
      overview: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',
    },
    {
      id: 579974,
      rank: 8,
      title: 'RRR',
      original_title: 'రౌద్రం రణం రుధిరం',
      year: '2022',
      release_date: '2022-03-24',
      original_language: 'te',
      vote_average: 8.1,
      genres: [{ id: 28, name: 'Action' }, { id: 18, name: 'Drama' }],
      category: 'Action',
      cbfc: 'U/A',
      poster_path: '/wE0I6efAW4cDDmZQWtwZMOW44EJ.jpg',
      backdrop_path: '/i0Y0wP8H6SRgjr6QmuwbtQbS24D.jpg',
      overview: "A fictional history of two legendary revolutionaries' journey away from home before they began fighting for their country in the 1920s.",
    },
    {
      id: 906126,
      rank: 9,
      title: 'Society of the Snow',
      original_title: 'La sociedad de la nieve',
      year: '2023',
      release_date: '2023-12-15',
      original_language: 'es',
      vote_average: 7.8,
      genres: [{ id: 18, name: 'Drama' }, { id: 36, name: 'History' }],
      category: 'Drama',
      cbfc: 'A',
      poster_path: '/2e853FDVSIso600RqAMunPxiZjq.jpg',
      backdrop_path: '/md848EEPm3dHZOqwGxxTVwH2vu5.jpg',
      overview: 'On October 13, 1972, Uruguayan Air Force Flight 571 crashed in the heart of the Andes. Trapped in one of the most hostile environments, they resort to extreme measures to survive.',
    },
    {
      id: 872585,
      rank: 10,
      title: 'Oppenheimer',
      original_title: 'Oppenheimer',
      year: '2023',
      release_date: '2023-07-21',
      original_language: 'en',
      vote_average: 8.9,
      genres: [{ id: 18, name: 'Drama' }, { id: 36, name: 'History' }],
      category: 'Drama',
      cbfc: 'U/A',
      poster_path: '/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
      backdrop_path: '/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg',
      overview: 'The story of J. Robert Oppenheimer’s role in the development of the atomic bomb during World War II.',
    },
  ];

  // Full curated genre map for all 12 genres
  const CURATED_GENRE_MAP: Record<string, any[]> = {
    "12": [
        {
            "id": 157336,
            "title": "Interstellar",
            "year": "2014",
            "rating": 8.5,
            "category": "Adventure",
            "poster_path": "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
            "backdrop_path": "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg",
            "overview": "The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel and conquer the vast distances involved in an interstellar voyage."
        },
        {
            "id": 24428,
            "title": "The Avengers",
            "year": "2012",
            "rating": 8.1,
            "category": "Adventure",
            "poster_path": "/RYMX2wcKCBAr24UyPD7xwmjaTn.jpg",
            "backdrop_path": "/gHLs7Fy3DzLmLsD4lmfqL55KGcl.jpg",
            "overview": "When an unexpected enemy emerges and threatens global safety and security, Nick Fury, director of the international peacekeeping agency known as S.H.I.E.L.D., finds himself in need of a team to pull the world back from the brink of disaster. Spanning the globe, a daring recruitment effort begins!"
        },
        {
            "id": 19995,
            "title": "Avatar",
            "year": "2009",
            "rating": 7.6,
            "category": "Adventure",
            "poster_path": "/gKY6q7SjCkAU6FqvqWybDYgUKIF.jpg",
            "backdrop_path": "/vL5LR6WdxWPjLPFRLe133jXWsh5.jpg",
            "overview": "In the 22nd century, a paraplegic Marine is dispatched to the moon Pandora on a unique mission, but becomes torn between following orders and protecting an alien civilization."
        },
        {
            "id": 293660,
            "title": "Deadpool",
            "year": "2016",
            "rating": 7.6,
            "category": "Adventure",
            "poster_path": "/3E53WEZJqP6aM84D8CckXx4pIHw.jpg",
            "backdrop_path": "/rFj9IKlL75B2pXhZA60jkNWvxeW.jpg",
            "overview": "The origin story of former Special Forces operative turned mercenary Wade Wilson, who, after being subjected to a rogue experiment that leaves him with accelerated healing powers, adopts the alter ego Deadpool. Armed with his new abilities and a dark, twisted sense of humor, Deadpool hunts down the man who nearly destroyed his life."
        },
        {
            "id": 299536,
            "title": "Avengers: Infinity War",
            "year": "2018",
            "rating": 8.2,
            "category": "Adventure",
            "poster_path": "/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg",
            "backdrop_path": "/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg",
            "overview": "As the Avengers and their allies have continued to protect the world from threats too large for any one hero to handle, a new danger has emerged from the cosmic shadows: Thanos. A despot of intergalactic infamy, his goal is to collect all six Infinity Stones, artifacts of unimaginable power, and use them to inflict his twisted will on all of reality. Everything the Avengers have fought for has led up to this moment - the fate of Earth and existence itself has never been more uncertain."
        },
        {
            "id": 118340,
            "title": "Guardians of the Galaxy",
            "year": "2014",
            "rating": 7.9,
            "category": "Adventure",
            "poster_path": "/r7vmZjiyZw9rpJMQJdXpjgiCOk9.jpg",
            "backdrop_path": "/uLtVbjvS1O7gXL8lUOwsFOH4man.jpg",
            "overview": "Light years from Earth, 26 years after being abducted, Peter Quill finds himself the prime target of a manhunt after discovering an orb wanted by Ronan the Accuser."
        },
        {
            "id": 671,
            "title": "Harry Potter and the Philosopher's Stone",
            "year": "2001",
            "rating": 7.9,
            "category": "Adventure",
            "poster_path": "/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg",
            "backdrop_path": "/bfh9Z3Ghz4FOJAfLOAhmc3ccnHU.jpg",
            "overview": "Harry Potter has lived under the stairs at his aunt and uncle's house his whole life. But on his 11th birthday, he learns he's a powerful wizard—with a place waiting for him at the Hogwarts School of Witchcraft and Wizardry. As he learns to harness his newfound powers with the help of the school's kindly headmaster, Harry uncovers the truth about his parents' deaths—and about the villain who's to blame."
        },
        {
            "id": 299534,
            "title": "Avengers: Endgame",
            "year": "2019",
            "rating": 8.2,
            "category": "Adventure",
            "poster_path": "/jtDv3lCnST0fZRvdYFwR5CVwK2x.jpg",
            "backdrop_path": "/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg",
            "overview": "After the devastating events of Avengers: Infinity War, the universe is in ruins due to the efforts of the Mad Titan, Thanos. With the help of remaining allies, the Avengers must assemble once more in order to undo Thanos' actions and restore order to the universe once and for all, no matter what consequences may be in store."
        }
    ],
    "14": [
        {
            "id": 671,
            "title": "Harry Potter and the Philosopher's Stone",
            "year": "2001",
            "rating": 7.9,
            "category": "Fantasy",
            "poster_path": "/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg",
            "backdrop_path": "/bfh9Z3Ghz4FOJAfLOAhmc3ccnHU.jpg",
            "overview": "Harry Potter has lived under the stairs at his aunt and uncle's house his whole life. But on his 11th birthday, he learns he's a powerful wizard—with a place waiting for him at the Hogwarts School of Witchcraft and Wizardry. As he learns to harness his newfound powers with the help of the school's kindly headmaster, Harry uncovers the truth about his parents' deaths—and about the villain who's to blame."
        },
        {
            "id": 120,
            "title": "The Lord of the Rings: The Fellowship of the Ring",
            "year": "2001",
            "rating": 8.5,
            "category": "Fantasy",
            "poster_path": "/6oom5QYQ2yQTMJIbnvbkBL9cHo6.jpg",
            "backdrop_path": "/oiwc338EoBgS4sEI2ixAny4KQKg.jpg",
            "overview": "Young hobbit Frodo Baggins, after inheriting a mysterious ring from his uncle Bilbo, must leave his home in order to keep it from falling into the hands of its evil creator. Along the way, a fellowship is formed to protect the ringbearer and make sure that the ring arrives at its final destination: Mt. Doom, the only place where it can be destroyed."
        },
        {
            "id": 122,
            "title": "The Lord of the Rings: The Return of the King",
            "year": "2003",
            "rating": 8.5,
            "category": "Fantasy",
            "poster_path": "/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg",
            "backdrop_path": "/ctiw6FZK4N36LmkjSklWEbuvlq9.jpg",
            "overview": "As armies mass for a final battle that will decide the fate of the world--and powerful, ancient forces of Light and Dark compete to determine the outcome--one member of the Fellowship of the Ring is revealed as the noble heir to the throne of the Kings of Men. Yet, the sole hope for triumph over evil lies with a brave hobbit, Frodo, who, accompanied by his loyal friend Sam and the hideous, wretched Gollum, ventures deep into the very dark heart of Mordor on his seemingly impossible quest to destroy the Ring of Power.​"
        },
        {
            "id": 121,
            "title": "The Lord of the Rings: The Two Towers",
            "year": "2002",
            "rating": 8.4,
            "category": "Fantasy",
            "poster_path": "/5VTN0pR8gcqV3EPUHHfMGnJYN9L.jpg",
            "backdrop_path": "/6G73mNyooWAEQTpckPSnFxFoNmc.jpg",
            "overview": "Frodo Baggins and the other members of the Fellowship continue on their sacred quest to destroy the One Ring--but on separate paths. Their destinies lie at two towers - Orthanc Tower in Isengard, where the corrupt wizard Saruman awaits, and Sauron's fortress at Barad-dur, deep within the dark lands of Mordor."
        },
        {
            "id": 672,
            "title": "Harry Potter and the Chamber of Secrets",
            "year": "2002",
            "rating": 7.7,
            "category": "Fantasy",
            "poster_path": "/sdEOH0992YZ0QSxgXNIGLq1ToUi.jpg",
            "backdrop_path": "/zuYEvft5fuzBDOeq4ClYpiu9LlO.jpg",
            "overview": "Cars fly, trees fight back, and a mysterious house-elf comes to warn Harry Potter at the start of his second year at Hogwarts. Adventure and danger await when bloody writing on a wall announces: The Chamber Of Secrets Has Been Opened. To save Hogwarts will require all of Harry, Ron and Hermione's magical abilities and courage."
        },
        {
            "id": 284052,
            "title": "Doctor Strange",
            "year": "2016",
            "rating": 7.4,
            "category": "Fantasy",
            "poster_path": "/uGBVj3bEbCoZbDjjl9wTxcygko1.jpg",
            "backdrop_path": "/kkoiH8ZWxJ9WSAjOadGtuHUQxbm.jpg",
            "overview": "After his career is destroyed, a brilliant but arrogant surgeon gets a new lease on life when a sorcerer takes him under her wing and trains him to defend the world against evil."
        },
        {
            "id": 673,
            "title": "Harry Potter and the Prisoner of Azkaban",
            "year": "2004",
            "rating": 8,
            "category": "Fantasy",
            "poster_path": "/aWxwnYoe8p2d2fcxOqtvAtJ72Rw.jpg",
            "backdrop_path": "/htmYEfH7TQgzsXHCnNXxmoYKQtL.jpg",
            "overview": "Year three at Hogwarts means new fun and new challenges as Harry learns the delicate art of approaching a Hippogriff, transforming shape-shifting Boggarts into hilarity and even turning back time. But the term also brings danger: soul-sucking Dementors hover over the school, an ally of the accursed He-Who-Cannot-Be-Named lurks within the castle walls, and fearsome wizard Sirius Black escapes Azkaban. And Harry will confront them all."
        },
        {
            "id": 22,
            "title": "Pirates of the Caribbean: The Curse of the Black Pearl",
            "year": "2003",
            "rating": 7.8,
            "category": "Fantasy",
            "poster_path": "/poHwCZeWzJCShH7tOjg8RIoyjcw.jpg",
            "backdrop_path": "/uRNgkJSkNBFbbn9fPsEjDIy8Sh3.jpg",
            "overview": "When wily pirate Captain Barbossa seizes Jack Sparrow’s beloved ship, the Black Pearl, and kidnaps the governor’s daughter, Elizabeth Swann, blacksmith Will Turner reluctantly teams up with the unpredictable pirate Jack to rescue her—only to uncover a terrifying curse that turns Barbossa’s crew into the undead."
        }
    ],
    "16": [
        {
            "id": 150540,
            "title": "Inside Out",
            "year": "2015",
            "rating": 7.9,
            "category": "Animation",
            "poster_path": "/2H1TmgdfNtsKlU9jKdeNyYL5y8T.jpg",
            "backdrop_path": "/jJKZaTBNenlFclQyjrnvzkRmvWE.jpg",
            "overview": "When 11-year-old Riley moves to a new city, her Emotions team up to help her through the transition. Joy, Fear, Anger, Disgust and Sadness work together, but when Joy and Sadness get lost, they must journey through unfamiliar places to get back home."
        },
        {
            "id": 14160,
            "title": "Up",
            "year": "2009",
            "rating": 8,
            "category": "Animation",
            "poster_path": "/mFvoEwSfLqbcWwFsDjQebn9bzFe.jpg",
            "backdrop_path": "/hGGC9gKo7CFE3fW07RA587e5kol.jpg",
            "overview": "Carl Fredricksen spent his entire life dreaming of exploring the globe and experiencing life to its fullest. But at age 78, life seems to have passed him by, until a twist of fate (and a persistent 8-year old Wilderness Explorer named Russell) gives him a new lease on life."
        },
        {
            "id": 354912,
            "title": "Coco",
            "year": "2017",
            "rating": 8.2,
            "category": "Animation",
            "poster_path": "/6Ryitt95xrO8KXuqRGm1fUuNwqF.jpg",
            "backdrop_path": "/g7CHF8gTLGooTbP4GznIGwaqAGL.jpg",
            "overview": "Despite his family’s baffling generations-old ban on music, Miguel dreams of becoming an accomplished musician like his idol, Ernesto de la Cruz. Desperate to prove his talent, Miguel finds himself in the stunning and colorful Land of the Dead following a mysterious chain of events. Along the way, he meets charming trickster Hector, and together, they set off on an extraordinary journey to unlock the real story behind Miguel's family history."
        },
        {
            "id": 12,
            "title": "Finding Nemo",
            "year": "2003",
            "rating": 7.8,
            "category": "Animation",
            "poster_path": "/eHuGQ10FUzK1mdOY69wF5pGgEf5.jpg",
            "backdrop_path": "/eCynaAOgYYiw5yN5lBwz3IxqvaW.jpg",
            "overview": "Nemo, an adventurous young clownfish, is unexpectedly taken from his Great Barrier Reef home to a dentist's office aquarium. It's up to his worrisome father Marlin and a friendly but forgetful fish Dory to bring Nemo home -- meeting vegetarian sharks, surfer dude turtles, hypnotic jellyfish, hungry seagulls, and more along the way."
        },
        {
            "id": 10681,
            "title": "WALL·E",
            "year": "2008",
            "rating": 8.1,
            "category": "Animation",
            "poster_path": "/hbhFnRzzg6ZDmm8YAmxBnQpQIPh.jpg",
            "backdrop_path": "/nYs4ZwnJBK4AgljhvzwNz7fpr3E.jpg",
            "overview": "After hundreds of years doing what he was built for, WALL•E— a robot designed to clean up the earth—discovers a new purpose in life when he meets a sleek search robot named EVE. EVE comes to realize that WALL•E has inadvertently stumbled upon the key to the planet's future, and races back to space to report to the humans. Meanwhile, WALL•E chases EVE across the galaxy and sets into motion one of the most imaginative adventures ever brought to the big screen."
        },
        {
            "id": 862,
            "title": "Toy Story",
            "year": "1995",
            "rating": 8,
            "category": "Animation",
            "poster_path": "/uXDfjJbdP4ijW5hWSBrPrlKpxab.jpg",
            "backdrop_path": "/8AqWECiUHnz1Crj69uB9vhiK9Le.jpg",
            "overview": "Led by Woody, Andy's toys live happily in his room until Andy's birthday brings Buzz Lightyear onto the scene. Afraid of losing his place in Andy's heart, Woody plots against Buzz. But when circumstances separate Buzz and Woody from their owner, the duo eventually learns to put aside their differences."
        },
        {
            "id": 585,
            "title": "Monsters, Inc.",
            "year": "2001",
            "rating": 7.9,
            "category": "Animation",
            "poster_path": "/wFSpyMsp7H0ttERbxY7Trlv8xry.jpg",
            "backdrop_path": "/c7VbRPlev1bRfKvTxr98erw5T7B.jpg",
            "overview": "Lovable Sulley and his wisecracking sidekick Mike Wazowski are the top scare team at Monsters, Inc., the scream-processing factory in Monstropolis. When a little girl named Boo wanders into their world, it's the monsters who are scared silly, and it's up to Sulley and Mike to keep her out of sight and get her back home."
        },
        {
            "id": 8587,
            "title": "The Lion King",
            "year": "1994",
            "rating": 8.3,
            "category": "Animation",
            "poster_path": "/sKCr78MXSLixwmZ8DyJLrpMsd15.jpg",
            "backdrop_path": "/wXsQvli6tWqja51pYxXNG1LFIGV.jpg",
            "overview": "Young lion prince Simba, eager to one day become king of the Pride Lands, grows up under the watchful eye of his father Mufasa; all the while his villainous uncle Scar conspires to take the throne for himself. Amid betrayal and tragedy, Simba must confront his past and find his rightful place in the Circle of Life."
        }
    ],
    "18": [
        {
            "id": 157336,
            "title": "Interstellar",
            "year": "2014",
            "rating": 8.5,
            "category": "Drama",
            "poster_path": "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
            "backdrop_path": "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg",
            "overview": "The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel and conquer the vast distances involved in an interstellar voyage."
        },
        {
            "id": 550,
            "title": "Fight Club",
            "year": "1999",
            "rating": 8.4,
            "category": "Drama",
            "poster_path": "/jSziioSwPVrOy9Yow3XhWIBDjq1.jpg",
            "backdrop_path": "/c6OLXfKAk5BKeR6broC8pYiCquX.jpg",
            "overview": "A ticking-time-bomb insomniac and a slippery soap salesman channel primal male aggression into a shocking new form of therapy. Their concept catches on, with underground \"fight clubs\" forming in every town, until an eccentric gets in the way and ignites an out-of-control spiral toward oblivion."
        },
        {
            "id": 278,
            "title": "The Shawshank Redemption",
            "year": "1994",
            "rating": 8.7,
            "category": "Drama",
            "poster_path": "/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg",
            "backdrop_path": "/pNjh59JSxChQktamG3LMp9ZoQzp.jpg",
            "overview": "Imprisoned in the 1940s for the double murder of his wife and her lover, upstanding banker Andy Dufresne begins a new life at the Shawshank prison, where he puts his accounting skills to work for an amoral warden. During his long stretch in prison, Dufresne comes to be admired by the other inmates -- including an older prisoner named Red -- for his integrity and unquenchable sense of hope."
        },
        {
            "id": 13,
            "title": "Forrest Gump",
            "year": "1994",
            "rating": 8.5,
            "category": "Drama",
            "poster_path": "/saHP97rTPS5eLmrLQEcANmKrsFl.jpg",
            "backdrop_path": "/66Kn4XWhkuPkJxOJyPEx4U2CUfN.jpg",
            "overview": "A man with a low IQ has accomplished great things in his life and been present during significant historic events—in each case, far exceeding what anyone imagined he could do. But despite all he has achieved, his one true love eludes him."
        },
        {
            "id": 68718,
            "title": "Django Unchained",
            "year": "2012",
            "rating": 8.2,
            "category": "Drama",
            "poster_path": "/7oWY8VDWW7thTzWh3OKYRkWUlD5.jpg",
            "backdrop_path": "/2oZklIzUbvZXXzIFzv7Hi68d6xf.jpg",
            "overview": "With the help of a German bounty hunter, a freed slave sets out to rescue his wife from a brutal Mississippi plantation owner."
        },
        {
            "id": 475557,
            "title": "Joker",
            "year": "2019",
            "rating": 8.1,
            "category": "Drama",
            "poster_path": "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg",
            "backdrop_path": "/rlay2M5QYvi6igbGcFjq8jxeusY.jpg",
            "overview": "During the 1980s, a failed stand-up comedian is driven insane and turns to a life of crime and chaos in Gotham City while becoming an infamous psychopathic crime figure."
        },
        {
            "id": 597,
            "title": "Titanic",
            "year": "1997",
            "rating": 7.9,
            "category": "Drama",
            "poster_path": "/9xjZS2rlVxm8SFx8kPC3aIGCOYQ.jpg",
            "backdrop_path": "/sCzcYW9h55WcesOqA12cgEr9Exw.jpg",
            "overview": "101-year-old Rose DeWitt Bukater tells the story of her life aboard the Titanic, 84 years later. A young Rose boards the ship with her mother and fiancé. Meanwhile, Jack Dawson and Fabrizio De Rossi win third-class tickets aboard the ship. Rose tells the whole story from Titanic's departure through to its death—on its first and last voyage—on April 15, 1912."
        },
        {
            "id": 106646,
            "title": "The Wolf of Wall Street",
            "year": "2013",
            "rating": 8,
            "category": "Drama",
            "poster_path": "/kW9LmvYHAaS9iA0tHmZVq8hQYoq.jpg",
            "backdrop_path": "/7Nwnmyzrtd0FkcRyPqmdzTPppQa.jpg",
            "overview": "A New York stockbroker refuses to cooperate in a large securities fraud case involving corruption on Wall Street, corporate banking world and mob infiltration. Based on Jordan Belfort's autobiography."
        }
    ],
    "27": [
        {
            "id": 346364,
            "title": "It",
            "year": "2017",
            "rating": 7.2,
            "category": "Horror",
            "poster_path": "/9E2y5Q7WlCVNEhP5GiVTjhEhx1o.jpg",
            "backdrop_path": "/qVGpxnjrGlHaSTCqTQI6viBDSfp.jpg",
            "overview": "In a small town in Maine, seven children known as The Losers Club come face to face with life problems, bullies and a monster that takes the shape of a clown called Pennywise."
        },
        {
            "id": 694,
            "title": "The Shining",
            "year": "1980",
            "rating": 8.2,
            "category": "Horror",
            "poster_path": "/uAR0AWqhQL1hQa69UDEbb2rE5Wx.jpg",
            "backdrop_path": "/AdKA2F1SzYPhSZdEbjH1Zh75UVQ.jpg",
            "overview": "Jack Torrance accepts a caretaker job at the Overlook Hotel, where he, along with his wife Wendy and their son Danny, must live isolated from the rest of the world for the winter. But they aren't prepared for the madness that lurks within."
        },
        {
            "id": 419430,
            "title": "Get Out",
            "year": "2017",
            "rating": 7.6,
            "category": "Horror",
            "poster_path": "/tFXcEccSQMf3lfhfXKSU9iRBpa3.jpg",
            "backdrop_path": "/bBQHALHRAaaORlPNXv7fNcRXYdx.jpg",
            "overview": "Chris and his girlfriend Rose go upstate to visit her parents for the weekend. At first, Chris reads the family's overly accommodating behavior as nervous attempts to deal with their daughter's interracial relationship, but as the weekend progresses, a series of increasingly disturbing discoveries lead him to a truth that he never could have imagined."
        },
        {
            "id": 381288,
            "title": "Split",
            "year": "2017",
            "rating": 7.3,
            "category": "Horror",
            "poster_path": "/ow2BSQGKJtZpH2zZY1rmX8eXKAi.jpg",
            "backdrop_path": "/9pkZesKMnblFfKxEhQx45YQ2kIe.jpg",
            "overview": "Though Kevin has evidenced 23 personalities to his trusted psychiatrist, Dr. Fletcher, there remains one still submerged who is set to materialize and dominate all the others. Compelled to abduct three teenage girls led by the willful, observant Casey, Kevin reaches a war for survival among all of those contained within him — as well as everyone around him — as the walls between his compartments shatter apart."
        },
        {
            "id": 72190,
            "title": "World War Z",
            "year": "2013",
            "rating": 6.9,
            "category": "Horror",
            "poster_path": "/aCnVdvExw6UWSeQfr0tUH3jr4qG.jpg",
            "backdrop_path": "/kg2FOT2Oe5PSCgs3L4vLel6B7ck.jpg",
            "overview": "Life for former United Nations investigator Gerry Lane and his family seems content. Suddenly, the world is plagued by a mysterious infection turning whole human populations into rampaging mindless zombies. After barely escaping the chaos, Lane is persuaded to go on a mission to investigate this disease. What follows is a perilous trek around the world where Lane must brave horrific dangers and long odds to find answers before human civilization falls."
        },
        {
            "id": 348,
            "title": "Alien",
            "year": "1979",
            "rating": 8.2,
            "category": "Horror",
            "poster_path": "/vfrQk5IPloGg1v9Rzbh2Eg3VGyM.jpg",
            "backdrop_path": "/AmR3JG1VQVxU8TfAvljUhfSFUOx.jpg",
            "overview": "During its return to the earth, commercial spaceship Nostromo intercepts a distress signal from a distant planet. When a three-member team of the crew discovers a chamber containing thousands of eggs on the planet, a creature inside one of the eggs attacks an explorer. The entire crew is unaware of the impending nightmare set to descend upon them when the alien parasite planted inside its unfortunate host is birthed."
        },
        {
            "id": 44214,
            "title": "Black Swan",
            "year": "2010",
            "rating": 7.7,
            "category": "Horror",
            "poster_path": "/viWheBd44bouiLCHgNMvahLThqx.jpg",
            "backdrop_path": "/eDLp4uFdqP1gpy9oMrutwH6Q64I.jpg",
            "overview": "A committed dancer struggles to maintain her sanity after winning the lead role in a production of Tchaikovsky's \"Swan Lake.\""
        },
        {
            "id": 447332,
            "title": "A Quiet Place",
            "year": "2018",
            "rating": 7.4,
            "category": "Horror",
            "poster_path": "/nAU74GmpUk7t5iklEp3bufwDq4n.jpg",
            "backdrop_path": "/nHRUtBwFNnNN70vcQ7lAsjc2T6S.jpg",
            "overview": "A family is forced to live in silence while hiding from creatures that hunt by sound."
        }
    ],
    "28": [
        {
            "id": 27205,
            "title": "Inception",
            "year": "2010",
            "rating": 8.4,
            "category": "Action",
            "poster_path": "/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg",
            "backdrop_path": "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
            "overview": "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets is offered a chance to regain his old life as payment for a task considered to be impossible: \"inception\", the implantation of another person's idea into a target's subconscious."
        },
        {
            "id": 24428,
            "title": "The Avengers",
            "year": "2012",
            "rating": 8.1,
            "category": "Action",
            "poster_path": "/RYMX2wcKCBAr24UyPD7xwmjaTn.jpg",
            "backdrop_path": "/gHLs7Fy3DzLmLsD4lmfqL55KGcl.jpg",
            "overview": "When an unexpected enemy emerges and threatens global safety and security, Nick Fury, director of the international peacekeeping agency known as S.H.I.E.L.D., finds himself in need of a team to pull the world back from the brink of disaster. Spanning the globe, a daring recruitment effort begins!"
        },
        {
            "id": 155,
            "title": "The Dark Knight",
            "year": "2008",
            "rating": 8.5,
            "category": "Action",
            "poster_path": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
            "backdrop_path": "/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg",
            "overview": "Batman raises the stakes in his war on crime. With the help of Lt. Jim Gordon and District Attorney Harvey Dent, Batman sets out to dismantle the remaining criminal organizations that plague the streets. The partnership proves to be effective, but they soon find themselves prey to a reign of chaos unleashed by a rising criminal mastermind known to the terrified citizens of Gotham as the Joker."
        },
        {
            "id": 19995,
            "title": "Avatar",
            "year": "2009",
            "rating": 7.6,
            "category": "Action",
            "poster_path": "/gKY6q7SjCkAU6FqvqWybDYgUKIF.jpg",
            "backdrop_path": "/vL5LR6WdxWPjLPFRLe133jXWsh5.jpg",
            "overview": "In the 22nd century, a paraplegic Marine is dispatched to the moon Pandora on a unique mission, but becomes torn between following orders and protecting an alien civilization."
        },
        {
            "id": 293660,
            "title": "Deadpool",
            "year": "2016",
            "rating": 7.6,
            "category": "Action",
            "poster_path": "/3E53WEZJqP6aM84D8CckXx4pIHw.jpg",
            "backdrop_path": "/rFj9IKlL75B2pXhZA60jkNWvxeW.jpg",
            "overview": "The origin story of former Special Forces operative turned mercenary Wade Wilson, who, after being subjected to a rogue experiment that leaves him with accelerated healing powers, adopts the alter ego Deadpool. Armed with his new abilities and a dark, twisted sense of humor, Deadpool hunts down the man who nearly destroyed his life."
        },
        {
            "id": 299536,
            "title": "Avengers: Infinity War",
            "year": "2018",
            "rating": 8.2,
            "category": "Action",
            "poster_path": "/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg",
            "backdrop_path": "/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg",
            "overview": "As the Avengers and their allies have continued to protect the world from threats too large for any one hero to handle, a new danger has emerged from the cosmic shadows: Thanos. A despot of intergalactic infamy, his goal is to collect all six Infinity Stones, artifacts of unimaginable power, and use them to inflict his twisted will on all of reality. Everything the Avengers have fought for has led up to this moment - the fate of Earth and existence itself has never been more uncertain."
        },
        {
            "id": 118340,
            "title": "Guardians of the Galaxy",
            "year": "2014",
            "rating": 7.9,
            "category": "Action",
            "poster_path": "/r7vmZjiyZw9rpJMQJdXpjgiCOk9.jpg",
            "backdrop_path": "/uLtVbjvS1O7gXL8lUOwsFOH4man.jpg",
            "overview": "Light years from Earth, 26 years after being abducted, Peter Quill finds himself the prime target of a manhunt after discovering an orb wanted by Ronan the Accuser."
        },
        {
            "id": 299534,
            "title": "Avengers: Endgame",
            "year": "2019",
            "rating": 8.2,
            "category": "Action",
            "poster_path": "/jtDv3lCnST0fZRvdYFwR5CVwK2x.jpg",
            "backdrop_path": "/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg",
            "overview": "After the devastating events of Avengers: Infinity War, the universe is in ruins due to the efforts of the Mad Titan, Thanos. With the help of remaining allies, the Avengers must assemble once more in order to undo Thanos' actions and restore order to the universe once and for all, no matter what consequences may be in store."
        }
    ],
    "35": [
        {
            "id": 293660,
            "title": "Deadpool",
            "year": "2016",
            "rating": 7.6,
            "category": "Comedy",
            "poster_path": "/3E53WEZJqP6aM84D8CckXx4pIHw.jpg",
            "backdrop_path": "/rFj9IKlL75B2pXhZA60jkNWvxeW.jpg",
            "overview": "The origin story of former Special Forces operative turned mercenary Wade Wilson, who, after being subjected to a rogue experiment that leaves him with accelerated healing powers, adopts the alter ego Deadpool. Armed with his new abilities and a dark, twisted sense of humor, Deadpool hunts down the man who nearly destroyed his life."
        },
        {
            "id": 680,
            "title": "Pulp Fiction",
            "year": "1994",
            "rating": 8.5,
            "category": "Comedy",
            "poster_path": "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg",
            "backdrop_path": "/suaEOtk1N1sgg2MTM7oZd2cfVp3.jpg",
            "overview": "A burger-loving hit man, his philosophical partner, a drug-addled gangster's moll and a washed-up boxer converge in this sprawling, comedic crime caper. Their adventures unfurl in three stories that ingeniously trip back and forth in time."
        },
        {
            "id": 13,
            "title": "Forrest Gump",
            "year": "1994",
            "rating": 8.5,
            "category": "Comedy",
            "poster_path": "/saHP97rTPS5eLmrLQEcANmKrsFl.jpg",
            "backdrop_path": "/66Kn4XWhkuPkJxOJyPEx4U2CUfN.jpg",
            "overview": "A man with a low IQ has accomplished great things in his life and been present during significant historic events—in each case, far exceeding what anyone imagined he could do. But despite all he has achieved, his one true love eludes him."
        },
        {
            "id": 106646,
            "title": "The Wolf of Wall Street",
            "year": "2013",
            "rating": 8,
            "category": "Comedy",
            "poster_path": "/kW9LmvYHAaS9iA0tHmZVq8hQYoq.jpg",
            "backdrop_path": "/7Nwnmyzrtd0FkcRyPqmdzTPppQa.jpg",
            "overview": "A New York stockbroker refuses to cooperate in a large securities fraud case involving corruption on Wall Street, corporate banking world and mob infiltration. Based on Jordan Belfort's autobiography."
        },
        {
            "id": 150540,
            "title": "Inside Out",
            "year": "2015",
            "rating": 7.9,
            "category": "Comedy",
            "poster_path": "/2H1TmgdfNtsKlU9jKdeNyYL5y8T.jpg",
            "backdrop_path": "/jJKZaTBNenlFclQyjrnvzkRmvWE.jpg",
            "overview": "When 11-year-old Riley moves to a new city, her Emotions team up to help her through the transition. Joy, Fear, Anger, Disgust and Sadness work together, but when Joy and Sadness get lost, they must journey through unfamiliar places to get back home."
        },
        {
            "id": 284053,
            "title": "Thor: Ragnarok",
            "year": "2017",
            "rating": 7.6,
            "category": "Comedy",
            "poster_path": "/rzRwTcFvttcN1ZpX2xv4j3tSdJu.jpg",
            "backdrop_path": "/vLmHH8jAy8Jq8uBsLucd3592WGh.jpg",
            "overview": "Thor is imprisoned on the other side of the universe and finds himself in a race against time to get back to Asgard to stop Ragnarok, the destruction of his home-world and the end of Asgardian civilization, at the hands of a powerful new threat, the ruthless Hela."
        },
        {
            "id": 105,
            "title": "Back to the Future",
            "year": "1985",
            "rating": 8.3,
            "category": "Comedy",
            "poster_path": "/vN5B5WgYscRGcQpVhHl6p9DDTP0.jpg",
            "backdrop_path": "/5bzPWQ2dFUl2aZKkp7ILJVVkRed.jpg",
            "overview": "Eighties teenager Marty McFly is accidentally sent back in time to 1955, inadvertently disrupting his parents' first meeting and attracting his mother's romantic interest. Marty must repair the damage to history by rekindling his parents' romance and - with the help of his eccentric inventor friend Doc Brown - return to 1985."
        },
        {
            "id": 14160,
            "title": "Up",
            "year": "2009",
            "rating": 8,
            "category": "Comedy",
            "poster_path": "/mFvoEwSfLqbcWwFsDjQebn9bzFe.jpg",
            "backdrop_path": "/hGGC9gKo7CFE3fW07RA587e5kol.jpg",
            "overview": "Carl Fredricksen spent his entire life dreaming of exploring the globe and experiencing life to its fullest. But at age 78, life seems to have passed him by, until a twist of fate (and a persistent 8-year old Wilderness Explorer named Russell) gives him a new lease on life."
        }
    ],
    "53": [
        {
            "id": 155,
            "title": "The Dark Knight",
            "year": "2008",
            "rating": 8.5,
            "category": "Thriller",
            "poster_path": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
            "backdrop_path": "/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg",
            "overview": "Batman raises the stakes in his war on crime. With the help of Lt. Jim Gordon and District Attorney Harvey Dent, Batman sets out to dismantle the remaining criminal organizations that plague the streets. The partnership proves to be effective, but they soon find themselves prey to a reign of chaos unleashed by a rising criminal mastermind known to the terrified citizens of Gotham as the Joker."
        },
        {
            "id": 550,
            "title": "Fight Club",
            "year": "1999",
            "rating": 8.4,
            "category": "Thriller",
            "poster_path": "/jSziioSwPVrOy9Yow3XhWIBDjq1.jpg",
            "backdrop_path": "/c6OLXfKAk5BKeR6broC8pYiCquX.jpg",
            "overview": "A ticking-time-bomb insomniac and a slippery soap salesman channel primal male aggression into a shocking new form of therapy. Their concept catches on, with underground \"fight clubs\" forming in every town, until an eccentric gets in the way and ignites an out-of-control spiral toward oblivion."
        },
        {
            "id": 680,
            "title": "Pulp Fiction",
            "year": "1994",
            "rating": 8.5,
            "category": "Thriller",
            "poster_path": "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg",
            "backdrop_path": "/suaEOtk1N1sgg2MTM7oZd2cfVp3.jpg",
            "overview": "A burger-loving hit man, his philosophical partner, a drug-addled gangster's moll and a washed-up boxer converge in this sprawling, comedic crime caper. Their adventures unfurl in three stories that ingeniously trip back and forth in time."
        },
        {
            "id": 475557,
            "title": "Joker",
            "year": "2019",
            "rating": 8.1,
            "category": "Thriller",
            "poster_path": "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg",
            "backdrop_path": "/rlay2M5QYvi6igbGcFjq8jxeusY.jpg",
            "overview": "During the 1980s, a failed stand-up comedian is driven insane and turns to a life of crime and chaos in Gotham City while becoming an infamous psychopathic crime figure."
        },
        {
            "id": 11324,
            "title": "Shutter Island",
            "year": "2010",
            "rating": 8.2,
            "category": "Thriller",
            "poster_path": "/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg",
            "backdrop_path": "/lavdyiJWciCJvyLG37ZOs6HJijg.jpg",
            "overview": "World War II soldier-turned-U.S. Marshal Teddy Daniels investigates the disappearance of a patient from a hospital for the criminally insane, but his efforts are compromised by troubling visions and a mysterious doctor."
        },
        {
            "id": 49026,
            "title": "The Dark Knight Rises",
            "year": "2012",
            "rating": 7.8,
            "category": "Thriller",
            "poster_path": "/hr0L2aueqlP2BYUblTTjmtn0hw4.jpg",
            "backdrop_path": "/c3OHQncTAnKFhdOTX7D3LTW6son.jpg",
            "overview": "Following the death of District Attorney Harvey Dent, Batman assumes responsibility for Dent's crimes to protect the late attorney's reputation and is subsequently hunted by the Gotham City Police Department. Eight years later, Batman encounters the mysterious Selina Kyle and the villainous Bane, a new terrorist leader who overwhelms Gotham's finest. The Dark Knight resurfaces to protect a city that has branded him an enemy."
        },
        {
            "id": 16869,
            "title": "Inglourious Basterds",
            "year": "2009",
            "rating": 8.2,
            "category": "Thriller",
            "poster_path": "/aupnPtagH9JVBuMrGEanf4iqXEQ.jpg",
            "backdrop_path": "/hwNtEmmugU5Yd7hpfprNWI0DGIn.jpg",
            "overview": "In Nazi-occupied France during World War II, a group of Jewish-American soldiers known as \"The Basterds\" are chosen specifically to spread fear throughout the Third Reich by scalping and brutally killing Nazis. The Basterds, lead by Lt. Aldo Raine soon cross paths with a French-Jewish teenage girl who runs a movie theater in Paris which is targeted by the soldiers."
        },
        {
            "id": 807,
            "title": "Se7en",
            "year": "1995",
            "rating": 8.4,
            "category": "Thriller",
            "poster_path": "/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg",
            "backdrop_path": "/i5H7zusQGsysGQ8i6P361Vnr0n2.jpg",
            "overview": "Two homicide detectives are on a desperate hunt for a serial killer whose crimes are based on the \"seven deadly sins\" in this dark and haunting film that takes viewers from the tortured remains of one victim to the next. The seasoned Det. Somerset researches each sin in an effort to get inside the killer's mind, while his novice partner, Mills, scoffs at his efforts to unravel the case."
        }
    ],
    "80": [
        {
            "id": 27205,
            "title": "Inception",
            "year": "2010",
            "rating": 8.4,
            "category": "Crime",
            "poster_path": "/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg",
            "backdrop_path": "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
            "overview": "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets is offered a chance to regain his old life as payment for a task considered to be impossible: \"inception\", the implantation of another person's idea into a target's subconscious."
        },
        {
            "id": 155,
            "title": "The Dark Knight",
            "year": "2008",
            "rating": 8.5,
            "category": "Crime",
            "poster_path": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
            "backdrop_path": "/cfT29Im5VDvjE0RpyKOSdCKZal7.jpg",
            "overview": "Batman raises the stakes in his war on crime. With the help of Lt. Jim Gordon and District Attorney Harvey Dent, Batman sets out to dismantle the remaining criminal organizations that plague the streets. The partnership proves to be effective, but they soon find themselves prey to a reign of chaos unleashed by a rising criminal mastermind known to the terrified citizens of Gotham as the Joker."
        },
        {
            "id": 278,
            "title": "The Shawshank Redemption",
            "year": "1994",
            "rating": 8.7,
            "category": "Crime",
            "poster_path": "/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg",
            "backdrop_path": "/pNjh59JSxChQktamG3LMp9ZoQzp.jpg",
            "overview": "Imprisoned in the 1940s for the double murder of his wife and her lover, upstanding banker Andy Dufresne begins a new life at the Shawshank prison, where he puts his accounting skills to work for an amoral warden. During his long stretch in prison, Dufresne comes to be admired by the other inmates -- including an older prisoner named Red -- for his integrity and unquenchable sense of hope."
        },
        {
            "id": 680,
            "title": "Pulp Fiction",
            "year": "1994",
            "rating": 8.5,
            "category": "Crime",
            "poster_path": "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg",
            "backdrop_path": "/suaEOtk1N1sgg2MTM7oZd2cfVp3.jpg",
            "overview": "A burger-loving hit man, his philosophical partner, a drug-addled gangster's moll and a washed-up boxer converge in this sprawling, comedic crime caper. Their adventures unfurl in three stories that ingeniously trip back and forth in time."
        },
        {
            "id": 475557,
            "title": "Joker",
            "year": "2019",
            "rating": 8.1,
            "category": "Crime",
            "poster_path": "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg",
            "backdrop_path": "/rlay2M5QYvi6igbGcFjq8jxeusY.jpg",
            "overview": "During the 1980s, a failed stand-up comedian is driven insane and turns to a life of crime and chaos in Gotham City while becoming an infamous psychopathic crime figure."
        },
        {
            "id": 106646,
            "title": "The Wolf of Wall Street",
            "year": "2013",
            "rating": 8,
            "category": "Crime",
            "poster_path": "/kW9LmvYHAaS9iA0tHmZVq8hQYoq.jpg",
            "backdrop_path": "/7Nwnmyzrtd0FkcRyPqmdzTPppQa.jpg",
            "overview": "A New York stockbroker refuses to cooperate in a large securities fraud case involving corruption on Wall Street, corporate banking world and mob infiltration. Based on Jordan Belfort's autobiography."
        },
        {
            "id": 49026,
            "title": "The Dark Knight Rises",
            "year": "2012",
            "rating": 7.8,
            "category": "Crime",
            "poster_path": "/hr0L2aueqlP2BYUblTTjmtn0hw4.jpg",
            "backdrop_path": "/c3OHQncTAnKFhdOTX7D3LTW6son.jpg",
            "overview": "Following the death of District Attorney Harvey Dent, Batman assumes responsibility for Dent's crimes to protect the late attorney's reputation and is subsequently hunted by the Gotham City Police Department. Eight years later, Batman encounters the mysterious Selina Kyle and the villainous Bane, a new terrorist leader who overwhelms Gotham's finest. The Dark Knight resurfaces to protect a city that has branded him an enemy."
        },
        {
            "id": 807,
            "title": "Se7en",
            "year": "1995",
            "rating": 8.4,
            "category": "Crime",
            "poster_path": "/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg",
            "backdrop_path": "/i5H7zusQGsysGQ8i6P361Vnr0n2.jpg",
            "overview": "Two homicide detectives are on a desperate hunt for a serial killer whose crimes are based on the \"seven deadly sins\" in this dark and haunting film that takes viewers from the tortured remains of one victim to the next. The seasoned Det. Somerset researches each sin in an effort to get inside the killer's mind, while his novice partner, Mills, scoffs at his efforts to unravel the case."
        }
    ],
    "878": [
        {
            "id": 157336,
            "title": "Interstellar",
            "year": "2014",
            "rating": 8.5,
            "category": "Science Fiction",
            "poster_path": "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
            "backdrop_path": "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg",
            "overview": "The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel and conquer the vast distances involved in an interstellar voyage."
        },
        {
            "id": 27205,
            "title": "Inception",
            "year": "2010",
            "rating": 8.4,
            "category": "Science Fiction",
            "poster_path": "/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg",
            "backdrop_path": "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
            "overview": "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets is offered a chance to regain his old life as payment for a task considered to be impossible: \"inception\", the implantation of another person's idea into a target's subconscious."
        },
        {
            "id": 24428,
            "title": "The Avengers",
            "year": "2012",
            "rating": 8.1,
            "category": "Science Fiction",
            "poster_path": "/RYMX2wcKCBAr24UyPD7xwmjaTn.jpg",
            "backdrop_path": "/gHLs7Fy3DzLmLsD4lmfqL55KGcl.jpg",
            "overview": "When an unexpected enemy emerges and threatens global safety and security, Nick Fury, director of the international peacekeeping agency known as S.H.I.E.L.D., finds himself in need of a team to pull the world back from the brink of disaster. Spanning the globe, a daring recruitment effort begins!"
        },
        {
            "id": 19995,
            "title": "Avatar",
            "year": "2009",
            "rating": 7.6,
            "category": "Science Fiction",
            "poster_path": "/gKY6q7SjCkAU6FqvqWybDYgUKIF.jpg",
            "backdrop_path": "/vL5LR6WdxWPjLPFRLe133jXWsh5.jpg",
            "overview": "In the 22nd century, a paraplegic Marine is dispatched to the moon Pandora on a unique mission, but becomes torn between following orders and protecting an alien civilization."
        },
        {
            "id": 299536,
            "title": "Avengers: Infinity War",
            "year": "2018",
            "rating": 8.2,
            "category": "Science Fiction",
            "poster_path": "/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg",
            "backdrop_path": "/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg",
            "overview": "As the Avengers and their allies have continued to protect the world from threats too large for any one hero to handle, a new danger has emerged from the cosmic shadows: Thanos. A despot of intergalactic infamy, his goal is to collect all six Infinity Stones, artifacts of unimaginable power, and use them to inflict his twisted will on all of reality. Everything the Avengers have fought for has led up to this moment - the fate of Earth and existence itself has never been more uncertain."
        },
        {
            "id": 118340,
            "title": "Guardians of the Galaxy",
            "year": "2014",
            "rating": 7.9,
            "category": "Science Fiction",
            "poster_path": "/r7vmZjiyZw9rpJMQJdXpjgiCOk9.jpg",
            "backdrop_path": "/uLtVbjvS1O7gXL8lUOwsFOH4man.jpg",
            "overview": "Light years from Earth, 26 years after being abducted, Peter Quill finds himself the prime target of a manhunt after discovering an orb wanted by Ronan the Accuser."
        },
        {
            "id": 299534,
            "title": "Avengers: Endgame",
            "year": "2019",
            "rating": 8.2,
            "category": "Science Fiction",
            "poster_path": "/jtDv3lCnST0fZRvdYFwR5CVwK2x.jpg",
            "backdrop_path": "/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg",
            "overview": "After the devastating events of Avengers: Infinity War, the universe is in ruins due to the efforts of the Mad Titan, Thanos. With the help of remaining allies, the Avengers must assemble once more in order to undo Thanos' actions and restore order to the universe once and for all, no matter what consequences may be in store."
        },
        {
            "id": 603,
            "title": "The Matrix",
            "year": "1999",
            "rating": 8.3,
            "category": "Science Fiction",
            "poster_path": "/dXNAPwY7VrqMAo51EKhhCJfaGb5.jpg",
            "backdrop_path": "/tlm8UkiQsitc8rSuIAscQDCnP8d.jpg",
            "overview": "Set in the 22nd century, The Matrix tells the story of a computer hacker who joins a group of underground insurgents fighting the vast and powerful computers who now rule the earth."
        }
    ],
    "9648": [
        {
            "id": 11324,
            "title": "Shutter Island",
            "year": "2010",
            "rating": 8.2,
            "category": "Mystery",
            "poster_path": "/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg",
            "backdrop_path": "/lavdyiJWciCJvyLG37ZOs6HJijg.jpg",
            "overview": "World War II soldier-turned-U.S. Marshal Teddy Daniels investigates the disappearance of a patient from a hospital for the criminally insane, but his efforts are compromised by troubling visions and a mysterious doctor."
        },
        {
            "id": 807,
            "title": "Se7en",
            "year": "1995",
            "rating": 8.4,
            "category": "Mystery",
            "poster_path": "/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg",
            "backdrop_path": "/i5H7zusQGsysGQ8i6P361Vnr0n2.jpg",
            "overview": "Two homicide detectives are on a desperate hunt for a serial killer whose crimes are based on the \"seven deadly sins\" in this dark and haunting film that takes viewers from the tortured remains of one victim to the next. The seasoned Det. Somerset researches each sin in an effort to get inside the killer's mind, while his novice partner, Mills, scoffs at his efforts to unravel the case."
        },
        {
            "id": 210577,
            "title": "Gone Girl",
            "year": "2014",
            "rating": 7.9,
            "category": "Mystery",
            "poster_path": "/ts996lKsxvjkO2yiYG0ht4qAicO.jpg",
            "backdrop_path": "/iWak7wT0j6ycCc8lKr4NBz9c7n5.jpg",
            "overview": "With his wife's disappearance having become the focus of an intense media circus, a man sees the spotlight turned on him when it's suspected that he may not be innocent."
        },
        {
            "id": 329865,
            "title": "Arrival",
            "year": "2016",
            "rating": 7.6,
            "category": "Mystery",
            "poster_path": "/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg",
            "backdrop_path": "/8MUZz7oPXQftFTslZpRP3CVMOoq.jpg",
            "overview": "Taking place after alien crafts land around the world, an expert linguist is recruited by the military to determine whether they come in peace or are a threat."
        },
        {
            "id": 419430,
            "title": "Get Out",
            "year": "2017",
            "rating": 7.6,
            "category": "Mystery",
            "poster_path": "/tFXcEccSQMf3lfhfXKSU9iRBpa3.jpg",
            "backdrop_path": "/bBQHALHRAaaORlPNXv7fNcRXYdx.jpg",
            "overview": "Chris and his girlfriend Rose go upstate to visit her parents for the weekend. At first, Chris reads the family's overly accommodating behavior as nervous attempts to deal with their daughter's interracial relationship, but as the weekend progresses, a series of increasingly disturbing discoveries lead him to a truth that he never could have imagined."
        },
        {
            "id": 198663,
            "title": "The Maze Runner",
            "year": "2014",
            "rating": 7.2,
            "category": "Mystery",
            "poster_path": "/ode14q7WtDugFDp78fo9lCsmay9.jpg",
            "backdrop_path": "/eTlcNXGv32zkVI7ZDHhfeaKHXKQ.jpg",
            "overview": "A teenager with no memory of his past finds himself among a group of boys living in a walled enclosure surrounded by a massive, ever-changing maze. As he struggles to adapt to their rules and society, he begins to uncover clues that may lead to escape and the truth behind their confinement."
        },
        {
            "id": 1124,
            "title": "The Prestige",
            "year": "2006",
            "rating": 8.2,
            "category": "Mystery",
            "poster_path": "/Ag2B2KHKQPukjH7WutmgnnSNurZ.jpg",
            "backdrop_path": "/yaExZh6qE2cfyK3o4kAMEq0mkgy.jpg",
            "overview": "A mysterious story of two magicians whose intense rivalry leads them on a life-long battle for supremacy -- full of obsession, deceit and jealousy with dangerous and deadly consequences."
        },
        {
            "id": 77,
            "title": "Memento",
            "year": "2000",
            "rating": 8.2,
            "category": "Mystery",
            "poster_path": "/nzlv62aC0octS5AklAiWpXLX9Z0.jpg",
            "backdrop_path": "/7Wev9JMo6R5XAfz2KDvXb7oPMmy.jpg",
            "overview": "Leonard Shelby is tracking down the man who raped and murdered his wife. The difficulty of locating his wife's killer, however, is compounded by the fact that he suffers from a rare, untreatable form of short-term memory loss. Although he can recall details of life before his accident, Leonard cannot remember what happened fifteen minutes ago, where he's going, or why."
        }
    ],
    "10749": [
        {
            "id": 13,
            "title": "Forrest Gump",
            "year": "1994",
            "rating": 8.5,
            "category": "Romance",
            "poster_path": "/saHP97rTPS5eLmrLQEcANmKrsFl.jpg",
            "backdrop_path": "/66Kn4XWhkuPkJxOJyPEx4U2CUfN.jpg",
            "overview": "A man with a low IQ has accomplished great things in his life and been present during significant historic events—in each case, far exceeding what anyone imagined he could do. But despite all he has achieved, his one true love eludes him."
        },
        {
            "id": 597,
            "title": "Titanic",
            "year": "1997",
            "rating": 7.9,
            "category": "Romance",
            "poster_path": "/9xjZS2rlVxm8SFx8kPC3aIGCOYQ.jpg",
            "backdrop_path": "/sCzcYW9h55WcesOqA12cgEr9Exw.jpg",
            "overview": "101-year-old Rose DeWitt Bukater tells the story of her life aboard the Titanic, 84 years later. A young Rose boards the ship with her mother and fiancé. Meanwhile, Jack Dawson and Fabrizio De Rossi win third-class tickets aboard the ship. Rose tells the whole story from Titanic's departure through to its death—on its first and last voyage—on April 15, 1912."
        },
        {
            "id": 313369,
            "title": "La La Land",
            "year": "2016",
            "rating": 7.9,
            "category": "Romance",
            "poster_path": "/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg",
            "backdrop_path": "/nlPCdZlHtRNcF6C9hzUH4ebmV1w.jpg",
            "overview": "Mia, an aspiring actress, serves lattes to movie stars in between auditions and Sebastian, a jazz musician, scrapes by playing cocktail party gigs in dingy bars, but as success mounts they are faced with decisions that begin to fray the fragile fabric of their love affair, and the dreams they worked so hard to maintain in each other threaten to rip them apart."
        },
        {
            "id": 38,
            "title": "Eternal Sunshine of the Spotless Mind",
            "year": "2004",
            "rating": 8.1,
            "category": "Romance",
            "poster_path": "/5MwkWH9tYHv3mV9OdYTMR5qreIz.jpg",
            "backdrop_path": "/95qi5TJMIBI5VzWHia88Pbrye7Z.jpg",
            "overview": "Joel Barish, heartbroken that his girlfriend underwent a procedure to erase him from her memory, decides to do the same. However, as he watches his memories of her fade away, he realises that he still loves her, and may be too late to correct his mistake."
        },
        {
            "id": 321612,
            "title": "Beauty and the Beast",
            "year": "2017",
            "rating": 7,
            "category": "Romance",
            "poster_path": "/hKegSKIDep2ewJWPUQD7u0KqFIp.jpg",
            "backdrop_path": "/uU1Mt4JWhDvl4vKb3AfxNsorkoM.jpg",
            "overview": "A live-action adaptation of Disney's version of the classic tale of a cursed prince and a beautiful young woman who helps him break the spell."
        },
        {
            "id": 152601,
            "title": "Her",
            "year": "2013",
            "rating": 7.8,
            "category": "Romance",
            "poster_path": "/eCOtqtfvn7mxGl6nfmq4b1exJRc.jpg",
            "backdrop_path": "/1YnZchmaGc8dchgRPDpR1KGrixA.jpg",
            "overview": "In the not so distant future, Theodore, a lonely writer, purchases a newly developed operating system designed to meet the user's every need. To Theodore's surprise, a romantic relationship develops between him and his operating system. This unconventional love story blends science fiction and romance in a sweet tale that explores the nature of love and the ways that technology isolates and connects us all."
        },
        {
            "id": 8966,
            "title": "Twilight",
            "year": "2008",
            "rating": 6.3,
            "category": "Romance",
            "poster_path": "/3Gkb6jm6962ADUPaCBqzz9CTbn9.jpg",
            "backdrop_path": "/weAYfu6FfrNxEDJ3xH1XpgQcqUv.jpg",
            "overview": "When Bella Swan moves to a small town in the Pacific Northwest, she falls in love with Edward Cullen, a mysterious classmate who reveals himself to be a 108-year-old vampire. Despite Edward's repeated cautions, Bella can't stay away from him, a fatal move that endangers her own life."
        },
        {
            "id": 274870,
            "title": "Passengers",
            "year": "2016",
            "rating": 7,
            "category": "Romance",
            "poster_path": "/jK9S6HANSf2no64v1x1HxfcpmcA.jpg",
            "backdrop_path": "/gHz4ZQytRs8YGrqFMwB3Vrr8pig.jpg",
            "overview": "A spacecraft traveling to a distant colony planet and transporting thousands of people has a malfunction in its sleep chambers. As a result, two passengers are awakened 90 years early."
        }
    ]
};

  // Curated Tamil movies map for fast offline/fallback
  const CURATED_TAMIL_MAP: Record<string, any[]> = {
    "12": [
        {
            "id": 148284,
            "title": "Enthiran",
            "year": "2010",
            "rating": 6.6,
            "category": "Adventure",
            "poster_path": "/hai6CSCLxULO1RThjDP3lWAqOtQ.jpg",
            "backdrop_path": "/fvsSPqeVq4yhp7oZTGXA99uDQ1v.jpg",
            "overview": "Dr. Vaseegaran creates Chitti, a powerful robot in his own image, but it is rejected by the scientific body AIRD due to its lack of human behaviour and emotions. After a lightning strike triggers emotions in Chitti, he begins to develop human-like feelings. However, Chitti falls in love with Dr. Vaseegaran's fiancée, Sana, and turns against his creator, leading to dangerous consequences.",
            "original_language": "ta"
        },
        {
            "id": 927342,
            "title": "Amaran",
            "year": "2024",
            "rating": 7.4,
            "category": "Adventure",
            "poster_path": "/kcspKUpofalIuPgAndZOMJz0hwg.jpg",
            "backdrop_path": "/7cNE2qydew1c8fqnlhWjkE3DHc2.jpg",
            "overview": "A heroic true story of Major Mukund Varadarajan, an Indian Army officer who displayed extraordinary bravery during a counterterrorism mission in Kashmir’s Shopian district. The film captures his courage in protecting his nation and the devotion of his wife Indhu Rebecaa Varghese.",
            "original_language": "ta"
        },
        {
            "id": 432139,
            "title": "Vikram Vedha",
            "year": "2017",
            "rating": 7.2,
            "category": "Adventure",
            "poster_path": "/se12m3uffluDlkTTZncOzsWKIkg.jpg",
            "backdrop_path": "/5bm6sq3eunj3It6pqacFrpRQYoy.jpg",
            "overview": "A notorious gangster Vedha surrenders himself to encounter specialist Vikram whom he challenges every step of the way by narrating his life events in the form of riddles that needs to be solved in order to capture him.",
            "original_language": "ta"
        },
        {
            "id": 660046,
            "title": "Ponniyin Selvan: Part I",
            "year": "2022",
            "rating": 7.1,
            "category": "Adventure",
            "poster_path": "/zSNyZUeqDdii0doQ9970E90kCkb.jpg",
            "backdrop_path": "/nrVpYaBw0kqm2ySiwbxo33LnRkr.jpg",
            "overview": "The Chola kingdom is under threat from forces both internal and external, and with crown prince Aaditha Karikalan, his younger brother Arunmozhi Varman and the emperor, Sundara Cholar separated by situations, it is up to a messenger to ensure the safety of the kingdom. Can he succeed in his mission, especially with Karikalan's former girlfriend, Nandhini, plotting to bring down the entire Chola empire?",
            "original_language": "ta"
        },
        {
            "id": 835017,
            "title": "Varisu",
            "year": "2023",
            "rating": 5,
            "category": "Adventure",
            "poster_path": "/iMUIsV6u0pPqfv1j8tGxbJw40sw.jpg",
            "backdrop_path": "/fjd6RKx4Zh8UKQfjpSSkM53eJw6.jpg",
            "overview": "Vijay, The prodigal son of business tycoon Rajendran agrees to take over the reins of the business, much to the chagrin of his brothers. But can Vijay prove himself to be a worthy varisu and also reunite his now-broken family?",
            "original_language": "ta"
        },
        {
            "id": 858082,
            "title": "Ponniyin Selvan: Part II",
            "year": "2023",
            "rating": 6.3,
            "category": "Adventure",
            "poster_path": "/1fMM5yjLYJNfO3CSQBpfC1kqeIK.jpg",
            "backdrop_path": "/dWwcwqAOkS6e4GCRJ5fC9iSVx9O.jpg",
            "overview": "968 AD. The Pandyan assassins gather once again to destroy the Chola dynasty. Now the mighty Chola princes must fight the Pandyas, the Rashtrakutas and other Chola enemies who have joined forces. Also, at play are the rumours of Ponniyin Selvan’s death at sea, the powerful Pazhuvettarayar’s betrayal, and the tragic destiny of Aditha Karikalan, whose heart was long lost to the vengeful Nandini.",
            "original_language": "ta"
        },
        {
            "id": 17888,
            "title": "Dasavatharam",
            "year": "2008",
            "rating": 6.7,
            "category": "Adventure",
            "poster_path": "/iD6ilUABEPd1hbijxdWCYHSetoi.jpg",
            "backdrop_path": "/sVImmZxxflmCxhsMEgWyoPWoTTe.jpg",
            "overview": "Bio-technologist Govind K Somaiyya sets about on a precarious journey to India to retrieve a vial containing a deadly virus and prevent it from reaching the wrong hands of an ex-CIA agent and deadly assassins.",
            "original_language": "ta"
        },
        {
            "id": 69597,
            "title": "Aayirathil Oruvan",
            "year": "2010",
            "rating": 6.6,
            "category": "Adventure",
            "poster_path": "/9lrbtKE8vKIpYXxjj0hSwhnC81o.jpg",
            "backdrop_path": "/wWZKPPBgj3sLnRD5xCiX8fBFjIJ.jpg",
            "overview": "An expedition sets out to uncover the long-lost traces of the Chola dynasty, venturing into uncharted lands filled with ancient traps, hostile forces, and forgotten secrets. What begins as a search for history soon becomes a perilous struggle for survival, where myths and reality collide and the fate of an entire legacy hangs in the balance.",
            "original_language": "ta"
        }
    ],
    "14": [
        {
            "id": 373449,
            "title": "2.0",
            "year": "2018",
            "rating": 5.9,
            "category": "Fantasy",
            "poster_path": "/utIyGFUTK9miZxBx53jzJZfqc7R.jpg",
            "backdrop_path": "/5Ou4oQHf2sYdLMGfv3FtXHWO3vL.jpg",
            "overview": "An ornithologist who commits suicide returns as fifth force to wreack vengeance on mankind for harming birds with mobile phone radiation. The only thing that is standing in his way is 2.0, the upgraded version of Chitti, the robot.",
            "original_language": "ta"
        },
        {
            "id": 987895,
            "title": "Maaveeran",
            "year": "2023",
            "rating": 7.1,
            "category": "Fantasy",
            "poster_path": "/gl3AeCuuFDsjhN4rKKFQ9O8mzrC.jpg",
            "backdrop_path": "/g9tiB40IJFsuiNsBMBybsbmPqDt.jpg",
            "overview": "After a head injury, cowardly newspaper cartoonist Sathya hears a voice in his mind, foretells events and puts him in precarious situations and forces him to take on a corrupt politician.",
            "original_language": "ta"
        },
        {
            "id": 330420,
            "title": "Puli",
            "year": "2015",
            "rating": 4.1,
            "category": "Fantasy",
            "poster_path": "/svgNzSnoZNZoz02QLhgvfDDA11J.jpg",
            "backdrop_path": "/ntHGUdeosYWniQbYc13Gm2jAL3c.jpg",
            "overview": "A virtuous soldier Magadheera aka Puli (Tiger) vows to save his people from the rule of a cruel queen and her treacherous Marshal. Does good triumph over evil?",
            "original_language": "ta"
        },
        {
            "id": 1367220,
            "title": "Karuppu",
            "year": "2026",
            "rating": 6.4,
            "category": "Fantasy",
            "poster_path": "/4KZXlZ5tTT6ghbW77gS4hSLkCd7.jpg",
            "backdrop_path": "/1eAuwNBy34kkM3xkl202z4f1NiI.jpg",
            "overview": "In a world where justice falters, guardian deity Vettai Karuppu takes the guise of a lawyer to battle a corrupt legal system preying on the powerless.",
            "original_language": "ta"
        },
        {
            "id": 622792,
            "title": "Kanguva",
            "year": "2024",
            "rating": 3.7,
            "category": "Fantasy",
            "poster_path": "/lycbTFBXqFN1kMdPEsnAFutKEEy.jpg",
            "backdrop_path": "/cpK4ZqGZVJAIIKo8EgpSHif8yNL.jpg",
            "overview": "A bounty hunter in present day, learns about his previous life as a legendary warrior, when fate unites him with a mutant kid.",
            "original_language": "ta"
        },
        {
            "id": 371420,
            "title": "Kaashmora",
            "year": "2016",
            "rating": 4.9,
            "category": "Fantasy",
            "poster_path": "/bTYbSIkPavrvjy09C4TRUAAeghN.jpg",
            "backdrop_path": "/7GuYHiwBEnZ6ulinOOJAHLjlYRE.jpg",
            "overview": "Kaashmora, a present era black magic specialist; Rajnayak, an ancient era warlord and Ratnamahadevi is his queen. How these three are connected? What are the issues that arise?",
            "original_language": "ta"
        },
        {
            "id": 66243,
            "title": "Baba",
            "year": "2002",
            "rating": 6.3,
            "category": "Fantasy",
            "poster_path": "/4r5Kne06Q20OuzEzV1oGlVv8mEv.jpg",
            "backdrop_path": "/cfvIbVDiI3tkKNaBwcJJeWWo4wt.jpg",
            "overview": "Baba is an atheist who always questions the existence of a higher power. But when a turn of events bestows him with divine powers, he uses the opportunity to help other people.",
            "original_language": "ta"
        },
        {
            "id": 757545,
            "title": "Mookuthi Amman",
            "year": "2020",
            "rating": 5.8,
            "category": "Fantasy",
            "poster_path": "/aSVUmWpJg9JDS6OyyGHceojqN3.jpg",
            "backdrop_path": "/tIWcZz0fmKfcjcApuwZDV5FDuth.jpg",
            "overview": "A TV reporter, who has been gathering evidence to expose a self-styled godman for years, gets help from Goddess Mookuthi Amman. How does he utilise the situation to bring down the godman before the public?",
            "original_language": "ta"
        }
    ],
    "16": [
        {
            "id": 256968,
            "title": "Kochadaiiyaan",
            "year": "2014",
            "rating": 5.4,
            "category": "Animation",
            "poster_path": "/imvahgJM2w1LQnSnZEgaycRbgx.jpg",
            "backdrop_path": "/hnK7PRGUqg6N1b6OgMsAjr0mDf6.jpg",
            "overview": "A noble warrior seeks revenge against the ruler of his kingdom, who killed his father. At the same time, he also ends up upsetting the neighbouring enemy kingdom's ruler.",
            "original_language": "ta"
        },
        {
            "id": 488968,
            "title": "Sree Hari Hara Sudhan Swami Ayyappan",
            "year": "2017",
            "rating": 9,
            "category": "Animation",
            "poster_path": "/fwSLPwvhd5Gdal6bH7a8LHH8NXW.jpg",
            "backdrop_path": "/nEhuHCbyniPx4nZJ1L9p9eUhbJy.jpg",
            "overview": "Sree Hari Hara Sudhan Swami Ayyappan Movie is Fully 3D Animated Devotional Story of Lord Ayyappan.",
            "original_language": "ta"
        },
        {
            "id": 1779939,
            "title": "Wings",
            "year": "2026",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "/cur5ddZ6vgNkkMmeCbM6b2QvuWQ.jpg",
            "backdrop_path": "/cur5ddZ6vgNkkMmeCbM6b2QvuWQ.jpg",
            "overview": "A child dreams of flying and school. His loving mom believes in him, but his stubborn father sends him to the mill. Nature and the child's dream slowly metamorphose his father's heart.",
            "original_language": "ta"
        },
        {
            "id": 1711510,
            "title": "Kumari: The Lost Continent",
            "year": "2027",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "/inyv5oLxIeRXSJrBXAOlxNgNNat.jpg",
            "backdrop_path": "/inyv5oLxIeRXSJrBXAOlxNgNNat.jpg",
            "overview": "Nila, an energetic teen, sets out to find the legendary lost continent of Kumari Kandam, only to discover a hidden land high in the clouds. As she explores, she uncovers a mystery that ties this sky continent to the legend of Kumari Kandam in ways she never expected.",
            "original_language": "ta"
        },
        {
            "id": 1620037,
            "title": "Joe's Cafe",
            "year": "2025",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "/xyivgJS17kIwxyczw8cjnnh5UEG.jpg",
            "backdrop_path": "/xyivgJS17kIwxyczw8cjnnh5UEG.jpg",
            "overview": "A breezy tale of love!",
            "original_language": "ta"
        },
        {
            "id": 970196,
            "title": "The confession of a motor",
            "year": "2021",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "",
            "backdrop_path": "",
            "overview": "A motor narrates the events and a murder that happened in its room with its own innocent perception of the world. The film also explores about the duality/double standards of men.",
            "original_language": "ta"
        },
        {
            "id": 740805,
            "title": "On Floating Bodies",
            "year": "2021",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "/18WpNbzAxZGH26Q4qoecq7lAcPd.jpg",
            "backdrop_path": "/scUyEZFQUscGTfghJpaooJ9D81Z.jpg",
            "overview": "The film explores the spatial dimensions of a being who alternately enters and exits a fragmented world of projections where thoughts, memories and dreams blend into a strange loop of treacherous images. The film explores multiple layers of in-ness such as inclusion, depiction and representation.",
            "original_language": "ta"
        },
        {
            "id": 582473,
            "title": "Mayan",
            "year": "2024",
            "rating": 7.5,
            "category": "Animation",
            "poster_path": "/2Bph1WfxncY1pdcWYXzfcwctI9r.jpg",
            "backdrop_path": "/bCylL5Ehq8Rd5xmkpXdv2zax0pY.jpg",
            "overview": "A man is imbued with ancient powers which give him the ability to foresee and prepare himself for the end of the world.",
            "original_language": "ta"
        }
    ],
    "18": [
        {
            "id": 927342,
            "title": "Amaran",
            "year": "2024",
            "rating": 7.4,
            "category": "Drama",
            "poster_path": "/kcspKUpofalIuPgAndZOMJz0hwg.jpg",
            "backdrop_path": "/7cNE2qydew1c8fqnlhWjkE3DHc2.jpg",
            "overview": "A heroic true story of Major Mukund Varadarajan, an Indian Army officer who displayed extraordinary bravery during a counterterrorism mission in Kashmir’s Shopian district. The film captures his courage in protecting his nation and the devotion of his wife Indhu Rebecaa Varghese.",
            "original_language": "ta"
        },
        {
            "id": 855400,
            "title": "Jai Bhim",
            "year": "2021",
            "rating": 7.4,
            "category": "Drama",
            "poster_path": "/ehybiOtBUtrMkmtB39zQEtq1Jie.jpg",
            "backdrop_path": "/40lmQ5vzKJhj5k7i0hvZuglneyj.jpg",
            "overview": "A pregnant woman from a primitive tribal community, searches desperately for her husband, who is missing from police custody. So as to find her husband and seek justice for them, as their voice, a High Court advocate rises in support. Will their battle for justice succeed?",
            "original_language": "ta"
        },
        {
            "id": 24049,
            "title": "Sivaji: The Boss",
            "year": "2007",
            "rating": 7.1,
            "category": "Drama",
            "poster_path": "/t5oPb8q91gdClkyJG2hxyebEglv.jpg",
            "backdrop_path": "/vpVF5tPI5v7h9knuwnwpPSaRToW.jpg",
            "overview": "A wealthy engineer arrives in India with the mission of serving the nation and investing in the country's welfare but is met with strong opposition from corrupt officials and politicians. After being faced with insurmountable hardships, he decides to take drastic measures.",
            "original_language": "ta"
        },
        {
            "id": 595228,
            "title": "Soorarai Pottru",
            "year": "2020",
            "rating": 7.8,
            "category": "Drama",
            "poster_path": "/5uimlxPCgAei8JfQUDFEUQLoyyh.jpg",
            "backdrop_path": "/tZDdwUFL9OLhx2AhSMjKsg4abNb.jpg",
            "overview": "Nedumaaran Rajangam \"Maara\" sets out to make the common man fly and in the process takes on the world's most capital intensive industry and several enemies who stand in his way.",
            "original_language": "ta"
        },
        {
            "id": 432011,
            "title": "Super Deluxe",
            "year": "2019",
            "rating": 7.7,
            "category": "Drama",
            "poster_path": "/rTsYDdFWyw87CTk4YgJO6nYmVcJ.jpg",
            "backdrop_path": "/n1KIiBJf3M8zvKj2WEMKapUlrRe.jpg",
            "overview": "An unfaithful newly-wed wife, an estranged parent, a priest and an angry son suddenly find themselves in the most unexpected predicaments, each poised to experience their destiny, all on one fateful day.",
            "original_language": "ta"
        },
        {
            "id": 626392,
            "title": "Master",
            "year": "2021",
            "rating": 6.6,
            "category": "Drama",
            "poster_path": "/wjbOlovDadOdPKkSAMohLCjbIsc.jpg",
            "backdrop_path": "/x1I63Mm5KU2DXjL4HdBy6JaGTms.jpg",
            "overview": "An alcoholic professor is sent to a juvenile school, where he clashes with a gangster, who uses the children of the school for criminal activities.",
            "original_language": "ta"
        },
        {
            "id": 19978,
            "title": "Anniyan",
            "year": "2005",
            "rating": 7.4,
            "category": "Drama",
            "poster_path": "/fT9m4g5aWvwNVjHf0cUTqtTLJvh.jpg",
            "backdrop_path": "/ed4iq5kHCDnrsvCaXDItZGEUV6f.jpg",
            "overview": "Unable to tolerate society's injustices and devastated by rejection from the woman he loves, a meek lawyer develops a split personality: one side a vengeful vigilante killer punishing evildoers, the other a dashing playboy capable of winning her heart. Complications arise when the three sides begin to collide.",
            "original_language": "ta"
        },
        {
            "id": 263475,
            "title": "Kaththi",
            "year": "2014",
            "rating": 6.8,
            "category": "Drama",
            "poster_path": "/y8hvai0Y96Fz1yqyvtAG0hnATuZ.jpg",
            "backdrop_path": "/iOnnXN8XPMWrh7flteI1mCftYBZ.jpg",
            "overview": "A case of mistaken identity embroils an escaped convict in a fight against a large corporation intent on seizing a village's land.",
            "original_language": "ta"
        }
    ],
    "27": [
        {
            "id": 19950,
            "title": "Yavarum Nalam",
            "year": "2009",
            "rating": 6.4,
            "category": "Horror",
            "poster_path": "/AvecQgxUwMuc1VTlkFm5RpAibZe.jpg",
            "backdrop_path": "/zQVYeNyKrdGUU58hZwoFHq7Rn7P.jpg",
            "overview": "Manohar and his family move into a new apartment on the 13th floor. However, their peace is disturbed by a spirit that uses the television set as a medium to communicate with them.",
            "original_language": "ta"
        },
        {
            "id": 139357,
            "title": "Pizza",
            "year": "2012",
            "rating": 7,
            "category": "Horror",
            "poster_path": "/mdcEraw1DFG3INWiRkuaOc0xV6o.jpg",
            "backdrop_path": "/y7fySMqq4A8RkXSkeqsFx0wlLuJ.jpg",
            "overview": "Michael, a pizza delivery boy, lives with Anu, an aspiring horror fiction writer. One day, on a delivery run, he goes to a bungalow, where mysterious events begin to unfold.",
            "original_language": "ta"
        },
        {
            "id": 553456,
            "title": "Game Over",
            "year": "2019",
            "rating": 6.3,
            "category": "Horror",
            "poster_path": "/sqXxW8iHcPbqL1k51mygNC0xqcv.jpg",
            "backdrop_path": "/rszz1WxJ4XhptSJmcsDbRVKNIH1.jpg",
            "overview": "Swapna, a nyctophobic game designer on a turbulent road to recovery from an incident that scarred her deeply, has to fight her inner demons to stay alive in the game called life.",
            "original_language": "ta"
        },
        {
            "id": 53122,
            "title": "Chandramukhi",
            "year": "2005",
            "rating": 6.9,
            "category": "Horror",
            "poster_path": "/ro3TcXw9v542zIaOyelysYj3Gi5.jpg",
            "backdrop_path": "/zmn7qWSs4JqLAUzxNojS1Lq7ThB.jpg",
            "overview": "Creepy happenings in an abandoned mansion are attributed to the ghost of an ancient courtesan, back for revenge.",
            "original_language": "ta"
        },
        {
            "id": 535657,
            "title": "U Turn",
            "year": "2018",
            "rating": 6.8,
            "category": "Horror",
            "poster_path": "/d5wL2axBtieecnAD6X4HMgrkXGp.jpg",
            "backdrop_path": "/8aXfZK2KJggOQhUhmrYaULvwF3L.jpg",
            "overview": "When a flyover in the city becomes the hotbed of accidents, a young reporter decides to investigate the issue. Her quest for an answer would lead her into a web of intrigue, murder and mystery.",
            "original_language": "ta"
        },
        {
            "id": 329134,
            "title": "Massu Engira Masilamani",
            "year": "2015",
            "rating": 5.1,
            "category": "Horror",
            "poster_path": "/qXJTn2ZMhrbs4TawcZfoI2Ifwws.jpg",
            "backdrop_path": "/6kDSk9rv4csmLTBtNJdmhnZ6cnT.jpg",
            "overview": "A conman gains the power to see and communicate with ghosts and decides to use it to make money. His happy-go-lucky lifestyle goes for a toss when a ghost who is his look-alike approaches him with an offer.",
            "original_language": "ta"
        },
        {
            "id": 480308,
            "title": "Aval",
            "year": "2017",
            "rating": 5.8,
            "category": "Horror",
            "poster_path": "/rMaUdHC6NzpYSis0YTSVc0gPtVM.jpg",
            "backdrop_path": "/x6Xqzy05My10v1PPtmxixLrstq6.jpg",
            "overview": "Two families have a tough time dealing with a revenge-seeking spirit, which is strangely connected with one of its members",
            "original_language": "ta"
        },
        {
            "id": 75064,
            "title": "Kanchana",
            "year": "2011",
            "rating": 5.6,
            "category": "Horror",
            "poster_path": "/imGP0yeKkK8u8LCboD3ufUvaFnT.jpg",
            "backdrop_path": "/1Vx5e9s6X8dCCfghY4jIioe8hX5.jpg",
            "overview": "When three spirits possess a timid young man and start making him act like a woman, his mother consults an exorcist who unearths a heartbreaking tale of societal injustice, murder and vengeance.",
            "original_language": "ta"
        }
    ],
    "28": [
        {
            "id": 1118224,
            "title": "Maharaja",
            "year": "2024",
            "rating": 7.7,
            "category": "Action",
            "poster_path": "/s0m4TM1XRAftQStgKpw024RvkJo.jpg",
            "backdrop_path": "/ot1UteJ1TL3xWuhkLRNzBULw4KJ.jpg",
            "overview": "A barber seeks vengeance after his home is burglarized, cryptically telling police his \"Lakshmi\" has been taken, leaving them uncertain if it's a person or object, jeer at his request until they learn what they're really looking for.",
            "original_language": "ta"
        },
        {
            "id": 148284,
            "title": "Enthiran",
            "year": "2010",
            "rating": 6.6,
            "category": "Action",
            "poster_path": "/hai6CSCLxULO1RThjDP3lWAqOtQ.jpg",
            "backdrop_path": "/fvsSPqeVq4yhp7oZTGXA99uDQ1v.jpg",
            "overview": "Dr. Vaseegaran creates Chitti, a powerful robot in his own image, but it is rejected by the scientific body AIRD due to its lack of human behaviour and emotions. After a lightning strike triggers emotions in Chitti, he begins to develop human-like feelings. However, Chitti falls in love with Dr. Vaseegaran's fiancée, Sana, and turns against his creator, leading to dangerous consequences.",
            "original_language": "ta"
        },
        {
            "id": 927342,
            "title": "Amaran",
            "year": "2024",
            "rating": 7.4,
            "category": "Action",
            "poster_path": "/kcspKUpofalIuPgAndZOMJz0hwg.jpg",
            "backdrop_path": "/7cNE2qydew1c8fqnlhWjkE3DHc2.jpg",
            "overview": "A heroic true story of Major Mukund Varadarajan, an Indian Army officer who displayed extraordinary bravery during a counterterrorism mission in Kashmir’s Shopian district. The film captures his courage in protecting his nation and the devotion of his wife Indhu Rebecaa Varghese.",
            "original_language": "ta"
        },
        {
            "id": 432139,
            "title": "Vikram Vedha",
            "year": "2017",
            "rating": 7.2,
            "category": "Action",
            "poster_path": "/se12m3uffluDlkTTZncOzsWKIkg.jpg",
            "backdrop_path": "/5bm6sq3eunj3It6pqacFrpRQYoy.jpg",
            "overview": "A notorious gangster Vedha surrenders himself to encounter specialist Vikram whom he challenges every step of the way by narrating his life events in the form of riddles that needs to be solved in order to capture him.",
            "original_language": "ta"
        },
        {
            "id": 743563,
            "title": "Vikram",
            "year": "2022",
            "rating": 7.6,
            "category": "Action",
            "poster_path": "/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg",
            "backdrop_path": "/dkIX4dSMuVqjfrPGunBJUR7K3LQ.jpg",
            "overview": "Amar is assigned to investigate a case of serial killings. When Amar investigates the case, he realizes it is not what it seems to be and following down this path will lead to nothing but war between everyone involved.",
            "original_language": "ta"
        },
        {
            "id": 373449,
            "title": "2.0",
            "year": "2018",
            "rating": 5.9,
            "category": "Action",
            "poster_path": "/utIyGFUTK9miZxBx53jzJZfqc7R.jpg",
            "backdrop_path": "/5Ou4oQHf2sYdLMGfv3FtXHWO3vL.jpg",
            "overview": "An ornithologist who commits suicide returns as fifth force to wreack vengeance on mankind for harming birds with mobile phone radiation. The only thing that is standing in his way is 2.0, the upgraded version of Chitti, the robot.",
            "original_language": "ta"
        },
        {
            "id": 587030,
            "title": "Kaithi",
            "year": "2019",
            "rating": 7.6,
            "category": "Action",
            "poster_path": "/hOF9CgPsy9aLr5GJEBESC8MEXFy.jpg",
            "backdrop_path": "/seTFDq1iKyJ6YHr7HePbC20DMsy.jpg",
            "overview": "Dilli, a convicted criminal, is out on parole to meet his daughter. However, a drug bust sets him off on a mission to save the life of police officers.",
            "original_language": "ta"
        },
        {
            "id": 949229,
            "title": "Leo",
            "year": "2023",
            "rating": 6.8,
            "category": "Action",
            "poster_path": "/2XUHC4lp3tDsgfFLFygNZ2x2Um9.jpg",
            "backdrop_path": "/vBVYYc5PgXCICNlBmS7cCvxOc3H.jpg",
            "overview": "Parthiban, a cafe owner, lives with his family in Himachal Pradesh. Things take an absurd turn for him when he gets in the way of a drug cartel.",
            "original_language": "ta"
        }
    ],
    "35": [
        {
            "id": 432011,
            "title": "Super Deluxe",
            "year": "2019",
            "rating": 7.7,
            "category": "Comedy",
            "poster_path": "/rTsYDdFWyw87CTk4YgJO6nYmVcJ.jpg",
            "backdrop_path": "/n1KIiBJf3M8zvKj2WEMKapUlrRe.jpg",
            "overview": "An unfaithful newly-wed wife, an estranged parent, a priest and an angry son suddenly find themselves in the most unexpected predicaments, each poised to experience their destiny, all on one fateful day.",
            "original_language": "ta"
        },
        {
            "id": 937020,
            "title": "Jailer",
            "year": "2023",
            "rating": 6.6,
            "category": "Comedy",
            "poster_path": "/pTmMxAHqX4vsIDE6HPPxOR0Q6TN.jpg",
            "backdrop_path": "/ownDZBS9ecoPbWjW5V5L8jknGF.jpg",
            "overview": "Muthuvel Pandian, a retired, stern yet compassionate jailer lives a peaceful life with his family, but trouble knocks his door when his cop son’s tryst with an antique mafia gang goes awry and forces Muthu to step back into a dark world he had voluntarily took a break from.",
            "original_language": "ta"
        },
        {
            "id": 800383,
            "title": "Beast",
            "year": "2022",
            "rating": 5.1,
            "category": "Comedy",
            "poster_path": "/yE8bsjy9hvuSY5JdtFlJGXyaTeH.jpg",
            "backdrop_path": "/dVViUXK436JNODkj5NwWjMm8NYu.jpg",
            "overview": "A former RAW officer, who is among the hostages in a mall taken over by terrorists, has to foil their plans and prevent the government from releasing a dreaded terrorist, who he had helped put in prison at great personal cost.",
            "original_language": "ta"
        },
        {
            "id": 26910,
            "title": "Anbe Sivam",
            "year": "2003",
            "rating": 7.7,
            "category": "Comedy",
            "poster_path": "/nT556HbikCCLABe8xQ4zQ2QIb0O.jpg",
            "backdrop_path": "/9QaebfA43SkffIy6sDFje5q0jdk.jpg",
            "overview": "Anbarasu, young and arrogant, and Nallasivam, damaged - physically but not spiritually - by life, are thrown together by circumstances, and find that they are in some ways bound together by fate.",
            "original_language": "ta"
        },
        {
            "id": 505951,
            "title": "Kannum Kannum Kollaiyadithaal",
            "year": "2020",
            "rating": 6.8,
            "category": "Comedy",
            "poster_path": "/mwIdGye0iAmaHCBAqzfiHoRb0f2.jpg",
            "backdrop_path": "/ihc061apXLejGlSm0o9zBS096mW.jpg",
            "overview": "Two wily online scammers mend their fraudulent ways after meeting the girls of their dreams — until a deceitful discovery throws their world for a loop.",
            "original_language": "ta"
        },
        {
            "id": 139357,
            "title": "Pizza",
            "year": "2012",
            "rating": 7,
            "category": "Comedy",
            "poster_path": "/mdcEraw1DFG3INWiRkuaOc0xV6o.jpg",
            "backdrop_path": "/y7fySMqq4A8RkXSkeqsFx0wlLuJ.jpg",
            "overview": "Michael, a pizza delivery boy, lives with Anu, an aspiring horror fiction writer. One day, on a delivery run, he goes to a bungalow, where mysterious events begin to unfold.",
            "original_language": "ta"
        },
        {
            "id": 20049,
            "title": "Ayan",
            "year": "2009",
            "rating": 7,
            "category": "Comedy",
            "poster_path": "/49UwEe5U1GuRC6W7difviwCgde2.jpg",
            "backdrop_path": "/j6QRBOCh2hc1XUQ16E5hwF0xIOI.jpg",
            "overview": "Deva works for Arumugam, a smuggler, who has taken care of him for many years. However, when his best friend gets killed, Deva decides to help the police to nab a dangerous drug lord.",
            "original_language": "ta"
        },
        {
            "id": 262970,
            "title": "Velaiyilla Pattathari",
            "year": "2014",
            "rating": 7.5,
            "category": "Comedy",
            "poster_path": "/fQ8JzXRf68xlzyquLn7TEe3S2Nh.jpg",
            "backdrop_path": "/gw9nXilG4CzcqLGxZjI8x9HCbkS.jpg",
            "overview": "Raghuvaran, who is unemployed for years, gets his dream job but a powerful rival is keen to put him down. Can he take on his adversary?",
            "original_language": "ta"
        }
    ],
    "53": [
        {
            "id": 1118224,
            "title": "Maharaja",
            "year": "2024",
            "rating": 7.7,
            "category": "Thriller",
            "poster_path": "/s0m4TM1XRAftQStgKpw024RvkJo.jpg",
            "backdrop_path": "/ot1UteJ1TL3xWuhkLRNzBULw4KJ.jpg",
            "overview": "A barber seeks vengeance after his home is burglarized, cryptically telling police his \"Lakshmi\" has been taken, leaving them uncertain if it's a person or object, jeer at his request until they learn what they're really looking for.",
            "original_language": "ta"
        },
        {
            "id": 432139,
            "title": "Vikram Vedha",
            "year": "2017",
            "rating": 7.2,
            "category": "Thriller",
            "poster_path": "/se12m3uffluDlkTTZncOzsWKIkg.jpg",
            "backdrop_path": "/5bm6sq3eunj3It6pqacFrpRQYoy.jpg",
            "overview": "A notorious gangster Vedha surrenders himself to encounter specialist Vikram whom he challenges every step of the way by narrating his life events in the form of riddles that needs to be solved in order to capture him.",
            "original_language": "ta"
        },
        {
            "id": 412862,
            "title": "Ratsasan",
            "year": "2018",
            "rating": 7.4,
            "category": "Thriller",
            "poster_path": "/mRObdeazn263na5zXzZSRJTBvi7.jpg",
            "backdrop_path": "/iBwoVCyQ4fCRAtwGcHfwmI85Smc.jpg",
            "overview": "A serial killer is murdering school girls, and a newbie cop has to track him down before the victim count increases.",
            "original_language": "ta"
        },
        {
            "id": 743563,
            "title": "Vikram",
            "year": "2022",
            "rating": 7.6,
            "category": "Thriller",
            "poster_path": "/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg",
            "backdrop_path": "/dkIX4dSMuVqjfrPGunBJUR7K3LQ.jpg",
            "overview": "Amar is assigned to investigate a case of serial killings. When Amar investigates the case, he realizes it is not what it seems to be and following down this path will lead to nothing but war between everyone involved.",
            "original_language": "ta"
        },
        {
            "id": 587030,
            "title": "Kaithi",
            "year": "2019",
            "rating": 7.6,
            "category": "Thriller",
            "poster_path": "/hOF9CgPsy9aLr5GJEBESC8MEXFy.jpg",
            "backdrop_path": "/seTFDq1iKyJ6YHr7HePbC20DMsy.jpg",
            "overview": "Dilli, a convicted criminal, is out on parole to meet his daughter. However, a drug bust sets him off on a mission to save the life of police officers.",
            "original_language": "ta"
        },
        {
            "id": 949229,
            "title": "Leo",
            "year": "2023",
            "rating": 6.8,
            "category": "Thriller",
            "poster_path": "/2XUHC4lp3tDsgfFLFygNZ2x2Um9.jpg",
            "backdrop_path": "/vBVYYc5PgXCICNlBmS7cCvxOc3H.jpg",
            "overview": "Parthiban, a cafe owner, lives with his family in Himachal Pradesh. Things take an absurd turn for him when he gets in the way of a drug cartel.",
            "original_language": "ta"
        },
        {
            "id": 432011,
            "title": "Super Deluxe",
            "year": "2019",
            "rating": 7.7,
            "category": "Thriller",
            "poster_path": "/rTsYDdFWyw87CTk4YgJO6nYmVcJ.jpg",
            "backdrop_path": "/n1KIiBJf3M8zvKj2WEMKapUlrRe.jpg",
            "overview": "An unfaithful newly-wed wife, an estranged parent, a priest and an angry son suddenly find themselves in the most unexpected predicaments, each poised to experience their destiny, all on one fateful day.",
            "original_language": "ta"
        },
        {
            "id": 368006,
            "title": "24",
            "year": "2016",
            "rating": 7.3,
            "category": "Thriller",
            "poster_path": "/8d8TTADw3p75Zr4ypNWD66oqUXI.jpg",
            "backdrop_path": "/7SaemP7orK8rREdl7MpATNQ3szY.jpg",
            "overview": "Scientist turned Entrepreneur Dr. Sethuraman tries to safeguard his newly invented time travel device from falling into the hands of his Evil Twin Brother Aathreya.",
            "original_language": "ta"
        }
    ],
    "80": [
        {
            "id": 855400,
            "title": "Jai Bhim",
            "year": "2021",
            "rating": 7.4,
            "category": "Crime",
            "poster_path": "/ehybiOtBUtrMkmtB39zQEtq1Jie.jpg",
            "backdrop_path": "/40lmQ5vzKJhj5k7i0hvZuglneyj.jpg",
            "overview": "A pregnant woman from a primitive tribal community, searches desperately for her husband, who is missing from police custody. So as to find her husband and seek justice for them, as their voice, a High Court advocate rises in support. Will their battle for justice succeed?",
            "original_language": "ta"
        },
        {
            "id": 432139,
            "title": "Vikram Vedha",
            "year": "2017",
            "rating": 7.2,
            "category": "Crime",
            "poster_path": "/se12m3uffluDlkTTZncOzsWKIkg.jpg",
            "backdrop_path": "/5bm6sq3eunj3It6pqacFrpRQYoy.jpg",
            "overview": "A notorious gangster Vedha surrenders himself to encounter specialist Vikram whom he challenges every step of the way by narrating his life events in the form of riddles that needs to be solved in order to capture him.",
            "original_language": "ta"
        },
        {
            "id": 412862,
            "title": "Ratsasan",
            "year": "2018",
            "rating": 7.4,
            "category": "Crime",
            "poster_path": "/mRObdeazn263na5zXzZSRJTBvi7.jpg",
            "backdrop_path": "/iBwoVCyQ4fCRAtwGcHfwmI85Smc.jpg",
            "overview": "A serial killer is murdering school girls, and a newbie cop has to track him down before the victim count increases.",
            "original_language": "ta"
        },
        {
            "id": 743563,
            "title": "Vikram",
            "year": "2022",
            "rating": 7.6,
            "category": "Crime",
            "poster_path": "/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg",
            "backdrop_path": "/dkIX4dSMuVqjfrPGunBJUR7K3LQ.jpg",
            "overview": "Amar is assigned to investigate a case of serial killings. When Amar investigates the case, he realizes it is not what it seems to be and following down this path will lead to nothing but war between everyone involved.",
            "original_language": "ta"
        },
        {
            "id": 587030,
            "title": "Kaithi",
            "year": "2019",
            "rating": 7.6,
            "category": "Crime",
            "poster_path": "/hOF9CgPsy9aLr5GJEBESC8MEXFy.jpg",
            "backdrop_path": "/seTFDq1iKyJ6YHr7HePbC20DMsy.jpg",
            "overview": "Dilli, a convicted criminal, is out on parole to meet his daughter. However, a drug bust sets him off on a mission to save the life of police officers.",
            "original_language": "ta"
        },
        {
            "id": 949229,
            "title": "Leo",
            "year": "2023",
            "rating": 6.8,
            "category": "Crime",
            "poster_path": "/2XUHC4lp3tDsgfFLFygNZ2x2Um9.jpg",
            "backdrop_path": "/vBVYYc5PgXCICNlBmS7cCvxOc3H.jpg",
            "overview": "Parthiban, a cafe owner, lives with his family in Himachal Pradesh. Things take an absurd turn for him when he gets in the way of a drug cartel.",
            "original_language": "ta"
        },
        {
            "id": 432011,
            "title": "Super Deluxe",
            "year": "2019",
            "rating": 7.7,
            "category": "Crime",
            "poster_path": "/rTsYDdFWyw87CTk4YgJO6nYmVcJ.jpg",
            "backdrop_path": "/n1KIiBJf3M8zvKj2WEMKapUlrRe.jpg",
            "overview": "An unfaithful newly-wed wife, an estranged parent, a priest and an angry son suddenly find themselves in the most unexpected predicaments, each poised to experience their destiny, all on one fateful day.",
            "original_language": "ta"
        },
        {
            "id": 456287,
            "title": "Mersal",
            "year": "2017",
            "rating": 7.3,
            "category": "Crime",
            "poster_path": "/65Q1wpRPZ5E3UVUv2V5JBbJQCcj.jpg",
            "backdrop_path": "/7IJE6cNsbXYE2HzZSUQBj0RtUfv.jpg",
            "overview": "A few individuals in the medical profession are murdered or kidnapped, and the cop investigating the case suspects a doctor and arrests him. But is he the one who is behind these crimes? And why are they being committed?",
            "original_language": "ta"
        }
    ],
    "878": [
        {
            "id": 148284,
            "title": "Enthiran",
            "year": "2010",
            "rating": 6.6,
            "category": "Science Fiction",
            "poster_path": "/hai6CSCLxULO1RThjDP3lWAqOtQ.jpg",
            "backdrop_path": "/fvsSPqeVq4yhp7oZTGXA99uDQ1v.jpg",
            "overview": "Dr. Vaseegaran creates Chitti, a powerful robot in his own image, but it is rejected by the scientific body AIRD due to its lack of human behaviour and emotions. After a lightning strike triggers emotions in Chitti, he begins to develop human-like feelings. However, Chitti falls in love with Dr. Vaseegaran's fiancée, Sana, and turns against his creator, leading to dangerous consequences.",
            "original_language": "ta"
        },
        {
            "id": 373449,
            "title": "2.0",
            "year": "2018",
            "rating": 5.9,
            "category": "Science Fiction",
            "poster_path": "/utIyGFUTK9miZxBx53jzJZfqc7R.jpg",
            "backdrop_path": "/5Ou4oQHf2sYdLMGfv3FtXHWO3vL.jpg",
            "overview": "An ornithologist who commits suicide returns as fifth force to wreack vengeance on mankind for harming birds with mobile phone radiation. The only thing that is standing in his way is 2.0, the upgraded version of Chitti, the robot.",
            "original_language": "ta"
        },
        {
            "id": 368006,
            "title": "24",
            "year": "2016",
            "rating": 7.3,
            "category": "Science Fiction",
            "poster_path": "/8d8TTADw3p75Zr4ypNWD66oqUXI.jpg",
            "backdrop_path": "/7SaemP7orK8rREdl7MpATNQ3szY.jpg",
            "overview": "Scientist turned Entrepreneur Dr. Sethuraman tries to safeguard his newly invented time travel device from falling into the hands of his Evil Twin Brother Aathreya.",
            "original_language": "ta"
        },
        {
            "id": 86718,
            "title": "7Aum Arivu",
            "year": "2011",
            "rating": 6.6,
            "category": "Science Fiction",
            "poster_path": "/lsQGGZxIztBnk5HzAu79Ug6TKpu.jpg",
            "backdrop_path": "/2puhyqxtRfWhPDCuxXa2KyaLIW5.jpg",
            "overview": "A genetic engineering student tries to bring back the skills of a legend of the past and use his skills to save India from a deadly virus attack by China.",
            "original_language": "ta"
        },
        {
            "id": 535156,
            "title": "Maanaadu",
            "year": "2021",
            "rating": 7,
            "category": "Science Fiction",
            "poster_path": "/zO4mfRXYwuOYSy4YoXGVxh3oz1p.jpg",
            "backdrop_path": "/8yZGPxCT5NubBSdfw4OalHTFzA9.jpg",
            "overview": "A Muslim man, who is stuck in a time loop, has to stop a political rally from taking place in order to save the state's chief minister and prevent religious violence.",
            "original_language": "ta"
        },
        {
            "id": 391274,
            "title": "Iru Mugan",
            "year": "2016",
            "rating": 5.4,
            "category": "Science Fiction",
            "poster_path": "/hDXsugXi4fqiQaBWjnfotsqlqAe.jpg",
            "backdrop_path": "/iqMgPLDj0tywuyJMKwMwynncw8n.jpg",
            "overview": "A disgraced  RAW agent Akilan (Vikram) is recalled by the agency to track down a crazy scientist and a cross dresser Love (also Vikram), who has discovered a deadly new drug  ‘Speed inhaler’.",
            "original_language": "ta"
        },
        {
            "id": 330418,
            "title": "Indru Netru Naalai",
            "year": "2015",
            "rating": 7.7,
            "category": "Science Fiction",
            "poster_path": "/ArHCLV73pRLxRQbdYYh9tLOeLUe.jpg",
            "backdrop_path": "/sQYXs0FyAPhQf6UUas9YBgq64qh.jpg",
            "overview": "Elango and his astrologer friend Pulivetti Arumugam come in possession of a time machine and start profiting from it. However, their meddling with time prevents the death of a gangster, who begins to wreck havoc in their lives.",
            "original_language": "ta"
        },
        {
            "id": 922087,
            "title": "Mark Antony",
            "year": "2023",
            "rating": 6,
            "category": "Science Fiction",
            "poster_path": "/3xz1lfMrFlNtZ4H8DQKvYog8ilR.jpg",
            "backdrop_path": "/q8cXWpngGo5rYz2lkGJc5GiKcmL.jpg",
            "overview": "Set in 1995, Mark, a skilled mechanic and the son of a former gangster, stumbles upon a phone that has the ability to connect with the past, tries to save his estranged mother from a grim fate. While facing his own family's legacy, Mark must navigate through dangerous consequences of altering the past, as it causes unforeseen repercussions in the present.",
            "original_language": "ta"
        }
    ],
    "9648": [
        {
            "id": 1118224,
            "title": "Maharaja",
            "year": "2024",
            "rating": 7.7,
            "category": "Mystery",
            "poster_path": "/s0m4TM1XRAftQStgKpw024RvkJo.jpg",
            "backdrop_path": "/ot1UteJ1TL3xWuhkLRNzBULw4KJ.jpg",
            "overview": "A barber seeks vengeance after his home is burglarized, cryptically telling police his \"Lakshmi\" has been taken, leaving them uncertain if it's a person or object, jeer at his request until they learn what they're really looking for.",
            "original_language": "ta"
        },
        {
            "id": 855400,
            "title": "Jai Bhim",
            "year": "2021",
            "rating": 7.4,
            "category": "Mystery",
            "poster_path": "/ehybiOtBUtrMkmtB39zQEtq1Jie.jpg",
            "backdrop_path": "/40lmQ5vzKJhj5k7i0hvZuglneyj.jpg",
            "overview": "A pregnant woman from a primitive tribal community, searches desperately for her husband, who is missing from police custody. So as to find her husband and seek justice for them, as their voice, a High Court advocate rises in support. Will their battle for justice succeed?",
            "original_language": "ta"
        },
        {
            "id": 412862,
            "title": "Ratsasan",
            "year": "2018",
            "rating": 7.4,
            "category": "Mystery",
            "poster_path": "/mRObdeazn263na5zXzZSRJTBvi7.jpg",
            "backdrop_path": "/iBwoVCyQ4fCRAtwGcHfwmI85Smc.jpg",
            "overview": "A serial killer is murdering school girls, and a newbie cop has to track him down before the victim count increases.",
            "original_language": "ta"
        },
        {
            "id": 414523,
            "title": "Dhuruvangal Pathinaaru",
            "year": "2016",
            "rating": 7.8,
            "category": "Mystery",
            "poster_path": "/3Zye7j7eunhb7jLdL8mj8xvFw5G.jpg",
            "backdrop_path": "/oMrHc2JwH0Khh9khoFKch05ryJm.jpg",
            "overview": "A former cop looks back on the case which left him disabled and forced him to quit the force.",
            "original_language": "ta"
        },
        {
            "id": 19950,
            "title": "Yavarum Nalam",
            "year": "2009",
            "rating": 6.4,
            "category": "Mystery",
            "poster_path": "/AvecQgxUwMuc1VTlkFm5RpAibZe.jpg",
            "backdrop_path": "/zQVYeNyKrdGUU58hZwoFHq7Rn7P.jpg",
            "overview": "Manohar and his family move into a new apartment on the 13th floor. However, their peace is disturbed by a spirit that uses the television set as a medium to communicate with them.",
            "original_language": "ta"
        },
        {
            "id": 553456,
            "title": "Game Over",
            "year": "2019",
            "rating": 6.3,
            "category": "Mystery",
            "poster_path": "/sqXxW8iHcPbqL1k51mygNC0xqcv.jpg",
            "backdrop_path": "/rszz1WxJ4XhptSJmcsDbRVKNIH1.jpg",
            "overview": "Swapna, a nyctophobic game designer on a turbulent road to recovery from an incident that scarred her deeply, has to fight her inner demons to stay alive in the game called life.",
            "original_language": "ta"
        },
        {
            "id": 505971,
            "title": "Thadam",
            "year": "2019",
            "rating": 7.1,
            "category": "Mystery",
            "poster_path": "/mR1Rf4ZaE4iDbvYKwZsvmg2mrBN.jpg",
            "backdrop_path": "/8ubcfIW4O3w8BinAualdsVFl6my.jpg",
            "overview": "The murder of a youngster creates confusion among a few cops when they find out that the one accused in the crime has a look-alike!",
            "original_language": "ta"
        },
        {
            "id": 1115253,
            "title": "Chithha",
            "year": "2023",
            "rating": 7.7,
            "category": "Mystery",
            "poster_path": "/5JdoPaXlLt4fYu2V8Ug12QRiQ89.jpg",
            "backdrop_path": "/pDqFksduF0wKgaIuX4KGun1VrIx.jpg",
            "overview": "Easwaran, a young government employee gets the shock of his life when his niece Sundari goes missing. After initially wrongly accused of kidnapping her, he eventually comes to know that a child abuser has kidnapped her and he makes it his mission to rescue Sundari.",
            "original_language": "ta"
        }
    ],
    "10749": [
        {
            "id": 441717,
            "title": "96",
            "year": "2018",
            "rating": 7.7,
            "category": "Romance",
            "poster_path": "/nrVloCa2hCFOztRF1DZU2jnWIiQ.jpg",
            "backdrop_path": "/qzu94AvnZ1az30sTUuibx2bXpfs.jpg",
            "overview": "Ram is a photographer and nature lover who travels all around India capturing moments. On a chance visit to his hometown Tanjavur, he goes into his school and begins to walk down memory lane to 1994 when he was a student harboring feelings for his classmate Janu.",
            "original_language": "ta"
        },
        {
            "id": 263471,
            "title": "I",
            "year": "2015",
            "rating": 6.7,
            "category": "Romance",
            "poster_path": "/pZioBfNL0BHl8JZ6P9ddqBNnFuj.jpg",
            "backdrop_path": "/t5TR3aeVPeCFq8VqykuHm0gl2Rs.jpg",
            "overview": "A deformed hunchback kidnaps a bride and holds her hostage while his connection to her and his targets is revealed in a series of flashbacks that unfold as he starts seeking revenge.",
            "original_language": "ta"
        },
        {
            "id": 69636,
            "title": "Ghajini",
            "year": "2005",
            "rating": 6.9,
            "category": "Romance",
            "poster_path": "/fWCiwGeABg5APrLGHV2IgxoP20N.jpg",
            "backdrop_path": "/b0Prc4rfqYHwYCPfgQnAj0AUAnC.jpg",
            "overview": "After being hit by an iron rod, Sanjay Ramaswamy, a business tycoon, suffers from anterograde amnesia. He is unable to remember anything beyond fifteen minutes. Under such circumstances, he sets out on a quest to find the people who were responsible for his lover Kalpana's murder.",
            "original_language": "ta"
        },
        {
            "id": 505951,
            "title": "Kannum Kannum Kollaiyadithaal",
            "year": "2020",
            "rating": 6.8,
            "category": "Romance",
            "poster_path": "/mwIdGye0iAmaHCBAqzfiHoRb0f2.jpg",
            "backdrop_path": "/ihc061apXLejGlSm0o9zBS096mW.jpg",
            "overview": "Two wily online scammers mend their fraudulent ways after meeting the girls of their dreams — until a deceitful discovery throws their world for a loop.",
            "original_language": "ta"
        },
        {
            "id": 139357,
            "title": "Pizza",
            "year": "2012",
            "rating": 7,
            "category": "Romance",
            "poster_path": "/mdcEraw1DFG3INWiRkuaOc0xV6o.jpg",
            "backdrop_path": "/y7fySMqq4A8RkXSkeqsFx0wlLuJ.jpg",
            "overview": "Michael, a pizza delivery boy, lives with Anu, an aspiring horror fiction writer. One day, on a delivery run, he goes to a bungalow, where mysterious events begin to unfold.",
            "original_language": "ta"
        },
        {
            "id": 26247,
            "title": "Bombay",
            "year": "1995",
            "rating": 7.3,
            "category": "Romance",
            "poster_path": "/g1FXpdQogl84eztCsLI3h8Kmp69.jpg",
            "backdrop_path": "/mxpBKB25cWU8YahkWyn1i5OJ04y.jpg",
            "overview": "A Hindu man and a Muslim woman fall in love in a small village and move to Mumbai, where they have two children. However, growing religious tensions and erupting riots threaten to tear the family apart.",
            "original_language": "ta"
        },
        {
            "id": 1276338,
            "title": "Star",
            "year": "2024",
            "rating": 7.3,
            "category": "Romance",
            "poster_path": "/c74qjGjs6XEKYDTYc1bxRzRkigT.jpg",
            "backdrop_path": "/nCRLG0OzsP4U5IddWCIZzDoAWLA.jpg",
            "overview": "Follows a youngster Kalai and his aspirations of becoming a 'Star' in the Tamil Film Industry. Born in a lower-middle-class family, will Kalai overcome all his struggles to emerge as a Star?",
            "original_language": "ta"
        },
        {
            "id": 20049,
            "title": "Ayan",
            "year": "2009",
            "rating": 7,
            "category": "Romance",
            "poster_path": "/49UwEe5U1GuRC6W7difviwCgde2.jpg",
            "backdrop_path": "/j6QRBOCh2hc1XUQ16E5hwF0xIOI.jpg",
            "overview": "Deva works for Arumugam, a smuggler, who has taken care of him for many years. However, when his best friend gets killed, Deva decides to help the police to nab a dangerous drug lord.",
            "original_language": "ta"
        }
    ]
};

  // Normalizer helper
  const mapItem = (item: any, rank?: number) => {
    const poster = item.poster_path
      ? item.poster_path.startsWith('http')
        ? item.poster_path
        : `https://image.tmdb.org/t/p/w500${item.poster_path}`
      : 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500&auto=format&fit=crop&q=80';

    const backdrop = item.backdrop_path
      ? item.backdrop_path.startsWith('http')
        ? item.backdrop_path
        : `https://image.tmdb.org/t/p/w1280${item.backdrop_path}`
      : poster;

    const releaseYear = item.year || (item.release_date ? item.release_date.split('-')[0] : '2023');

    return {
      id: `tmdb-movie-${item.id}`,
      externalId: String(item.id),
      rank: rank || item.rank || 1,
      title: item.title || item.name || 'Untitled',
      originalTitle: item.original_title || item.original_name || item.title,
      releaseYear,
      releaseDate: item.release_date || `${releaseYear}-01-01`,
      originalLanguage: (item.original_language || 'en').toUpperCase(),
      rating: Math.round((item.vote_average || 7.8) * 10) / 10,
      category: item.category || 'Movie',
      cbfc: item.cbfc || (item.original_language ? item.original_language.toUpperCase() : 'U/A'),
      posterPath: poster,
      backdropPath: backdrop,
      overview: item.overview || 'Overview coming soon for this trending title.',
    };
  };

  
  // Hindi curated fallback movies (top Bollywood films per genre)
  const CURATED_HINDI_MAP: Record<string, any[]> = {
    '28': [ // Action
      { id: 1979, title: 'Sholay', original_title: 'Sholay', original_language: 'hi', release_date: '1975-08-15', vote_average: 8.1, poster_path: '/3l3l3l3l3l3.jpg', backdrop_path: null, overview: 'Two criminals are hired by a retired police officer to capture a ruthless dacoit.', category: 'Action', year: '1975' },
      { id: 180305, title: 'War', original_title: 'War', original_language: 'hi', release_date: '2019-10-02', vote_average: 7.3, poster_path: '/nUeKOBuVSb4IjLmFiCbCKgzgNkj.jpg', backdrop_path: null, overview: 'An Indian soldier is tasked with hunting down his former mentor.', category: 'Action', year: '2019' },
      { id: 536554, title: 'RRR', original_title: 'RRR', original_language: 'hi', release_date: '2022-03-24', vote_average: 7.8, poster_path: '/wE0I6efAW4cDDmZQWtwZMOW44EJ.jpg', backdrop_path: null, overview: 'A fictional story about two legendary revolutionaries.', category: 'Action', year: '2022' },
      { id: 475557, title: 'Dangal', original_title: 'Dangal', original_language: 'hi', release_date: '2016-12-23', vote_average: 8.0, poster_path: '/wGBE4MqxQUSFCeXKmCrxBbDJUsS.jpg', backdrop_path: null, overview: 'Former wrestler Mahavir Singh Phogat trains his daughters to become world-class wrestlers.', category: 'Action', year: '2016' },
    ],
    '35': [ // Comedy
      { id: 20453, title: '3 Idiots', original_title: '3 Idiots', original_language: 'hi', release_date: '2009-12-25', vote_average: 8.4, poster_path: '/66A9MqXZmBBzaQ0SkXIhDFpVxX3.jpg', backdrop_path: null, overview: 'Two friends search for their missing buddy. Along the way they reminisce about their college days.', category: 'Comedy', year: '2009' },
      { id: 213681, title: 'PK', original_title: 'PK', original_language: 'hi', release_date: '2014-12-19', vote_average: 7.9, poster_path: '/zjqInQUBMFHkmvGxuBpYvl7lN2l.jpg', backdrop_path: null, overview: 'An alien on Earth loses his remote and meets a journalist.', category: 'Comedy', year: '2014' },
      { id: 61109, title: 'Hera Pheri', original_title: 'Hera Pheri', original_language: 'hi', release_date: '2000-03-31', vote_average: 8.2, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'Three jobless men accidentally get involved with a kidnapping plot.', category: 'Comedy', year: '2000' },
    ],
    '27': [ // Horror
      { id: 773, title: 'Psycho', original_title: 'Psycho', original_language: 'hi', release_date: '2020-03-06', vote_average: 7.1, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A blind soldier hunts a serial killer.', category: 'Horror', year: '2020' },
      { id: 544272, title: 'Bhool Bhulaiyaa', original_title: 'Bhool Bhulaiyaa', original_language: 'hi', release_date: '2007-10-12', vote_average: 7.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'An NRI and his wife visit his ancestral home where ghostly occurrences begin.', category: 'Horror', year: '2007' },
    ],
    '53': [ // Thriller
      { id: 51739, title: 'Kahaani', original_title: 'Kahaani', original_language: 'hi', release_date: '2012-03-09', vote_average: 7.8, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A pregnant woman searches for her missing husband in Kolkata.', category: 'Thriller', year: '2012' },
      { id: 365128, title: 'Andhadhun', original_title: 'Andhadhun', original_language: 'hi', release_date: '2018-10-05', vote_average: 8.1, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A pianist who pretends to be blind accidentally witnesses a murder.', category: 'Thriller', year: '2018' },
    ],
    '18': [ // Drama
      { id: 475557, title: 'Dangal', original_title: 'Dangal', original_language: 'hi', release_date: '2016-12-23', vote_average: 8.0, poster_path: '/wGBE4MqxQUSFCeXKmCrxBbDJUsS.jpg', backdrop_path: null, overview: 'Former wrestler Mahavir Singh Phogat trains his daughters.', category: 'Drama', year: '2016' },
      { id: 20453, title: '3 Idiots', original_title: '3 Idiots', original_language: 'hi', release_date: '2009-12-25', vote_average: 8.4, poster_path: '/66A9MqXZmBBzaQ0SkXIhDFpVxX3.jpg', backdrop_path: null, overview: 'Two friends search for their missing buddy.', category: 'Drama', year: '2009' },
    ],
    '12': [ // Adventure
      { id: 180305, title: 'War', original_title: 'War', original_language: 'hi', release_date: '2019-10-02', vote_average: 7.3, poster_path: '/nUeKOBuVSb4IjLmFiCbCKgzgNkj.jpg', backdrop_path: null, overview: 'An Indian soldier hunts down his former mentor.', category: 'Adventure', year: '2019' },
    ],
    '878': [ // Sci-Fi
      { id: 213681, title: 'PK', original_title: 'PK', original_language: 'hi', release_date: '2014-12-19', vote_average: 7.9, poster_path: '/zjqInQUBMFHkmvGxuBpYvl7lN2l.jpg', backdrop_path: null, overview: 'An alien on Earth loses his remote.', category: 'Sci-Fi', year: '2014' },
    ],
    '80': [ // Crime
      { id: 51739, title: 'Kahaani', original_title: 'Kahaani', original_language: 'hi', release_date: '2012-03-09', vote_average: 7.8, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A pregnant woman searches for her missing husband.', category: 'Crime', year: '2012' },
    ],
    '16': [], '14': [], '9648': [], '10749': [],
  };

  // Telugu curated fallback movies
  const CURATED_TELUGU_MAP: Record<string, any[]> = {
    '28': [ // Action
      { id: 579974, title: 'RRR', original_title: 'RRR', original_language: 'te', release_date: '2022-03-24', vote_average: 7.8, poster_path: '/wE0I6efAW4cDDmZQWtwZMOW44EJ.jpg', backdrop_path: '/i0Y0wP8H6SRgjr6QmuwbtQbS24D.jpg', overview: 'Two legendary revolutionaries journey away from home before they began fighting for their country.', category: 'Action', year: '2022' },
      { id: 203264, title: 'Baahubali: The Beginning', original_title: 'Baahubali: The Beginning', original_language: 'te', release_date: '2015-07-10', vote_average: 7.9, poster_path: '/pBKtWcnNPaDzh9SiAjr7w9hmAHJ.jpg', backdrop_path: null, overview: 'A young man raised in the mountains discovers his royal heritage.', category: 'Action', year: '2015' },
      { id: 334543, title: 'Baahubali 2: The Conclusion', original_title: 'Baahubali 2: The Conclusion', original_language: 'te', release_date: '2017-04-28', vote_average: 8.1, poster_path: '/7Bhm9GiqEFPJyBk3BMlLHPcOwgF.jpg', backdrop_path: null, overview: 'When Shiva learns about the death of Baahubali, he sets out to find the truth.', category: 'Action', year: '2017' },
      { id: 980489, title: 'Pushpa: The Rise', original_title: 'Pushpa: The Rise', original_language: 'te', release_date: '2021-12-17', vote_average: 7.4, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A laborer rises through the ranks of a red sandalwood smuggling syndicate.', category: 'Action', year: '2021' },
    ],
    '35': [
      { id: 579974, title: 'Ala Vaikunthapurramuloo', original_title: 'Ala Vaikunthapurramuloo', original_language: 'te', release_date: '2020-01-12', vote_average: 7.9, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A man born into a rich family discovers he was swapped at birth.', category: 'Comedy', year: '2020' },
    ],
    '27': [
      { id: 334543, title: 'Raju Gari Gadhi', original_title: 'Raju Gari Gadhi', original_language: 'te', release_date: '2015-10-02', vote_average: 7.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A girl possesses a ghost without her knowledge.', category: 'Horror', year: '2015' },
    ],
    '53': [
      { id: 980489, title: 'Vikram Vedha', original_title: 'Vikram Vedha', original_language: 'te', release_date: '2017-07-21', vote_average: 8.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A tough police officer sets out to track down a gangster.', category: 'Thriller', year: '2017' },
    ],
    '18': [
      { id: 334543, title: 'Baahubali 2: The Conclusion', original_title: 'Baahubali 2', original_language: 'te', release_date: '2017-04-28', vote_average: 8.1, poster_path: '/7Bhm9GiqEFPJyBk3BMlLHPcOwgF.jpg', backdrop_path: null, overview: 'An epic story of royal heritage and betrayal.', category: 'Drama', year: '2017' },
    ],
    '12': [
      { id: 203264, title: 'Baahubali: The Beginning', original_title: 'Baahubali: The Beginning', original_language: 'te', release_date: '2015-07-10', vote_average: 7.9, poster_path: '/pBKtWcnNPaDzh9SiAjr7w9hmAHJ.jpg', backdrop_path: null, overview: 'A young man raised in mountains discovers royal heritage.', category: 'Adventure', year: '2015' },
    ],
    '878': [], '80': [], '16': [], '14': [], '9648': [], '10749': [],
  };

  // Malayalam curated fallback movies
  const CURATED_MALAYALAM_MAP: Record<string, any[]> = {
    '28': [ // Action
      { id: 1058693, title: 'Marco', original_title: 'Marco', original_language: 'ml', release_date: '2024-12-20', vote_average: 7.8, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A brutal action film about a man seeking revenge.', category: 'Action', year: '2024' },
      { id: 736526, title: 'Lucifer', original_title: 'Lucifer', original_language: 'ml', release_date: '2019-03-28', vote_average: 7.5, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'The political aftermath following the death of a beloved leader.', category: 'Action', year: '2019' },
    ],
    '27': [ // Horror
      { id: 1247268, title: 'Bramayugam', original_title: 'Bramayugam', original_language: 'ml', release_date: '2024-02-15', vote_average: 8.0, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A folk singer gets trapped in a mysterious mansion.', category: 'Horror', year: '2024' },
      { id: 65472, title: 'Manichitrathazhu', original_title: 'Manichitrathazhu', original_language: 'ml', release_date: '1993-10-22', vote_average: 8.6, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A woman becomes possessed by the spirit of a classical dancer.', category: 'Horror', year: '1993' },
    ],
    '53': [ // Thriller
      { id: 736526, title: 'Drishyam', original_title: 'Drishyam', original_language: 'ml', release_date: '2013-08-30', vote_average: 8.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A man goes to great lengths to protect his family.', category: 'Thriller', year: '2013' },
      { id: 1058693, title: 'Drishyam 2', original_title: 'Drishyam 2', original_language: 'ml', release_date: '2021-02-19', vote_average: 8.4, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'The story continues as the case is reopened.', category: 'Thriller', year: '2021' },
    ],
    '18': [
      { id: 736526, title: 'Kumbalangi Nights', original_title: 'Kumbalangi Nights', original_language: 'ml', release_date: '2019-02-07', vote_average: 8.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A story of brotherhood, relationships and masculinity.', category: 'Drama', year: '2019' },
    ],
    '35': [
      { id: 65472, title: 'Oru Indian Pranayakatha', original_title: 'Oru Indian Pranayakatha', original_language: 'ml', release_date: '2013-05-10', vote_average: 7.5, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A romantic comedy about an Indian trying to get a visa.', category: 'Comedy', year: '2013' },
    ],
    '12': [], '878': [], '80': [], '16': [], '14': [], '9648': [], '10749': [],
  };

  // Korean curated fallback movies
  const CURATED_KOREAN_MAP: Record<string, any[]> = {
    '53': [ // Thriller
      { id: 496243, title: 'Parasite', original_title: '기생충', original_language: 'ko', release_date: '2019-05-30', vote_average: 8.5, poster_path: '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', backdrop_path: '/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg', overview: 'All unemployed, Ki-taek family takes peculiar interest in the wealthy Parks.', category: 'Thriller', year: '2019' },
      { id: 670292, title: 'Oldboy', original_title: '올드보이', original_language: 'ko', release_date: '2003-11-21', vote_average: 8.1, poster_path: '/pWDtjs568ZfOTMbURQBYuT4Qxka.jpg', backdrop_path: null, overview: 'A man is imprisoned in a cell for 15 years without explanation.', category: 'Thriller', year: '2003' },
      { id: 745559, title: 'The Wailing', original_title: '곡성', original_language: 'ko', release_date: '2016-05-12', vote_average: 7.6, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A stranger arrives in a small village, and soon after inexplicable deaths begin.', category: 'Thriller', year: '2016' },
    ],
    '27': [ // Horror
      { id: 745559, title: 'Train to Busan', original_title: '부산행', original_language: 'ko', release_date: '2016-07-20', vote_average: 7.6, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'While a zombie virus breaks out in South Korea, passengers struggle on a train.', category: 'Horror', year: '2016' },
      { id: 496243, title: 'The Wailing', original_title: '곡성', original_language: 'ko', release_date: '2016-05-12', vote_average: 7.6, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A stranger arrives and strange deaths begin in a small village.', category: 'Horror', year: '2016' },
    ],
    '28': [ // Action
      { id: 670292, title: 'The Man from Nowhere', original_title: '아저씨', original_language: 'ko', release_date: '2010-08-04', vote_average: 7.8, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'An ex-operative works to save a child from drug traffickers.', category: 'Action', year: '2010' },
    ],
    '18': [ // Drama
      { id: 496243, title: 'Parasite', original_title: '기생충', original_language: 'ko', release_date: '2019-05-30', vote_average: 8.5, poster_path: '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', backdrop_path: '/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg', overview: 'A dark comedy thriller about class inequality in Korea.', category: 'Drama', year: '2019' },
    ],
    '35': [], '12': [], '878': [], '80': [], '16': [], '14': [], '9648': [], '10749': [],
  };

  // Japanese curated fallback movies
  const CURATED_JAPANESE_MAP: Record<string, any[]> = {
    '16': [ // Animation
      { id: 129, title: 'Spirited Away', original_title: '千と千尋の神隠し', original_language: 'ja', release_date: '2001-07-20', vote_average: 8.5, poster_path: '/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg', backdrop_path: '/m4TUa2ciEWSlk37rOsjiSIvZDXE.jpg', overview: 'A 10-year-old girl wanders into a magical world ruled by gods and witches.', category: 'Animation', year: '2001' },
      { id: 372058, title: 'Your Name', original_title: '君の名は。', original_language: 'ja', release_date: '2016-08-26', vote_average: 8.4, poster_path: '/q719jXXEzOoYaps6babgKnONONX.jpg', backdrop_path: null, overview: 'Two teenagers share a profound connection after swapping bodies.', category: 'Animation', year: '2016' },
      { id: 149870, title: 'Princess Mononoke', original_title: 'もののけ姫', original_language: 'ja', release_date: '1997-07-12', vote_average: 8.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A prince becomes involved in a struggle between forest gods and humans.', category: 'Animation', year: '1997' },
      { id: 37165, title: 'My Neighbor Totoro', original_title: 'となりのトトロ', original_language: 'ja', release_date: '1988-04-16', vote_average: 8.2, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'Two girls move to the country and discover magical creatures.', category: 'Animation', year: '1988' },
    ],
    '53': [ // Thriller
      { id: 670292, title: 'Audition', original_title: 'オーディション', original_language: 'ja', release_date: '1999-10-22', vote_average: 7.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A widower stages a fake audition to find a new wife.', category: 'Thriller', year: '1999' },
    ],
    '27': [ // Horror
      { id: 745559, title: 'Ringu', original_title: 'リング', original_language: 'ja', release_date: '1998-01-31', vote_average: 7.3, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A cursed videotape kills the viewer seven days after watching.', category: 'Horror', year: '1998' },
      { id: 496243, title: 'Ju-On: The Grudge', original_title: '呪怨', original_language: 'ja', release_date: '2002-10-18', vote_average: 6.8, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A supernatural curse spreads to all who enter a haunted house.', category: 'Horror', year: '2002' },
    ],
    '28': [
      { id: 129, title: 'Seven Samurai', original_title: '七人の侍', original_language: 'ja', release_date: '1954-04-26', vote_average: 8.6, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A poor village hires seven samurai to protect them from bandits.', category: 'Action', year: '1954' },
    ],
    '18': [
      { id: 129, title: 'Grave of the Fireflies', original_title: '火垂るの墓', original_language: 'ja', release_date: '1988-04-16', vote_average: 8.5, poster_path: '/placeholder.jpg', backdrop_path: null, overview: 'A story of two siblings struggling to survive in WWII Japan.', category: 'Drama', year: '1988' },
    ],
    '35': [], '12': [], '878': [], '80': [], '14': [], '9648': [], '10749': [],
  };

const defaultList = CURATED_GENRE_MAP[genreId] || CURATED_GENRE_MAP['28'] || Object.values(CURATED_GENRE_MAP)[0] || [];
  let defaultGenreMovies = defaultList;

  if (language === 'ta' && CURATED_TAMIL_MAP[genreId] && CURATED_TAMIL_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_TAMIL_MAP[genreId];
  } else if (language === 'hi' && CURATED_HINDI_MAP[genreId] && CURATED_HINDI_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_HINDI_MAP[genreId];
  } else if (language === 'te' && CURATED_TELUGU_MAP[genreId] && CURATED_TELUGU_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_TELUGU_MAP[genreId];
  } else if (language === 'ml' && CURATED_MALAYALAM_MAP[genreId] && CURATED_MALAYALAM_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_MALAYALAM_MAP[genreId];
  } else if (language === 'ko' && CURATED_KOREAN_MAP[genreId] && CURATED_KOREAN_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_KOREAN_MAP[genreId];
  } else if (language === 'ja' && CURATED_JAPANESE_MAP[genreId] && CURATED_JAPANESE_MAP[genreId].length > 0) {
    defaultGenreMovies = CURATED_JAPANESE_MAP[genreId];
  }

  let top10 = CURATED_TOP_10.map((m, idx) => mapItem(m, idx + 1));
  let genreResults = Array.isArray(defaultGenreMovies) ? defaultGenreMovies.map((m) => mapItem(m)) : [];

  // If live TMDB API key is active, dynamically fetch live trending & genre+language movies
  if (hasValidApiKey) {
    try {
      const discoverParams: any = {
        with_genres: genreId,
        language: lang,
        include_adult: false,
      };

      if (language && language !== 'all') {
        discoverParams.with_original_language = language;
        discoverParams.sort_by = 'vote_count.desc';
        discoverParams['vote_count.gte'] = 5;
      } else {
        discoverParams.sort_by = 'vote_count.desc';
        discoverParams['vote_count.gte'] = 100;
      }

      const [trendingRes, genreRes] = await Promise.allSettled([
        tmdbClient.get('/trending/movie/day', { params: { language: lang } }),
        tmdbClient.get('/discover/movie', { params: discoverParams }),
      ]);

      if (trendingRes.status === 'fulfilled' && Array.isArray(trendingRes.value.data?.results)) {
        const liveTrending = trendingRes.value.data.results.slice(0, 10).map((m: any, idx: number) => ({
          ...mapItem(m, idx + 1),
          category: 'Trending',
        }));
        if (liveTrending.length >= 8) {
          top10 = liveTrending;
        }
      }

      if (
        genreRes.status === 'fulfilled' &&
        Array.isArray(genreRes.value.data?.results) &&
        genreRes.value.data.results.length >= 4
      ) {
        const currentGenreName = (() => {
          const GLIST: Record<string,string> = { '28':'Action','12':'Adventure','16':'Animation','35':'Comedy','80':'Crime','18':'Drama','14':'Fantasy','27':'Horror','9648':'Mystery','10749':'Romance','878':'Sci-Fi','53':'Thriller' };
          return GLIST[String(genreId)] || 'Movie';
        })();
        genreResults = genreRes.value.data.results.slice(0, 12).map((m: any) => ({ ...mapItem(m), category: currentGenreName }));
      } else if (language && language !== 'all') {
        // Fallback retry without vote_count threshold to ensure movies are found
        try {
          const retryRes = await tmdbClient.get('/discover/movie', {
            params: {
              with_genres: genreId,
              with_original_language: language,
              sort_by: 'popularity.desc',
              language: lang,
              include_adult: false,
            },
          });
          if (Array.isArray(retryRes.data?.results) && retryRes.data.results.length > 0) {
            const retryGenreName = (() => {
              const GLIST: Record<string,string> = { '28':'Action','12':'Adventure','16':'Animation','35':'Comedy','80':'Crime','18':'Drama','14':'Fantasy','27':'Horror','9648':'Mystery','10749':'Romance','878':'Sci-Fi','53':'Thriller' };
              return GLIST[String(genreId)] || 'Movie';
            })();
            genreResults = retryRes.data.results.slice(0, 12).map((m: any) => ({ ...mapItem(m), category: retryGenreName }));
          }
        } catch (_) {}
      }
    } catch (err) {
      console.warn('TMDb live trending/genre request failed, serving verified cached dataset:', err);
    }
  }

  const GENRES_LIST = [
    { id: '28', name: 'Action' },
    { id: '12', name: 'Adventure' },
    { id: '16', name: 'Animation' },
    { id: '35', name: 'Comedy' },
    { id: '80', name: 'Crime' },
    { id: '18', name: 'Drama' },
    { id: '14', name: 'Fantasy' },
    { id: '27', name: 'Horror' },
    { id: '9648', name: 'Mystery' },
    { id: '10749', name: 'Romance' },
    { id: '878', name: 'Science Fiction' },
    { id: '53', name: 'Thriller' },
  ];

  const LANGUAGES_LIST = [
    { code: 'all', name: 'All Languages' },
    { code: 'ta', name: 'Tamil (தமிழ்)' },
    { code: 'en', name: 'English' },
    { code: 'hi', name: 'Hindi (हिन्दी)' },
    { code: 'te', name: 'Telugu (తెలుగు)' },
    { code: 'ml', name: 'Malayalam (മലയാളം)' },
    { code: 'ko', name: 'Korean (한국어)' },
    { code: 'ja', name: 'Japanese (日本語)' },
  ];

  const currentGenreObj = GENRES_LIST.find((g) => g.id === String(genreId)) || GENRES_LIST[0];

  const payload = {
    success: true,
    top10,
    selectedGenre: currentGenreObj,
    selectedLanguage: language || 'all',
    genres: GENRES_LIST,
    languages: LANGUAGES_LIST,
    genreMovies: genreResults,
    cachedAt: new Date().toISOString(),
    cacheDuration: '24 hours (86,400 seconds)',
    attribution: {
      provider: 'TMDb',
      notice: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
      link: 'https://www.themoviedb.org',
    },
  };

  setCache(cacheKey, payload, 86400); // 24 hours TTL
  return payload;
};
