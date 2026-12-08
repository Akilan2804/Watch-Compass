import { Request, Response } from 'express';
import NodeCache from 'node-cache';
import { discoverTMDB } from '../services/tmdbService';
import { discoverAnilist } from '../services/anilistService';
import { normalizeTMDBSearchResult, normalizeAnilist } from '../services/normalizeService';

const universeCache = new NodeCache({ stdTTL: 86400 });

// Mood → filter map
const MOOD_FILTERS: Record<string, { genres: string[]; tmdbGenreIds: string; tvGenreIds: string; anilistGenres: string[]; minRating: number; maxRuntime?: number }> = {
  dark_thriller: { genres: ['Thriller', 'Crime', 'Mystery'], tmdbGenreIds: '53,80,9648', tvGenreIds: '80|9648', anilistGenres: ['Thriller', 'Mystery', 'Psychological'], minRating: 7 },
  feel_good: { genres: ['Comedy', 'Romance', 'Family'], tmdbGenreIds: '35,10749,10751', tvGenreIds: '35|10751', anilistGenres: ['Comedy', 'Slice of Life', 'Romance'], minRating: 6.5 },
  mind_bending: { genres: ['Sci-Fi', 'Mystery', 'Fantasy'], tmdbGenreIds: '878,9648,14', tvGenreIds: '10765,9648', anilistGenres: ['Sci-Fi', 'Psychological', 'Mystery'], minRating: 7 },
  short_funny: { genres: ['Comedy', 'Animation'], tmdbGenreIds: '35,16', tvGenreIds: '35', anilistGenres: ['Comedy'], minRating: 6, maxRuntime: 100 },
  action_packed: { genres: ['Action', 'Adventure'], tmdbGenreIds: '28,12', tvGenreIds: '10759', anilistGenres: ['Action', 'Adventure'], minRating: 6.5 },
  heartwarming: { genres: ['Drama', 'Romance', 'Family'], tmdbGenreIds: '18,10749,10751', tvGenreIds: '18|10751', anilistGenres: ['Drama', 'Romance', 'Slice of Life'], minRating: 7 },
  scary: { genres: ['Horror', 'Thriller'], tmdbGenreIds: '27,53', tvGenreIds: '9648|10765', anilistGenres: ['Horror', 'Thriller'], minRating: 6 },
  epic_fantasy: { genres: ['Fantasy', 'Adventure', 'Sci-Fi'], tmdbGenreIds: '14,12,878', tvGenreIds: '10765,10759', anilistGenres: ['Fantasy', 'Adventure', 'Action'], minRating: 7 },
};

const MOVIE_TO_TV_GENRE_ID: Record<string, string> = {
  '28': '10759',
  '12': '10759',
  '878': '10765',
  '14': '10765',
  '10749': '9840',
  '53': '9648',
  '27': '9648',
  '10752': '10768',
};

const TMDB_ID_TO_ANILIST_GENRE: Record<string, string> = {
  '28': 'Action',
  '12': 'Adventure',
  '16': 'Comedy',
  '35': 'Comedy',
  '80': 'Thriller',
  '99': 'Slice of Life',
  '18': 'Drama',
  '10751': 'Slice of Life',
  '14': 'Fantasy',
  '36': 'Drama',
  '27': 'Horror',
  '10402': 'Music',
  '9648': 'Mystery',
  '10749': 'Romance',
  '878': 'Sci-Fi',
  '53': 'Thriller',
  '10752': 'Action',
  '37': 'Adventure',
};

function mapGenresForMediaType(genreParam: string | undefined, type: string | undefined): string | undefined {
  if (!genreParam) return undefined;
  const parts = genreParam.split(',').map((s) => s.trim()).filter(Boolean);
  if (type === 'anime') {
    return Array.from(new Set(parts.map((g) => TMDB_ID_TO_ANILIST_GENRE[g] || g))).join(',');
  }
  if (type === 'series') {
    return Array.from(new Set(parts.map((g) => MOVIE_TO_TV_GENRE_ID[g] || g))).join(',');
  }
  return parts.join(',');
}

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
      batchSize = '1',
    } = req.query as Record<string, string>;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pagesPerBatch = Math.min(25, Math.max(1, parseInt(batchSize || '1', 10) || 1));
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
      max: 'HBO Max',
      paramount: 'Paramount+',
      zee5: 'ZEE5',
      sonyliv: 'SonyLIV',
    };

    const ANIME_GENRE_NAME_TO_TMDB_TV: Record<string, string> = {
      Action: '10759',
      Adventure: '10759',
      Comedy: '35',
      Drama: '18',
      Fantasy: '10765',
      'Sci-Fi': '10765',
      Mystery: '9648',
      Thriller: '9648',
      Horror: '9648',
      Music: '10402',
    };

    const mappedGenre = mapGenresForMediaType(genre, type);
    const ANILIST_COUNTRY_BY_LANG: Record<string, string> = {
      ja: 'JP',
      ko: 'KR',
      zh: 'CN',
    };

    // If anime type WITH a streaming provider filter, resolve genuinely available anime via TMDB Watch Providers
    if (type === 'anime' && provider) {
      const pKey = provider.toLowerCase();
      const provName = PROVIDER_NAMES[pKey] || provider;
      const animeLang = lang && ['ja', 'ko', 'zh'].includes(lang.toLowerCase()) ? lang.toLowerCase() : 'ja';
      const extraTvGenres = mappedGenre
        ? mappedGenre.split(',').map((g) => ANIME_GENRE_NAME_TO_TMDB_TV[g.trim()]).filter(Boolean)
        : [];
      const tvAnimeGenres = Array.from(new Set(['16', ...extraTvGenres])).join(',');

      const fetchProviderAnime = async (langFilter?: string) => {
        const [tvData, mvData] = await Promise.allSettled([
          discoverTMDB({
            mediaType: 'tv',
            genres: tvAnimeGenres,
            minRating: minRatingNum || undefined,
            minVotes: 0,
            lang: langFilter,
            yearFrom: yFrom || undefined,
            yearTo: yTo || undefined,
            sortBy: sort === 'release_date' ? 'first_air_date.desc' : tmdbSort[sort] || 'popularity.desc',
            provider,
            page: pageNum,
          }),
          discoverTMDB({
            mediaType: 'movie',
            genres: '16',
            minRating: minRatingNum || undefined,
            minVotes: 0,
            lang: langFilter,
            yearFrom: yFrom || undefined,
            yearTo: yTo || undefined,
            sortBy: tmdbSort[sort] || 'popularity.desc',
            provider,
            page: pageNum,
          }),
        ]);

        const tvItems = tvData.status === 'fulfilled'
          ? (tvData.value?.results || []).map(normalizeTMDBSearchResult).filter(Boolean)
          : [];
        const mvItems = mvData.status === 'fulfilled'
          ? (mvData.value?.results || []).map(normalizeTMDBSearchResult).filter(Boolean)
          : [];
        const totalAvail =
          (tvData.status === 'fulfilled' ? tvData.value?.total_results || 0 : 0) +
          (mvData.status === 'fulfilled' ? mvData.value?.total_results || 0 : 0);
        const totalPgs = Math.max(
          tvData.status === 'fulfilled' ? tvData.value?.total_pages || 1 : 1,
          mvData.status === 'fulfilled' ? mvData.value?.total_pages || 1 : 1
        );

        const interleaved: any[] = [];
        const maxLen = Math.max(tvItems.length, mvItems.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < tvItems.length) interleaved.push({ ...tvItems[i], type: 'anime' });
          if (i < mvItems.length) interleaved.push({ ...mvItems[i], type: 'anime' });
        }
        return { items: interleaved, totalAvail, totalPgs };
      };

      let primary = await fetchProviderAnime(animeLang);
      let results = primary.items;
      let totalAvailable = primary.totalAvail;
      let totalPages = Math.min(500, primary.totalPgs);

      // If a provider (e.g., Paramount+) carries mainly Western/dubbed animation rather than JP-tagged series, fall back cleanly to animation on that provider
      if (results.length < 5) {
        const broad = await fetchProviderAnime(undefined);
        const seen = new Set(results.map((r: any) => String(r.externalId)));
        for (const item of broad.items) {
          if (!seen.has(String(item.externalId))) {
            seen.add(String(item.externalId));
            results.push(item);
          }
        }
        totalAvailable = Math.max(totalAvailable, broad.totalAvail);
        totalPages = Math.max(totalPages, Math.min(500, broad.totalPgs));
      }

      results.forEach((r: any) => {
        if (!r.streamingSources || r.streamingSources.length === 0) {
          r.streamingSources = [{ name: provName, type: 'flatrate' }];
        }
      });

      if (pagesPerBatch === 1) {
        results = results.slice(0, 20);
      }
      const hasMoreAniProv = pageNum < totalPages;
      res.json({
        success: true,
        results,
        totalResults: results.length,
        totalAvailable: totalAvailable || results.length,
        totalPages: Math.max(1, totalPages),
        page: pageNum,
        nextPage: hasMoreAniProv ? pageNum + 1 : null,
        hasMore: hasMoreAniProv,
      });
      return;
    }

    // If anime type without provider filter, use AniList
    if (type === 'anime') {
      const anilistGenres = mappedGenre ? mappedGenre.split(',') : [];
      const anilistCountry = lang ? ANILIST_COUNTRY_BY_LANG[lang.toLowerCase()] : undefined;
      const baseAnilistParams = {
        minScore: minRatingNum ? Math.round(minRatingNum * 10) : undefined,
        year: yFrom ? parseInt(yFrom) : undefined,
        sort: anilistSort[sort] || ['POPULARITY_DESC'],
        durationGreater: runtimeRange.min,
        durationLesser: runtimeRange.max ? runtimeRange.max / 60 : undefined, // AniList uses minutes per episode
        countryOfOrigin: anilistCountry,
      };
      const anilistPagesCount = Math.min(pagesPerBatch, 5);
      const data = await discoverAnilist({
        ...baseAnilistParams,
        genres: anilistGenres.length ? anilistGenres : undefined,
        page: pageNum,
        perPage: pagesPerBatch > 1 ? 50 : 20,
      });

      let results = ((data as any)?.Page?.media || []).map(normalizeAnilist);
      const pageInfo = (data as any)?.Page?.pageInfo || {};

      // If strict multi-genre AND returned too few anime, widen to primary genre
      if (results.length < 5 && anilistGenres.length > 1) {
        try {
          const wider = await discoverAnilist({
            ...baseAnilistParams,
            genres: [anilistGenres[0]],
            page: pageNum,
            perPage: pagesPerBatch > 1 ? 50 : 20,
          });
          results = [...results, ...(((wider as any)?.Page?.media || []).map(normalizeAnilist))];
        } catch {}
      }

      // Fetch extra batch pages if requested and available
      const endAniPage = pageNum + anilistPagesCount - 1;
      if (pagesPerBatch > 1 && pageInfo.hasNextPage) {
        const extraPromises: Promise<any>[] = [];
        for (let p = pageNum + 1; p <= endAniPage; p++) {
          extraPromises.push(
            discoverAnilist({
              ...baseAnilistParams,
              genres: anilistGenres.length ? anilistGenres : undefined,
              page: p,
              perPage: 50,
            })
          );
        }
        const settledAni = await Promise.allSettled(extraPromises);
        const seenAni = new Set(results.map((r: any) => String(r.externalId)));
        for (const s of settledAni) {
          if (s.status !== 'fulfilled') continue;
          for (const raw of (s.value as any)?.Page?.media || []) {
            const norm = normalizeAnilist(raw);
            if (!seenAni.has(String(norm.externalId))) {
              seenAni.add(String(norm.externalId));
              results.push(norm);
            }
          }
        }
      } else if (results.length < 20) {
        try {
          const data2 = await discoverAnilist({
            ...baseAnilistParams,
            genres: anilistGenres.length ? anilistGenres : undefined,
            page: pageNum + 1,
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

      if (pagesPerBatch === 1) {
        results = results.slice(0, 20);
      }
      const nextAniPage = endAniPage + 1;
      const hasMoreAni = Boolean(pageInfo.hasNextPage) && (!pageInfo.lastPage || nextAniPage <= pageInfo.lastPage);
      res.json({
        success: true,
        results,
        totalResults: results.length,
        totalAvailable: pageInfo.total || results.length,
        totalPages: pageInfo.lastPage || 1,
        page: pageNum,
        nextPage: hasMoreAni ? nextAniPage : null,
        hasMore: hasMoreAni,
      });
      return;
    }

    // Movie or Series → TMDB
    const mediaType = type === 'series' ? 'tv' : 'movie';
    let effectiveGenres = mappedGenre || undefined;
    const baseTmdbParams = {
      mediaType: mediaType as 'movie' | 'tv',
      minRating: minRatingNum || undefined,
      lang: lang || undefined,
      yearFrom: yFrom || undefined,
      yearTo: yTo || undefined,
      runtimeMin: runtimeRange.min,
      runtimeMax: runtimeRange.max,
      sortBy: tmdbSort[sort] || 'popularity.desc',
      provider: provider || undefined,
    };

    let data = await discoverTMDB({
      ...baseTmdbParams,
      genres: effectiveGenres,
      page: pageNum,
    });

    const filterStrictType = (rawItems: any[]) =>
      rawItems
        .map(normalizeTMDBSearchResult)
        .filter(Boolean)
        .filter((item: any) => {
          if (mediaType === 'movie') return item.type === 'movie';
          if (mediaType === 'tv') {
            if (item.type !== 'series') return false;
            const isJaAnimated = item.language === 'ja' && item.genres.includes('Animation');
            if (isJaAnimated && !effectiveGenres?.includes('16')) return false;
            return true;
          }
          return true;
        });

    let results = filterStrictType(data.results || []);

    const appendUnique = (incoming: any[]) => {
      const seen = new Set(results.map((r: any) => String(r.externalId)));
      for (const item of incoming) {
        if (!seen.has(String(item.externalId))) {
          seen.add(String(item.externalId));
          results.push(item);
        }
      }
    };

    // If comma-separated AND genres returned too few titles, broaden to OR (|) so recommendations stay rich
    if (results.length < 5 && effectiveGenres && effectiveGenres.includes(',')) {
      try {
        const orGenres = effectiveGenres.replace(/,/g, '|');
        const orData = await discoverTMDB({
          ...baseTmdbParams,
          genres: orGenres,
          page: pageNum,
        });
        const orResults = filterStrictType(orData.results || []);
        if (orResults.length > results.length) {
          effectiveGenres = orGenres;
          data = orData;
          results = orResults;
        }
      } catch {}
    }

    // For specific languages (e.g., Kollywood Tamil TV shows or regional cinema), relax vote count if initial matches are sparse
    let usedRelaxedVotes = false;
    if (lang && results.length < 10) {
      try {
        const relaxedVotesData = await discoverTMDB({
          ...baseTmdbParams,
          genres: effectiveGenres,
          minVotes: isMovie ? 2 : 0,
          page: pageNum,
        });
        const relaxedResults = filterStrictType(relaxedVotesData.results || []);
        if (relaxedResults.length > results.length) {
          usedRelaxedVotes = true;
          if ((relaxedVotesData.total_results || 0) > (data.total_results || 0)) {
            data = relaxedVotesData;
          }
        }
        appendUnique(relaxedResults);
      } catch {}
    }

    const effectiveTotalPages = Math.min(500, data.total_pages || 1);
    const maxBatchEnd = pagesPerBatch > 1
      ? Math.min(effectiveTotalPages, pageNum + pagesPerBatch - 1)
      : pageNum;

    // Fetch multi-page batch concurrently in polite waves of 6 so each request loads hundreds cleanly
    if (maxBatchEnd > pageNum) {
      const batchPages: number[] = [];
      for (let p = pageNum + 1; p <= maxBatchEnd; p++) {
        batchPages.push(p);
      }
      for (let i = 0; i < batchPages.length; i += 6) {
        const wave = batchPages.slice(i, i + 6).map((p) =>
          discoverTMDB({
            ...baseTmdbParams,
            genres: effectiveGenres,
            ...(usedRelaxedVotes ? { minVotes: isMovie ? 2 : 0 } : {}),
            page: p,
          })
        );
        const settled = await Promise.allSettled(wave);
        for (const s of settled) {
          if (s.status === 'fulfilled' && s.value?.results) {
            appendUnique(filterStrictType(s.value.results));
          }
        }
        if (i + 6 < batchPages.length) await sleep(60);
      }
    } else if (results.length < 20 && effectiveTotalPages > pageNum) {
      try {
        const data2 = await discoverTMDB({
          ...baseTmdbParams,
          genres: effectiveGenres,
          page: pageNum + 1,
        });
        appendUnique(filterStrictType(data2.results || []));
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

    if (pagesPerBatch === 1) {
      results = results.slice(0, 20);
    }
    const nextPage = maxBatchEnd < effectiveTotalPages ? maxBatchEnd + 1 : null;
    res.json({
      success: true,
      results,
      totalResults: results.length,
      totalAvailable: data.total_results || results.length,
      totalPages: effectiveTotalPages,
      page: pageNum,
      nextPage,
      hasMore: nextPage !== null,
    });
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
        genres: moodConfig.tvGenreIds,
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

const INDUSTRY_CONFIG: Record<string, { lang: string; minVotes: number }> = {
  hollywood: { lang: 'en', minVotes: 5 },
  kollywood: { lang: 'ta', minVotes: 0 },
  bollywood: { lang: 'hi', minVotes: 0 },
  tollywood: { lang: 'te', minVotes: 0 },
  mollywood: { lang: 'ml', minVotes: 0 },
  korean: { lang: 'ko', minVotes: 1 },
  japanese: { lang: 'ja', minVotes: 1 },
};

const ERA_RANGES: Record<string, { yearFrom: string; yearTo: string; minYear: number; maxYear: number }> = {
  '90s': { yearFrom: '1990', yearTo: '1999', minYear: 1990, maxYear: 1999 },
  '2000s': { yearFrom: '2000', yearTo: '2009', minYear: 2000, maxYear: 2009 },
  '2010s': { yearFrom: '2010', yearTo: '2019', minYear: 2010, maxYear: 2019 },
  '2020s': { yearFrom: '2020', yearTo: '2027', minYear: 2020, maxYear: 2027 },
};

interface UniverseStream {
  lang: string;
  minVotes: number;
  eraKey: string;
  yearFrom: string;
  yearTo: string;
  minYear: number;
  maxYear: number;
  startPage: number;
  endPage: number;
}

async function fetchStream(stream: UniverseStream): Promise<any[]> {
  const collected: any[] = [];
  const chunkSize = 8;

  for (let pStart = stream.startPage; pStart <= stream.endPage; pStart += chunkSize) {
    const pEnd = Math.min(stream.endPage, pStart + chunkSize - 1);
    const promises: Promise<any>[] = [];
    for (let p = pStart; p <= pEnd; p++) {
      promises.push(
        discoverTMDB({
          mediaType: 'movie',
          lang: stream.lang,
          minVotes: stream.minVotes,
          yearFrom: stream.yearFrom,
          yearTo: stream.yearTo,
          sortBy: 'popularity.desc',
          page: p,
        })
      );
    }

    const settled = await Promise.allSettled(promises);
    let hitEnd = false;

    for (const s of settled) {
      if (s.status !== 'fulfilled' || !s.value) continue;
      const rawList = s.value.results || [];
      if (rawList.length === 0) {
        hitEnd = true;
      }
      for (const raw of rawList) {
        const norm = normalizeTMDBSearchResult({ ...raw, media_type: 'movie' });
        if (!norm || !norm.posterPath) continue;
        // Strict language & era verification
        if ((norm.language || '').toLowerCase() !== stream.lang) continue;
        if (norm.year && (norm.year < stream.minYear || norm.year > stream.maxYear)) continue;
        collected.push(norm);
      }
      if ((s.value.total_pages || 0) <= pEnd) {
        hitEnd = true;
      }
    }

    if (hitEnd) break;
    if (pEnd < stream.endPage) await sleep(110);
  }

  return collected;
}

// ──────────────────────────────────────────────────────────
// GET /api/finder/universe?industry=all|hollywood|kollywood|...&era=all|90s|2000s|2010s|2020s&batch=1|2|3|4
// Returns up to 5,000-6,000+ unique movies across industries and eras (90s to current)
// ──────────────────────────────────────────────────────────
export const getUniverse = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawIndustry = String(req.query.industry || 'all').toLowerCase();
    const industry = INDUSTRY_CONFIG[rawIndustry] ? rawIndustry : 'all';

    const rawEra = String(req.query.era || 'all').toLowerCase();
    const era = ERA_RANGES[rawEra] ? rawEra : 'all';

    const rawBatch = String(req.query.batch || '1');
    const batch = ['1', '2', '3', '4'].includes(rawBatch) ? rawBatch : '1';

    const cacheKey = `universe_v3_${industry}_${era}_b${batch}`;
    const cached = universeCache.get<any[]>(cacheKey);
    if (cached) {
      res.json({ success: true, industry, era, batch, total: cached.length, results: cached });
      return;
    }

    const industriesToFetch =
      industry === 'all'
        ? ['hollywood', 'kollywood', 'bollywood', 'tollywood', 'mollywood', 'korean', 'japanese']
        : [industry];
    const erasToFetch = era === 'all' ? ['90s', '2000s', '2010s', '2020s'] : [era];

    // Page range per stream tailored by stream count so batch 1 is fast (~28 pages) and batches 1-4 reach 5,000-6,000+
    const streamCount = industriesToFetch.length * erasToFetch.length;
    let startPage = 1;
    let endPage = 1;

    if (streamCount >= 20) {
      // 7 industries x 4 eras = 28 streams
      if (batch === '1') { startPage = 1; endPage = 1; }
      else if (batch === '2') { startPage = 2; endPage = 5; }
      else if (batch === '3') { startPage = 6; endPage = 10; }
      else { startPage = 11; endPage = 15; }
    } else if (streamCount >= 6) {
      // 7 industries x 1 era = 7 streams
      if (batch === '1') { startPage = 1; endPage = 4; }
      else if (batch === '2') { startPage = 5; endPage = 18; }
      else if (batch === '3') { startPage = 19; endPage = 34; }
      else { startPage = 35; endPage = 52; }
    } else if (streamCount >= 3) {
      // 1 industry x 4 eras = 4 streams
      if (batch === '1') { startPage = 1; endPage = 7; }
      else if (batch === '2') { startPage = 8; endPage = 30; }
      else if (batch === '3') { startPage = 31; endPage = 56; }
      else { startPage = 57; endPage = 86; }
    } else {
      // 1 industry x 1 era = 1 stream
      if (batch === '1') { startPage = 1; endPage = 25; }
      else if (batch === '2') { startPage = 26; endPage = 100; }
      else if (batch === '3') { startPage = 101; endPage = 190; }
      else { startPage = 191; endPage = 290; }
    }

    const streams: UniverseStream[] = [];
    for (const indKey of industriesToFetch) {
      const cfg = INDUSTRY_CONFIG[indKey];
      for (const eraKey of erasToFetch) {
        const range = ERA_RANGES[eraKey];
        streams.push({
          lang: cfg.lang,
          minVotes: cfg.minVotes,
          eraKey,
          yearFrom: range.yearFrom,
          yearTo: range.yearTo,
          minYear: range.minYear,
          maxYear: range.maxYear,
          startPage,
          endPage,
        });
      }
    }

    // Run streams in waves of 4 to respect TMDB rate limits
    const streamBuckets: any[][] = [];
    for (let i = 0; i < streams.length; i += 4) {
      const wave = streams.slice(i, i + 4).map((s) => fetchStream(s));
      const waveResults = await Promise.all(wave);
      streamBuckets.push(...waveResults);
      if (i + 4 < streams.length) await sleep(120);
    }

    // Round-robin interleave across all industries & eras so mosaic mixes 90s–current evenly
    const seen = new Set<string>();
    const results: any[] = [];
    const maxLen = streamBuckets.reduce((m, b) => Math.max(m, b.length), 0);

    for (let idx = 0; idx < maxLen; idx++) {
      for (const bucket of streamBuckets) {
        if (idx >= bucket.length) continue;
        const item = bucket[idx];
        const key = String(item.externalId);
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(item);
      }
    }

    if (results.length > 0) {
      universeCache.set(cacheKey, results);
    }

    res.json({ success: true, industry, era, batch, total: results.length, results });
  } catch (err) {
    console.error('Universe fetch error:', err);
    res.status(500).json({ success: false, message: 'Failed to load movie universe.' });
  }
};
