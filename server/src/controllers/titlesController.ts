import { Request, Response } from 'express';
import {
  searchTMDB,
  discoverTMDB,
  getTMDBDetails,
  getTMDBTrending,
  getTMDBTopRated,
  getTMDBNowPlaying,
  getTMDBUpcomingPremieres,
  getTMDBGenres,
  getDailyTrendingPage,
} from '../services/tmdbService';
import { searchAnilist, discoverAnilist, getAnilistDetails, getSeasonalAnime } from '../services/anilistService';
import { normalizeTMDBSearchResult, normalizeAnilist, normalizeTMDBMovie, normalizeTMDBTV } from '../services/normalizeService';

// ──────────────────────────────────────────────────────────
// GET /api/titles/search?q=&page=&type=
// ──────────────────────────────────────────────────────────
export const unifiedSearch = async (req: Request, res: Response): Promise<void> => {
  try {
    const q = String(req.query.q || '').trim();
    const page = parseInt(String(req.query.page || '1'));
    const type = req.query.type as string | undefined; // 'series' | 'movie' | 'anime'

    if (!q) {
      res.status(400).json({ success: false, message: 'Query parameter q is required.' });
      return;
    }

    let combined: any[] = [];

    if (type === 'anime') {
      try {
        const anilistData = await searchAnilist(q, page);
        combined = ((anilistData as any)?.Page?.media || []).map(normalizeAnilist);
      } catch {}
    } else if (type === 'series') {
      try {
        const tmdbData = await searchTMDB(q, page, 'tv');
        combined = (tmdbData.results || []).map(normalizeTMDBSearchResult).filter(Boolean);
        combined.forEach((item: any) => { item.type = 'series'; });
      } catch {}
    } else if (type === 'movie') {
      try {
        const tmdbData = await searchTMDB(q, page, 'movie');
        combined = (tmdbData.results || []).map(normalizeTMDBSearchResult).filter(Boolean);
        combined.forEach((item: any) => { item.type = 'movie'; });
      } catch {}
    } else {
      const [tmdbData, anilistData] = await Promise.allSettled([
        searchTMDB(q, page),
        searchAnilist(q, page),
      ]);

      const tmdbResults =
        tmdbData.status === 'fulfilled'
          ? (tmdbData.value.results || [])
              .map(normalizeTMDBSearchResult)
              .filter(Boolean)
          : [];

      const anilistResults =
        anilistData.status === 'fulfilled'
          ? ((anilistData.value as any)?.Page?.media || []).map(normalizeAnilist)
          : [];

      combined = [...tmdbResults, ...anilistResults];
    }

    res.json({
      success: true,
      results: combined,
      totalResults: combined.length,
      page,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Search failed.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/trending
// ──────────────────────────────────────────────────────────
export const getTrending = async (req: Request, res: Response): Promise<void> => {
  try {
    const timeWindow = req.query.window === 'day' ? 'day' : 'week';

    const [moviesTrending, tvTrending, anilistData] = await Promise.allSettled([
      getTMDBTrending('movie', timeWindow),
      getTMDBTrending('tv', timeWindow),
      discoverAnilist({ sort: ['POPULARITY_DESC'], page: 1 }),
    ]);

    const movies =
      moviesTrending.status === 'fulfilled'
        ? (moviesTrending.value.results || []).slice(0, 10).map(normalizeTMDBSearchResult).filter(Boolean)
        : [];

    const series =
      tvTrending.status === 'fulfilled'
        ? (tvTrending.value.results || []).slice(0, 10).map(normalizeTMDBSearchResult).filter(Boolean)
        : [];

    const anime =
      anilistData.status === 'fulfilled'
        ? ((anilistData.value as any)?.Page?.media || []).slice(0, 10).map(normalizeAnilist)
        : [];

    res.json({ success: true, movies, series, anime });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch trending.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/top-rated
// ──────────────────────────────────────────────────────────
export const getTopRated = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = parseInt(String(req.query.page || '1'));

    const [movies, tv, anime] = await Promise.allSettled([
      getTMDBTopRated('movie', page),
      getTMDBTopRated('tv', page),
      discoverAnilist({ sort: ['SCORE_DESC'], minScore: 70, page }),
    ]);

    res.json({
      success: true,
      movies: movies.status === 'fulfilled' ? (movies.value.results || []).map(normalizeTMDBSearchResult).filter(Boolean) : [],
      series: tv.status === 'fulfilled' ? (tv.value.results || []).map(normalizeTMDBSearchResult).filter(Boolean) : [],
      anime: anime.status === 'fulfilled' ? ((anime.value as any)?.Page?.media || []).map(normalizeAnilist) : [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch top rated.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/seasonal
// ──────────────────────────────────────────────────────────
export const getSeasonalContent = async (req: Request, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();

    const seasons: Record<string, string> = { winter: '1,2,3', spring: '4,5,6', summer: '7,8,9', fall: '10,11,12' };
    let currentSeason = 'fall';
    for (const [season, months] of Object.entries(seasons)) {
      if (months.split(',').includes(String(month))) { currentSeason = season; break; }
    }

    const [newMovies, anime] = await Promise.allSettled([
      getTMDBNowPlaying(),
      getSeasonalAnime(currentSeason, year),
    ]);

    res.json({
      success: true,
      season: `${currentSeason} ${year}`,
      newMovies: newMovies.status === 'fulfilled' ? (newMovies.value.results || []).slice(0, 20).map(normalizeTMDBSearchResult).filter(Boolean) : [],
      seasonalAnime: anime.status === 'fulfilled' ? ((anime.value as any)?.Page?.media || []).map(normalizeAnilist) : [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch seasonal.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/:source/:id  (detail page)
// ──────────────────────────────────────────────────────────
export const getTitleDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const source = String(req.params.source);
    const id = String(req.params.id);
    const requestedType = req.query.type as string | undefined;

    if (source === 'tmdb') {
      let data;
      let type: 'movie' | 'series' = 'movie';

      if (requestedType === 'series' || requestedType === 'tv') {
        try {
          data = await getTMDBDetails('tv', id);
          type = 'series';
        } catch {
          data = await getTMDBDetails('movie', id);
          type = 'movie';
        }
      } else if (requestedType === 'movie') {
        try {
          data = await getTMDBDetails('movie', id);
          type = 'movie';
        } catch {
          data = await getTMDBDetails('tv', id);
          type = 'series';
        }
      } else {
        try {
          data = await getTMDBDetails('movie', id);
          if (data?.success === false) throw new Error('not a movie');
        } catch {
          data = await getTMDBDetails('tv', id);
          type = 'series';
        }
      }

      const normalized = type === 'movie' ? normalizeTMDBMovie(data) : normalizeTMDBTV(data);
      res.json({ success: true, type, normalized, raw: data });
    } else if (source === 'anilist') {
      const data = await getAnilistDetails(parseInt(id, 10));
      const normalized = normalizeAnilist((data as any)?.Media);
      res.json({ success: true, type: 'anime', normalized, raw: (data as any)?.Media });
    } else {
      res.status(400).json({ success: false, message: 'Invalid source. Use tmdb or anilist.' });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch title details.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/genres
// ──────────────────────────────────────────────────────────
export const getGenres = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [movieGenres, tvGenres] = await Promise.all([
      getTMDBGenres('movie'),
      getTMDBGenres('tv'),
    ]);

    // Merge and deduplicate
    const genreMap = new Map<number, string>();
    [...(movieGenres.genres || []), ...(tvGenres.genres || [])].forEach((g: { id: number; name: string }) => {
      genreMap.set(g.id, g.name);
    });

    const merged = Array.from(genreMap.entries()).map(([id, name]) => ({ id, name }));
    res.json({ success: true, genres: merged });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch genres.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/premieres?page=1
// Auto-updating upcoming movie premieres with 4-6h cache
// ──────────────────────────────────────────────────────────
export const getPremieres = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = parseInt(String(req.query.page || '1'), 10) || 1;
    const data = await getTMDBUpcomingPremieres(page);

    const GENRE_MAP: Record<number, string> = {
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
      878: 'Sci-Fi',
      53: 'Thriller',
      10752: 'War',
      37: 'Western',
    };

    const rawList = Array.isArray(data.results) ? data.results : [];

    const normalized = rawList.map((item: any) => {
      const genres = Array.isArray(item.genres)
        ? item.genres.map((g: any) => g.name || g)
        : Array.isArray(item.genre_ids)
        ? item.genre_ids.map((gid: number) => GENRE_MAP[gid] || 'Film').filter(Boolean)
        : ['Film'];

      const dateStr = item.release_date || '';
      let formattedDate = 'Upcoming Premiere';
      if (dateStr) {
        try {
          const d = new Date(dateStr);
          formattedDate = d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
        } catch {
          formattedDate = dateStr;
        }
      }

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

      return {
        id: `tmdb-movie-${item.id}`,
        externalId: String(item.id),
        source: 'tmdb',
        type: 'movie',
        title: item.title || item.name || 'Untitled Premiere',
        originalTitle: item.original_title || item.original_name,
        director: item.director || 'Acclaimed Director',
        tagline: item.tagline || 'Experience the cinematic event of the season.',
        format: item.format || 'IMAX, Dolby Cinema & Digital',
        cast: item.cast_names || 'All-Star Ensemble Cast',
        reviewQuote: item.review_quote || 'An exhilarating, visually spectacular theatrical triumph crafted for the biggest screens.',
        reviewerName: item.reviewer_name || 'Film Critic Consensus',
        reviewerOutlet: item.reviewer_outlet || 'Rotten Tomatoes Verified',
        reviewerAvatar: item.reviewer_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
        overview: item.overview || 'Synopsis coming soon for this upcoming theatrical premiere.',
        releaseDate: dateStr,
        formattedDate,
        posterPath: poster,
        backdropPath: backdrop,
        rating: Math.round((item.vote_average || 7.5) * 10) / 10,
        voteCount: item.vote_count || 0,
        genres,
        category: genres[0] || 'Premiere',
        language: (item.original_language || 'English').toUpperCase(),
      };
    });

    const featured = normalized[0] || null;
    const highlights = normalized.slice(1, 5);
    const showcase = normalized.slice(5);

    res.json({
      success: true,
      featured,
      highlights,
      showcase,
      all: normalized,
      page: data.page || page,
      totalPages: data.total_pages || 1,
      totalResults: data.total_results || normalized.length,
      cachedAt: data.cachedAt || new Date().toISOString(),
      cacheDuration: '4 hours',
      attribution: {
        provider: 'TMDb',
        notice: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
        logoUrl: 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg',
        link: 'https://www.themoviedb.org',
      },
    });
  } catch (err) {
    console.error('Error fetching upcoming premieres:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch premieres.' });
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/titles/trending-daily?genre=28&language=all&lang=en-US
// ──────────────────────────────────────────────────────────
export const getDailyTrending = async (req: Request, res: Response): Promise<void> => {
  try {
    const genre = String(req.query.genre || '28');
    const language = String(req.query.language || req.query.lang_filter || 'all');
    const lang = String(req.query.lang || 'en-US');

    const data = await getDailyTrendingPage(genre, language, lang);
    res.json(data);
  } catch (err) {
    console.error('Error fetching daily trending page:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch daily trending movies.' });
  }
};

