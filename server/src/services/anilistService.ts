
const FALLBACK_ANIME_PAGE = {
  Page: {
    pageInfo: { total: 10, currentPage: 1, lastPage: 1, hasNextPage: false, perPage: 20 },
    media: [
      {
        id: 16498,
        title: { english: 'Attack on Titan', romaji: 'Shingeki no Kyojin', native: '進撃の巨人' },
        coverImage: { large: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg', medium: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg' },
        bannerImage: 'https://image.tmdb.org/t/p/w1280/yv4qRkXb1a1zO1sZ5T8Wc4n3m.jpg',
        averageScore: 86,
        popularity: 450000,
        genres: ['Action', 'Drama', 'Fantasy', 'Mystery'],
        episodes: 25,
        status: 'FINISHED',
        format: 'TV',
        startDate: { year: 2013, month: 4, day: 7 },
        description: 'Several hundred years ago, humans were nearly exterminated by giants. Eren Jaeger vows to cleanse the world of Titans.',
        streamingEpisodes: []
      },
      {
        id: 101922,
        title: { english: 'Demon Slayer: Kimetsu no Yaiba', romaji: 'Kimetsu no Yaiba', native: '鬼滅の刃' },
        coverImage: { large: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg', medium: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg' },
        bannerImage: 'https://image.tmdb.org/t/p/w1280/nTvM4mhqZlHIvUkIvdikWstXi64.jpg',
        averageScore: 84,
        popularity: 410000,
        genres: ['Action', 'Adventure', 'Fantasy', 'Supernatural'],
        episodes: 26,
        status: 'FINISHED',
        format: 'TV',
        startDate: { year: 2019, month: 4, day: 6 },
        description: 'Tanjiro Kamado sets out to become a demon slayer to avenge his family and cure his sister Nezuko.',
        streamingEpisodes: []
      },
      {
        id: 113415,
        title: { english: 'JUJUTSU KAISEN', romaji: 'Jujutsu Kaisen', native: '呪術廻戦' },
        coverImage: { large: 'https://image.tmdb.org/t/p/w500/fHpHzqLqF4p52127xRk9827.jpg', medium: 'https://image.tmdb.org/t/p/w500/fHpHzqLqF4p52127xRk9827.jpg' },
        bannerImage: 'https://image.tmdb.org/t/p/w1280/gmECX1DvFwQiF9ncZEhzSBECEjQ.jpg',
        averageScore: 85,
        popularity: 380000,
        genres: ['Action', 'Fantasy', 'Supernatural'],
        episodes: 24,
        status: 'FINISHED',
        format: 'TV',
        startDate: { year: 2020, month: 10, day: 3 },
        description: 'Yuji Itadori swallows a cursed talisman and enrolls in Tokyo Prefectural Jujutsu High School.',
        streamingEpisodes: []
      },
      {
        id: 1535,
        title: { english: 'Death Note', romaji: 'Death Note', native: 'DEATH NOTE' },
        coverImage: { large: 'https://image.tmdb.org/t/p/w500/iigTJJskR1PcjjPLi71306.jpg', medium: 'https://image.tmdb.org/t/p/w500/iigTJJskR1PcjjPLi71306.jpg' },
        bannerImage: 'https://image.tmdb.org/t/p/w1280/iigTJJskR1PcjjPLi71306.jpg',
        averageScore: 84,
        popularity: 390000,
        genres: ['Mystery', 'Psychological', 'Supernatural', 'Thriller'],
        episodes: 37,
        status: 'FINISHED',
        format: 'TV',
        startDate: { year: 2006, month: 10, day: 4 },
        description: 'A high school student discovers a supernatural notebook that allows him to kill anyone by writing their name.',
        streamingEpisodes: []
      },
      {
        id: 199,
        title: { english: 'Spirited Away', romaji: 'Sen to Chihiro no Kamikakushi', native: '千と千尋の神隠し' },
        coverImage: { large: 'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg', medium: 'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg' },
        bannerImage: 'https://image.tmdb.org/t/p/w1280/m4TUa2ciEWSlk37rOsjiSIvZDXE.jpg',
        averageScore: 88,
        popularity: 320000,
        genres: ['Adventure', 'Animation', 'Family', 'Fantasy'],
        episodes: 1,
        status: 'FINISHED',
        format: 'MOVIE',
        startDate: { year: 2001, month: 7, day: 20 },
        description: 'Chihiro wanders into a world ruled by gods, witches, and spirits, where humans are changed into beasts.',
        streamingEpisodes: []
      }
    ]
  }
};

import axios from 'axios';
import { config } from '../config';
import { getCache, setCache } from '../config/cache';

const anilistClient = axios.create({
  baseURL: config.anilist.baseUrl,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  timeout: 10000,
});

const gql = async <T = any>(query: string, variables: Record<string, unknown>): Promise<T> => {
  const { data } = await anilistClient.post('', { query, variables });
  if (data.errors) throw new Error(data.errors[0].message);
  return data.data as T;
};

// ──────────────────────────────────────────────────────────
// Search Anime
// ──────────────────────────────────────────────────────────
export const searchAnilist = async (search: string, page = 1) => {
  const cacheKey = `anilist:search:${search}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const query = `
    query ($search: String, $page: Int) {
      Page(page: $page, perPage: 20) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
          id title { romaji english } coverImage { medium large } averageScore
          genres episodes status format startDate { year } description(asHtml: false)
          streamingEpisodes { title thumbnail url site }
          mediaListEntry { status }
        }
      }
    }
  `;

  const data = await gql(query, { search, page });
  setCache(cacheKey, data, 1800);
  return data;
};

// ──────────────────────────────────────────────────────────
// Discover Anime (Preference Finder)
// ──────────────────────────────────────────────────────────
export interface AnilistDiscoverParams {
  genres?: string[];
  minScore?: number; // 0–100
  year?: number;
  sort?: string[];
  page?: number;
  perPage?: number;
  durationGreater?: number;
  durationLesser?: number;
  countryOfOrigin?: string;
}

export const discoverAnilist = async (params: AnilistDiscoverParams) => {
  const cacheKey = `anilist:discover:${JSON.stringify(params)}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const query = `
    query ($genres: [String], $averageScore_greater: Int, $seasonYear: Int, $sort: [MediaSort], $page: Int, $perPage: Int, $duration_greater: Int, $duration_lesser: Int, $countryOfOrigin: CountryCode) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { total currentPage lastPage hasNextPage perPage }
        media(
          type: ANIME,
          genre_in: $genres,
          averageScore_greater: $averageScore_greater,
          seasonYear: $seasonYear,
          sort: $sort,
          duration_greater: $duration_greater,
          duration_lesser: $duration_lesser,
          countryOfOrigin: $countryOfOrigin,
          isAdult: false
        ) {
          id title { romaji english } coverImage { medium large } bannerImage
          averageScore popularity genres episodes status format
          startDate { year month day } description(asHtml: false)
          streamingEpisodes { title thumbnail url site }
          studios(isMain: true) { nodes { name } }
          staff(sort: RELEVANCE) { edges { role node { id name { full } image { medium } } } }
        }
      }
    }
  `;

  const variables: Record<string, unknown> = {
    page: params.page || 1,
    perPage: params.perPage || 20,
    sort: params.sort || ['SCORE_DESC'],
  };

  if (params.genres?.length) variables.genres = params.genres;
  if (params.minScore) variables.averageScore_greater = params.minScore;
  if (params.year) variables.seasonYear = params.year;
  if (params.durationGreater) variables.duration_greater = params.durationGreater;
  if (params.durationLesser) variables.duration_lesser = params.durationLesser;
  if (params.countryOfOrigin) variables.countryOfOrigin = params.countryOfOrigin;

  try {
    const data = await gql(query, variables);
    setCache(cacheKey, data, 3600);
    return data;
  } catch (err) {
    console.warn('AniList live request failed, returning resilient fallback anime:', err);
    return FALLBACK_ANIME_PAGE;
  }
};

// ──────────────────────────────────────────────────────────
// Anime Details
// ──────────────────────────────────────────────────────────
export const getAnilistDetails = async (id: number) => {
  const cacheKey = `anilist:details:${id}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const query = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id title { romaji english native } coverImage { large extraLarge } bannerImage
        averageScore popularity genres episodes status format duration
        startDate { year month day } endDate { year month day }
        description(asHtml: false) trailer { id site }
        streamingEpisodes { title thumbnail url site }
        studios(isMain: true) { nodes { name } }
        staff(sort: RELEVANCE) { edges { role node { id name { full } image { medium } } } }
        characters(sort: ROLE) { edges { role node { id name { full } image { medium } } voiceActors(language: JAPANESE) { id name { full } image { medium } } } }
        relations { edges { relationType node { id title { romaji } type coverImage { medium } format } } }
        recommendations { nodes { rating mediaRecommendation { id title { romaji } coverImage { medium } averageScore } } }
      }
    }
  `;

  const data = await gql(query, { id });
  setCache(cacheKey, data, 3600 * 6);
  return data;
};

// ──────────────────────────────────────────────────────────
// Seasonal Anime
// ──────────────────────────────────────────────────────────
export const getSeasonalAnime = async (season: string, year: number, page = 1) => {
  const cacheKey = `anilist:seasonal:${season}:${year}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const query = `
    query ($season: MediaSeason, $seasonYear: Int, $page: Int) {
      Page(page: $page, perPage: 20) {
        pageInfo { total currentPage lastPage hasNextPage }
        media(season: $season, seasonYear: $seasonYear, type: ANIME, sort: POPULARITY_DESC, isAdult: false) {
          id title { romaji english } coverImage { medium large } averageScore
          genres episodes status format startDate { year }
        }
      }
    }
  `;

  const data = await gql(query, { season: season.toUpperCase(), seasonYear: year, page });
  setCache(cacheKey, data, 1800);
  return data;
};
