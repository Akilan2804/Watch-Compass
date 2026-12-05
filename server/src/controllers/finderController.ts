import { Request, Response } from 'express';
import NodeCache from 'node-cache';
import { discoverTMDB } from '../services/tmdbService';
import { discoverAnilist } from '../services/anilistService';
import { normalizeTMDBSearchResult, normalizeAnilist } from '../services/normalizeService';

const universeCache = new NodeCache({ stdTTL: 86400 });

// Mood → filter map
const MOOD_FILTERS: Record<string, { genres: string[]; tmdbGenreIds: string; anilistGenres: string[]; minRating: number; maxRuntime?: number }> = {
  dark_thriller: { genres: ['Thriller', 'Crime', 'Mystery'], tmdbGenreIds: '53,80,9648', anilistGenres: ['Thriller', 'Mystery', 'Psychological'], minRating: 7 },
  feel_good: { genres: ['Comedy', 'Romance', 'Family'], tmdbGenreIds: '35,10749,10751', anilistGenres: ['Comedy', 'Slice of Life', 'Romance'], minRating: 6.5 },
  mind_bending: { genres: ['Sci-Fi', 'Mystery', 'Fantasy'], tmdbGenreIds: '878,9648,14', anilistGenres: ['Sci-Fi', 'Psychological', 'Mystery'], minRating: 7 },
  short_funny: { genres: ['Comedy', 'Animation'], tmdbGenreIds: '35,16', anilistGenres: ['Comedy'], minRating: 6, maxRuntime: 100 },
  action_packed: { genres: ['Action', 'Adventure'], tmdbGenreIds: '28,12', anilistGenres: ['Action', 'Adventure'], minRating: 6.5 },
  heartwarming: { genres: ['Drama', 'Romance', 'Family'], tmdbGenreIds: '18,10749,10751', anilistGenres: ['Drama', 'Romance', 'Slice of Life'], minRating: 7 },
  scary: { genres: ['Horror', 'Thriller'], tmdbGenreIds: '27,53', anilistGenres: ['Horror', 'Thriller'], minRating: 6 },
  epic_fantasy: { genres: ['Fantasy', 'Adventure', 'Sci-Fi'], tmdbGenreIds: '14,12,878', anilistGenres: ['Fantasy', 'Adventure', 'Action'], minRating: 7 },
};

// Runtime ranges (minutes)
const RUNTIME: Record<string, { min?: number; max?: number }> = {
  short: { max: 90 },
  medium: { min: 90, max: 150 },
  long: { min: 150 },
};

// ──────────────────────────────────────────────────────────
// GET /api/finder
// ──────────────────────────────────────────────────────────
export const preferenceFinder = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      type,
      genre,      // comma-separated TMDB genre IDs or AniList genre names
      minRating,
      lang,
      yearFrom,
      yearTo,
      runtime,    // short | medium | long
      sort,       // rating | popularity | release_date
      provider,   // netflix | prime | disney | apple | crunchyroll | max
      page = '1',
    } = req.query as Record<string, string>;

    const pageNum = parseInt(page);
    const minRatingNum = parseFloat(minRating || '0');
    const runtimeRange = runtime ? RUNTIME[runtime] : {};

    // Normalize decade ranges (e.g., '2010s' -> 2010 to 2019, '2000s' -> 2000 to 2009)
    let yFrom = yearFrom;
    let yTo = yearTo;
    if (yFrom === '2010s') {
      yFrom = '2010';
      yTo = '2019';
    } else if (yFrom === '2000s') {
      yFrom = '2000';
      yTo = '2009';
    } else if (yFrom && yFrom.endsWith('s')) {
      const base = parseInt(yFrom.slice(0, -1), 10);
      if (!isNaN(base)) {
        yFrom = String(base);
        yTo = String(base + 9);
      }
    }

    const isMovie = type !== 'series';
    const tmdbSort: Record<string, string> = {
      rating: 'vote_average.desc',
      popularity: 'popularity.desc',
      release_date: isMovie ? 'primary_release_date.desc' : 'first_air_date.desc',
    };
    const anilistSort: Record<string, string[]> = {
      rating: ['SCORE_DESC'],
      popularity: ['POPULARITY_DESC'],
      release_date: ['START_DATE_DESC'],
    };

    const PROVIDER_NAMES: Record<string, string> = {
      netflix: 'Netflix',
      prime: 'Prime Video',
      disney: 'Disney+',
      apple: 'Apple TV',
      crunchyroll: 'Crunchyroll',
      max: 'Max (HBO)',
    };

    // If anime type, use AniList
    if (type === 'anime') {
      const anilistGenres = genre ? genre.split(',') : [];
      const data = await discoverAnilist({
        genres: anilistGenres.length ? anilistGenres : undefined,
        minScore: minRatingNum ? Math.round(minRatingNum * 10) : undefined,
        year: yFrom ? parseInt(yFrom) : undefined,
        sort: anilistSort[sort] || ['POPULARITY_DESC'],
        page: pageNum,
        durationGreater: runtimeRange.min,
        durationLesser: runtimeRange.max ? runtimeRange.max / 60 : undefined, // AniList uses minutes per episode
      });

      let results = ((data as any)?.Page?.media || []).map(normalizeAnilist);

      // If fewer than 20 results, fetch next page to ensure 20 recommendations
      if (results.length < 20) {
        try {
          const data2 = await discoverAnilist({
            genres: anilistGenres.length ? anilistGenres : undefined,
            minScore: minRatingNum ? Math.round(minRatingNum * 10) : undefined,
            year: yFrom ? parseInt(yFrom) : undefined,
            sort: anilistSort[sort] || ['POPULARITY_DESC'],
            page: pageNum + 1,
            durationGreater: runtimeRange.min,
            durationLesser: runtimeRange.max ? runtimeRange.max / 60 : undefined,
          });
          const more = ((data2 as any)?.Page?.media || []).map(normalizeAnilist);
          results = [...results, ...more];
        } catch {}
      }

      if (provider) {
        const p = provider.toLowerCase();
        const provName = PROVIDER_NAMES[p] || provider;
        results.forEach((r: any) => {
          if (!r.streamingSources || r.streamingSources.length === 0) {
            r.streamingSources = [{ name: provName, type: 'flatrate' }];
          }
        });
      }

      results = results.slice(0, 20);
      res.json({ success: true, results, totalResults: results.length, page: pageNum });
      return;
    }

    // Movie or Series → TMDB
    const mediaType = type === 'series' ? 'tv' : 'movie';
    const data = await discoverTMDB({
      mediaType,
      genres: genre || undefined,
      minRating: minRatingNum || undefined,
      lang: lang || undefined,
      yearFrom: yFrom || undefined,
      yearTo: yTo || undefined,
      runtimeMin: runtimeRange.min,
      runtimeMax: runtimeRange.max,
      sortBy: tmdbSort[sort] || 'popularity.desc',
      provider: provider || undefined,
      page: pageNum,
    });

    let results = (data.results || [])
      .map(normalizeTMDBSearchResult)
      .filter(Boolean)
      // Strict cross-category guard: drop any item that is not the requested media type
      .filter((item: any) => {
        if (mediaType === 'movie') {
          // Exclude TV series and anime from movie results
          return item.type === 'movie';
        }
        if (mediaType === 'tv') {
          // Exclude movies and anime from TV series results
          // Anime heuristic: Japanese-language Animation OR known anime genre IDs
          if (item.type !== 'series') return false;
          // Filter out Japanese animated series (anime) unless user requested Animation genre
          const isJaAnimated = item.language === 'ja' && item.genres.includes('Animation');
          if (isJaAnimated && !genre?.includes('16')) return false;
          return true;
        }
        return true;
      });

    // If fewer than 20 items returned from TMDB, fetch page 2 so user consistently gets 20 recommendations
    if (results.length < 20 && (data.total_pages || 1) > pageNum) {
      try {
        const data2 = await discoverTMDB({
          mediaType,
          genres: genre || undefined,
          minRating: minRatingNum || undefined,
          lang: lang || undefined,
          yearFrom: yFrom || undefined,
          yearTo: yTo || undefined,
          runtimeMin: runtimeRange.min,
          runtimeMax: runtimeRange.max,
          sortBy: tmdbSort[sort] || 'popularity.desc',
          provider: provider || undefined,
          page: pageNum + 1,
        });
        const more = (data2.results || [])
          .map(normalizeTMDBSearchResult)
          .filter(Boolean)
          .filter((item: any) => {
            if (mediaType === 'movie') return item.type === 'movie';
            if (mediaType === 'tv') {
              if (item.type !== 'series') return false;
              const isJaAnimated = item.language === 'ja' && item.genres.includes('Animation');
              if (isJaAnimated && !genre?.includes('16')) return false;
              return true;
            }
            return true;
          });
        results = [...results, ...more];
      } catch {}
    }

    // Ensure streaming provider tag is attached to all returned titles
    if (provider) {
      const p = provider.toLowerCase();
      const provName = PROVIDER_NAMES[p] || provider;
      results.forEach((r: any) => {
        if (!r.streamingSources || r.streamingSources.length === 0) {
          r.streamingSources = [{ name: provName, type: 'flatrate' }];
        }
      });
    }

    results = results.slice(0, 20);
    res.json({ success: true, results, totalResults: results.length, totalPages: data.total_pages || 1, page: pageNum });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Preference finder failed.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/discover/mood?mood=
// ──────────────────────────────────────────────────────────
export const moodDiscover = async (req: Request, res: Response): Promise<void> => {
  try {
    const mood = String(req.query.mood || '').toLowerCase();
    const page = parseInt(String(req.query.page || '1'));

    const moodConfig = MOOD_FILTERS[mood];
    if (!moodConfig) {
      res.status(400).json({
        success: false,
        message: `Unknown mood. Valid moods: ${Object.keys(MOOD_FILTERS).join(', ')}`,
      });
      return;
    }

    const [movies, series, anime] = await Promise.allSettled([
      discoverTMDB({
        mediaType: 'movie',
        genres: moodConfig.tmdbGenreIds,
        minRating: moodConfig.minRating,
        runtimeMax: moodConfig.maxRuntime,
        sortBy: 'popularity.desc',
        page,
      }),
      discoverTMDB({
        mediaType: 'tv',
        genres: moodConfig.tmdbGenreIds,
        minRating: moodConfig.minRating,
        sortBy: 'popularity.desc',
        page,
      }),
      discoverAnilist({
        genres: moodConfig.anilistGenres,
        minScore: Math.round(moodConfig.minRating * 10),
        sort: ['POPULARITY_DESC'],
        page,
      }),
    ]);

    res.json({
      success: true,
      mood,
      movies: movies.status === 'fulfilled' ? (movies.value.results || []).map(normalizeTMDBSearchResult).filter(Boolean) : [],
      series: series.status === 'fulfilled' ? (series.value.results || []).map(normalizeTMDBSearchResult).filter(Boolean) : [],
      anime: anime.status === 'fulfilled' ? (((anime.value as any)?.Page?.media || []).map(normalizeAnilist)) : [],
      availableMoods: Object.keys(MOOD_FILTERS),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Mood discovery failed.' });
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runChunkedDiscover(
  factories: Array<() => Promise<any>>,
  chunkSize = 22,
  delayMs = 140
): Promise<any[]> {
  const results: any[] = [];
  for (let i = 0; i < factories.length; i += chunkSize) {
    const chunk = factories.slice(i, i + chunkSize).map((fn) => fn());
    const settled = await Promise.allSettled(chunk);
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value) {
        results.push(s.value);
      }
    }
    if (i + chunkSize < factories.length) {
      await sleep(delayMs);
    }
  }
  return results;
}

// ──────────────────────────────────────────────────────────
// GET /api/finder/universe?batch=1|2|3
// Returns thousands of unique movies for the dense fisheye mosaic
// ──────────────────────────────────────────────────────────
export const getUniverse = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawBatch = String(req.query.batch || '1');
    const batch = rawBatch === '3' ? '3' : rawBatch === '2' ? '2' : '1';
    const cacheKey = `universe_v2_batch_${batch}`;
    const cached = universeCache.get<any[]>(cacheKey);
    if (cached) {
      res.json({ success: true, batch, total: cached.length, results: cached });
      return;
    }

    const factories: Array<() => Promise<any>> = [];

    if (batch === '1') {
      // Fast batch 1: 25 pages of popular movies (~500 unique movies)
      for (let p = 1; p <= 25; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 5.5, sortBy: 'popularity.desc', page: p })
        );
      }
    } else if (batch === '2') {
      // Deep batch 2: 95 pages across popularity, vote_count, and box office revenue
      for (let p = 26; p <= 70; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 5.2, sortBy: 'popularity.desc', page: p })
        );
      }
      for (let p = 1; p <= 30; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 6.0, sortBy: 'vote_count.desc', page: p })
        );
      }
      for (let p = 1; p <= 20; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 5.5, sortBy: 'revenue.desc', page: p })
        );
      }
    } else {
      // Deep batch 3: 130 more pages across deep popularity, top-rated classics, and recent acclaimed films
      for (let p = 71; p <= 150; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 5.0, sortBy: 'popularity.desc', page: p })
        );
      }
      for (let p = 1; p <= 30; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 6.8, sortBy: 'vote_average.desc', page: p })
        );
      }
      for (let p = 1; p <= 20; p++) {
        factories.push(() =>
          discoverTMDB({ mediaType: 'movie', minRating: 6.0, sortBy: 'primary_release_date.desc', page: p })
        );
      }
    }

    const payloads = await runChunkedDiscover(factories, 22, 140);
    const seen = new Set<string>();
    const results: any[] = [];

    for (const data of payloads) {
      const rawList = data?.results || [];
      for (const raw of rawList) {
        const norm = normalizeTMDBSearchResult({ ...raw, media_type: 'movie' });
        if (!norm || !norm.posterPath) continue;
        const key = String(norm.externalId);
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(norm);
      }
    }

    if (results.length > 0) {
      universeCache.set(cacheKey, results);
    }

    res.json({ success: true, batch, total: results.length, results });
  } catch (err) {
    console.error('Universe fetch error:', err);
    res.status(500).json({ success: false, message: 'Failed to load movie universe.' });
  }
};
