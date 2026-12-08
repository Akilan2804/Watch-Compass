import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  FiFilter,
  FiTv,
  FiFilm,
  FiGlobe,
  FiStar,
  FiCheck,
  FiX,
  FiPlay,
  FiRefreshCw,
} from 'react-icons/fi';
import { FaDice } from 'react-icons/fa';
import { finderAPI, libraryAPI, titlesAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import { STREAMING_PROVIDERS } from '../../types';
import { useAuth } from '../../hooks/useAuth';
import TopBar from '../../components/TopBar/TopBar';
import './Finder.css';

const SORT_OPTIONS = [
  { value: 'popularity', label: 'People Watched' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'release_date', label: 'Release Date' },
];

const CINEMA_LANGUAGE_PILLS = [
  { code: '', label: 'All Languages', icon: '🌐' },
  { code: 'ta', label: 'Kollywood (Tamil)', icon: '🎬' },
  { code: 'en', label: 'Hollywood', icon: '🎥' },
  { code: 'hi', label: 'Bollywood (Hindi)', icon: '🎞️' },
  { code: 'te', label: 'Tollywood (Telugu)', icon: '⭐' },
  { code: 'ml', label: 'Mollywood (Malayalam)', icon: '🌴' },
  { code: 'kn', label: 'Sandalwood (Kannada)', icon: '🟡' },
  { code: 'ko', label: 'Korean', icon: '🇰🇷' },
];

const WORLD_LANGUAGES = [
  { code: '', label: 'All World Languages' },
  { code: 'ta', label: 'Kollywood — Tamil' },
  { code: 'en', label: 'Hollywood — English' },
  { code: 'hi', label: 'Bollywood — Hindi' },
  { code: 'te', label: 'Tollywood — Telugu' },
  { code: 'ml', label: 'Mollywood — Malayalam' },
  { code: 'kn', label: 'Sandalwood — Kannada' },
  { code: 'bn', label: 'Bengali' },
  { code: 'mr', label: 'Marathi' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'ko', label: 'Korean (K-Cinema / K-Drama)' },
  { code: 'ja', label: 'Japanese' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'zh', label: 'Chinese / Mandarin' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'tr', label: 'Turkish' },
  { code: 'th', label: 'Thai' },
  { code: 'ar', label: 'Arabic' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ru', label: 'Russian' },
  { code: 'id', label: 'Indonesian' },
];

// TMDb Movie genre name → ID mapping
const TMDB_MOVIE_GENRE_IDS: Record<string, number> = {
  'Action': 28,
  'Adventure': 12,
  'Animation': 16,
  'Comedy': 35,
  'Crime': 80,
  'Documentary': 99,
  'Drama': 18,
  'Family': 10751,
  'Fantasy': 14,
  'History': 36,
  'Horror': 27,
  'Music': 10402,
  'Mystery': 9648,
  'Romance': 10749,
  'Science Fiction': 878,
  'Thriller': 53,
  'War': 10752,
  'Western': 37,
  'Psychological': 53,
  'Supernatural': 14,
};

// TMDb TV genre name → ID mapping
const TMDB_TV_GENRE_IDS: Record<string, number> = {
  'Action': 10759,
  'Adventure': 10759,
  'Animation': 16,
  'Comedy': 35,
  'Crime': 80,
  'Documentary': 99,
  'Drama': 18,
  'Family': 10751,
  'Fantasy': 10765,
  'History': 18,
  'Horror': 9648,
  'Music': 10402,
  'Mystery': 9648,
  'Romance': 9840,
  'Science Fiction': 10765,
  'Thriller': 9648,
  'War': 10768,
  'Western': 37,
  'Psychological': 9648,
  'Supernatural': 10765,
};

export default function Finder() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Primary mode: 'series' | 'movie' | 'anime'
  const [type, setType] = useState<'series' | 'movie' | 'anime'>(
    (searchParams.get('type') as any) || 'series'
  );

  // Sub-bar tabs: 'mylist' | 'trending' | 'premieres'
  const [subTab] = useState<'mylist' | 'trending' | 'premieres'>('trending');

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState(searchParams.get('provider') || '');
  const [selectedLanguage, setSelectedLanguage] = useState(searchParams.get('lang') || '');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [minRating, setMinRating] = useState(parseFloat(searchParams.get('minRating') || '0'));
  const [yearFilter, setYearFilter] = useState(searchParams.get('year') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'popularity');
  const [sortAsc] = useState(false); // direction locked to descending (button removed)
  const [hideWatched] = useState(false);

  // Library cache for hide-watched and my-list tab
  const [libraryIds, setLibraryIds] = useState<Set<string>>(new Set());

  // Results + Multi-page deep catalog pagination
  const [results, setResults] = useState<NormalizedTitle[]>([]);
  const [totalAvailable, setTotalAvailable] = useState<number>(0);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<NormalizedTitle[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const activeQueryIdRef = useRef(0);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const randomPickStorageKey = user
    ? `wc_last_random_pick_${user.email?.toLowerCase() || user.id}`
    : 'wc_last_random_pick_guest';

  // Persist random pick per user across navigation until the user changes any filter
  const [rolledTitle, setRolledTitle] = useState<NormalizedTitle | null>(() => {
    try {
      const saved = sessionStorage.getItem(randomPickStorageKey);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [rollModalOpen, setRollModalOpen] = useState(false);
  const [isRolling, setIsRolling] = useState(false);
  const [diceFace, setDiceFace] = useState('🎲');

  // Sync type from URL query params
  useEffect(() => {
    const urlType = searchParams.get('type');
    if (urlType === 'movie' || urlType === 'series' || urlType === 'anime') {
      setType(urlType);
    }
  }, [searchParams]);

  // Load user library
  useEffect(() => {
    if (user) {
      libraryAPI.getAll().then((res) => {
        const ids = new Set<string>((res.data.entries || []).map((e: any) => String(e.externalId)));
        setLibraryIds(ids);
      }).catch(console.error);
    }
  }, [user]);

  // Clear random pick banner only when user modifies any filter
  const filterChangeInitRef = useRef(false);
  useEffect(() => {
    if (!filterChangeInitRef.current) {
      filterChangeInitRef.current = true;
      return;
    }
    setRolledTitle(null);
    try {
      sessionStorage.removeItem(randomPickStorageKey);
    } catch {}
  }, [type, selectedGenres, minRating, selectedProvider, selectedLanguage, yearFilter, searchQuery, randomPickStorageKey]);

  // Convert yearFilter ("2024", "2010s", "2000s") to yearFrom / yearTo
  const getYearRange = (val: string) => {
    if (!val) return { yearFrom: undefined, yearTo: undefined };
    if (val === '2010s') return { yearFrom: '2010', yearTo: '2019' };
    if (val === '2000s') return { yearFrom: '2000', yearTo: '2009' };
    return { yearFrom: val, yearTo: val };
  };

  const buildFinderParams = useCallback((pageNum: number, batchSize: number) => {
    let genreParam: string | undefined;
    if (selectedGenres.length > 0) {
      if (type === 'anime') {
        genreParam = selectedGenres.join(',');
      } else {
        const genreIdMap = type === 'series' ? TMDB_TV_GENRE_IDS : TMDB_MOVIE_GENRE_IDS;
        const ids = selectedGenres
          .map((g) => genreIdMap[g])
          .filter(Boolean);
        genreParam = ids.length > 0 ? ids.join(',') : undefined;
      }
    }

    const { yearFrom, yearTo } = getYearRange(yearFilter);
    return {
      type,
      genre: genreParam,
      minRating,
      lang: selectedLanguage || undefined,
      provider: selectedProvider || undefined,
      yearFrom,
      yearTo,
      sort,
      page: pageNum,
      batchSize,
    };
  }, [type, selectedGenres, minRating, selectedLanguage, selectedProvider, yearFilter, sort]);

  const handleSearch = useCallback(async () => {
    const reqId = ++activeQueryIdRef.current;
    setLoading(true);
    try {
      const res = await finderAPI.find(buildFinderParams(1, 10));
      if (activeQueryIdRef.current !== reqId) return;

      let items: NormalizedTitle[] = res.data.results || [];
      if (sortAsc) {
        items = [...items].reverse();
      }
      setResults(items);
      setTotalAvailable(res.data.totalAvailable || items.length);
      setNextPage(res.data.nextPage ?? null);
      setHasMore(Boolean(res.data.hasMore));
    } catch (err) {
      console.error('Finder error:', err);
    } finally {
      if (activeQueryIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [buildFinderParams, sortAsc]);

  const loadMoreBatches = useCallback(async (batchPagesPerStep = 10, totalSteps = 1) => {
    if (loading || loadingMore || !hasMore || !nextPage) return;
    const reqId = activeQueryIdRef.current;
    setLoadingMore(true);
    let cursorPage: number | null = nextPage;
    let moreLeft: boolean = hasMore;

    try {
      for (let step = 0; step < totalSteps; step++) {
        if (!moreLeft || !cursorPage || activeQueryIdRef.current !== reqId) break;
        const res = await finderAPI.find(buildFinderParams(cursorPage, batchPagesPerStep));
        if (activeQueryIdRef.current !== reqId) break;

        let incoming: NormalizedTitle[] = res.data.results || [];
        if (sortAsc) {
          incoming = [...incoming].reverse();
        }

        setResults((prev) => {
          const seen = new Set(prev.map((p) => String(p.externalId)));
          const merged = [...prev];
          for (const item of incoming) {
            const key = String(item.externalId);
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(item);
            }
          }
          return merged;
        });

        cursorPage = res.data.nextPage ?? null;
        moreLeft = Boolean(res.data.hasMore) && cursorPage !== null;
        setTotalAvailable(res.data.totalAvailable || 0);
        setNextPage(cursorPage);
        setHasMore(moreLeft);
      }
    } catch (err) {
      console.error('Finder load-more error:', err);
    } finally {
      if (activeQueryIdRef.current === reqId) {
        setLoadingMore(false);
      }
    }
  }, [buildFinderParams, hasMore, loading, loadingMore, nextPage, sortAsc]);

  // Search when filters change
  useEffect(() => {
    handleSearch();
  }, [handleSearch, subTab]);

  // Auto-load next batch seamlessly via IntersectionObserver as user scrolls down
  useEffect(() => {
    if (searchQuery.trim() || !hasMore || loading || loadingMore) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreBatches(10, 1);
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMoreBatches, loading, loadingMore, searchQuery]);

  const handleSearchQueryChange = (val: string) => {
    setSearchQuery(val);
    if (val.trim().length < 2) {
      setSearchResults(null);
      setIsSearching(false);
    } else {
      setIsSearching(true);
    }
  };

  // Live title search across full database when user enters a query in the filter search box
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;

    const timer = setTimeout(async () => {
      try {
        const res = await titlesAPI.search(q, 1, type);
        const searchItems: NormalizedTitle[] = (res.data.results || []).filter((item: NormalizedTitle) => item.type === type);
        setSearchResults(searchItems);
      } catch (err) {
        console.error('Finder title search error:', err);
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, type]);

  // Roll Random Dice with center animated rolling dice
  const handleRollDice = () => {
    // Pick strictly from user's actively filtered items matching active category
    const pool = (displayedItems.length > 0 ? displayedItems : results).filter((i) => i.type === type);
    if (pool.length === 0) return;

    setRollModalOpen(true);
    setIsRolling(true);
    setRolledTitle(null);

    // Rapidly cycle dice faces during roll animation
    const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅', '🎲'];
    let count = 0;
    const interval = setInterval(() => {
      setDiceFace(faces[count % faces.length]);
      count++;
    }, 75);

    // Settle roll after 1.25s
    setTimeout(() => {
      clearInterval(interval);
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      setRolledTitle(chosen);
      try {
        sessionStorage.setItem(randomPickStorageKey, JSON.stringify(chosen));
      } catch {}
      setIsRolling(false);
    }, 1250);
  };

  const handleCloseRollModal = () => {
    setRollModalOpen(false);
    setIsRolling(false);
    if (rolledTitle) {
      setTimeout(() => {
        const elem = document.getElementById(`card-${rolledTitle.id}`);
        if (elem) {
          elem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    }
  };

  const toggleGenre = (genreNameOrId: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreNameOrId)
        ? prev.filter((g) => g !== genreNameOrId)
        : [...prev, genreNameOrId]
    );
  };

  // Real-time active filtering and sorting of displayed items
  const displayedItems = useMemo(() => {
    // If user is searching via the search box, use searchResults
    if (searchResults !== null) {
      let items = searchResults.filter((item) => {
        // Strict Type Enforcement: Only show titles matching the active tab
        if (item.type !== type) return false;
        // Language filter when active
        if (selectedLanguage && type !== 'anime' && item.language?.toLowerCase() !== selectedLanguage.toLowerCase()) {
          return false;
        }
        // Hide Watched
        if (hideWatched && libraryIds.has(String(item.externalId))) return false;
        // Sub-tab My List
        if (subTab === 'mylist') return libraryIds.has(String(item.externalId));
        // Score Range / Min Rating (only if item has a rating > 0)
        if (typeof item.rating === 'number' && item.rating > 0 && item.rating < minRating) return false;
        return true;
      });

      return items;
    }

    // Normal browsing/filtering:
    // `results` is ALREADY retrieved from /api/finder with all filters:
    // type, genre, minRating, lang, provider, yearFrom, yearTo, and sort!
    let items = results.filter((item) => {
      // Strict Type Enforcement: Only show titles matching the active tab
      if (item.type !== type) return false;
      // 1. Hide Watched
      if (hideWatched && libraryIds.has(String(item.externalId))) return false;
      // 2. Sub-tab My List
      if (subTab === 'mylist') return libraryIds.has(String(item.externalId));
      return true;
    });

    return items;
  }, [results, searchResults, hideWatched, subTab, libraryIds, minRating, type, selectedLanguage]);

  const pageTitle = type === 'series' ? 'TV SHOWS' : type === 'movie' ? 'MOVIES' : 'ANIME';

  return (
    <div className="simkl-finder-page" id="simkl-finder-page">
      {/* ── 1. Top Sub-Navigation Toolbar (SIMKL style) ── */}
      <div className="simkl-subnav-bar">
        <div className="subnav-left">
          {/* Main Category Pills */}
          <div className="subnav-category-pills">
            <button
              className={`cat-pill ${type === 'series' ? 'active' : ''}`}
              onClick={() => {
                setType('series');
                setSearchParams({ type: 'series' });
                setSearchResults(null);
                setSearchQuery('');
              }}
            >
              <FiTv size={13} style={{ marginRight: 6 }} /> TV SHOWS
            </button>
            <button
              className={`cat-pill ${type === 'movie' ? 'active' : ''}`}
              onClick={() => {
                setType('movie');
                setSearchParams({ type: 'movie' });
                setSearchResults(null);
                setSearchQuery('');
              }}
            >
              <FiFilm size={13} style={{ marginRight: 6 }} /> MOVIES
            </button>
            <button
              className={`cat-pill ${type === 'anime' ? 'active' : ''}`}
              onClick={() => {
                setType('anime');
                setSearchParams({ type: 'anime' });
                setSearchResults(null);
                setSearchQuery('');
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, display: 'inline-block', verticalAlign: 'middle' }}>
                <path d="M4 6h16M2 3h20M6 6v15M18 6v15M9 10h6" />
              </svg>
              ANIME
            </button>
          </div>

          {/* Subnav Navigation Links */}
          <div className="subnav-links">
            <button
              className="subnav-link subnav-search-btn"
              onClick={() => navigate('/search')}
              title="Global Finder across all movies, shows & anime"
            >
              <FiGlobe size={14} /> GLOBAL FINDER
            </button>
            <button
              className="subnav-link"
              onClick={() => navigate('/library')}
            >
              MY LIST
            </button>
            <button
              className="subnav-link"
              onClick={() => navigate('/trending')}
            >
              TRENDING
            </button>
            <button
              className="subnav-link"
              onClick={() => navigate('/premieres')}
            >
              PREMIERES
            </button>
          </div>
        </div>

        {/* Right: Nav Controls (Search, Notif, Login) */}
        <TopBar />
      </div>

      {/* ── 2. Main Workspace: Filters Drawer + Results Grid ── */}
      <div className="simkl-main-workspace">
        {/* Left Filter Sidebar */}
        {filtersOpen ? (
          <aside className="simkl-filters-sidebar glass" id="simkl-filters">
            {/* Header with Hide filters button */}
            <div className="filters-header">
              <span className="filters-title">
                <FiFilter /> Filters
              </span>
              <div className="filters-header-actions">
                <button
                  className="hide-filters-btn"
                  onClick={() => setFiltersOpen(false)}
                >
                  « Hide filters
                </button>
              </div>
            </div>

            {/* Live Search Input */}
            <div className="filter-search-box">
              <span className="search-tag-badge">Search</span>
              <input
                type="text"
                placeholder={`By ${pageTitle} Title...`}
                value={searchQuery}
                onChange={(e) => handleSearchQueryChange(e.target.value)}
                className="filter-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="clear-search-btn"
                  onClick={() => handleSearchQueryChange('')}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Score Range Slider */}
            <div className="filter-section-block">
              <label className="section-block-label">SCORE RANGE</label>
              <div className="slider-row">
                <div className="slider-labels-row">
                  <span>Min Score</span>
                  <strong>{minRating === 0 ? 'All Scores' : `${minRating.toFixed(1)}+`}</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="9.5"
                  step="0.5"
                  value={minRating}
                  onChange={(e) => {
                    setMinRating(parseFloat(e.target.value));
                  }}
                  className="simkl-range-slider"
                />
              </div>
            </div>

            {/* Language & Cinema Industry Filter */}
            <div className="filter-section-block">
              <label className="section-block-label" htmlFor="finder-lang-select">
                LANGUAGE / CINEMA
              </label>
              <div className="provider-grid-pills">
                {CINEMA_LANGUAGE_PILLS.map((l) => (
                  <button
                    key={l.code || 'all'}
                    type="button"
                    className={`simkl-prov-pill ${selectedLanguage === l.code ? 'active' : ''}`}
                    onClick={() => setSelectedLanguage(l.code && selectedLanguage === l.code ? '' : l.code)}
                  >
                    <span>{l.icon}</span>
                    <span>{l.label}</span>
                  </button>
                ))}
              </div>
              <select
                id="finder-lang-select"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className={`sidebar-lang-select ${selectedLanguage ? 'has-lang' : ''}`}
                aria-label="Filter by world language or cinema industry"
              >
                {WORLD_LANGUAGES.map((wl) => (
                  <option key={wl.code || 'all-world'} value={wl.code}>
                    {wl.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Where to Stream Platforms */}
            <div className="filter-section-block">
              <label className="section-block-label">STREAMING NETWORKS</label>
              <div className="provider-grid-pills">
                {STREAMING_PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    className={`simkl-prov-pill ${selectedProvider === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedProvider(selectedProvider === p.id ? '' : p.id)}
                  >
                    <span>{p.icon}</span>
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Genres Checklist */}
            <div className="filter-section-block">
              <label className="section-block-label">GENRES & THEMES</label>
              <div className="genres-multi-grid">
                {[
                  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime',
                  'Documentary', 'Drama', 'Family', 'Fantasy', 'History',
                  'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction',
                  'Thriller', 'War', 'Western', 'Psychological', 'Supernatural'
                ].map((g) => {
                  const isChecked = selectedGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      className={`genre-check-row ${isChecked ? 'checked' : ''}`}
                      onClick={() => toggleGenre(g)}
                    >
                      <span className="check-box">{isChecked ? '✓' : ''}</span>
                      <span className="genre-name">{g}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clear All Filters */}
            <div className="filters-bottom-action">
              <button
                className="btn-clear-filters"
                onClick={() => {
                  setSelectedGenres([]);
                  setSelectedProvider('');
                  setSelectedLanguage('');
                  setMinRating(0);
                  setSearchQuery('');
                  setYearFilter('');
                }}
              >
                Reset All Filters
              </button>
            </div>
          </aside>
        ) : null}

        {/* Right Main Grid */}
        <section className="simkl-results-viewport">
          {/* Control Bar: Count, Quick Filters, Sort, View Switcher */}
          <div className="results-control-bar">
            <div className="results-left-stats">
              {!filtersOpen && (
                <button
                  className="btn-show-sidebar"
                  onClick={() => setFiltersOpen(true)}
                  title="Open Filters Sidebar"
                >
                  <FiFilter /> Show Filters
                </button>
              )}
              <span className="results-count-number">
                {loading || isSearching
                  ? 'Searching...'
                  : `${displayedItems.length.toLocaleString()} titles loaded${
                      !searchQuery.trim() && totalAvailable > displayedItems.length
                        ? ` · ${totalAvailable.toLocaleString()} in catalog`
                        : ''
                    }`}
              </span>
            </div>

            <div className="results-right-controls">
              {/* Year Dropdown */}
              <div className="control-select-wrapper">
                <span className="select-tag">Aired:</span>
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="simkl-select"
                >
                  <option value="">Any Year</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                  <option value="2023">2023</option>
                  <option value="2022">2022</option>
                  <option value="2020">2020</option>
                  <option value="2010s">2010s</option>
                  <option value="2000s">2000s</option>
                </select>
              </div>

              {/* Sort By Dropdown */}
              <div className="control-select-wrapper">
                <span className="select-tag">Sort By:</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="simkl-select"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {/* Roll Random Dice Button */}
              <button
                type="button"
                className="control-roll-dice-btn"
                onClick={handleRollDice}
                title="Roll Random Pick from your filtered titles"
              >
                <FaDice /> <span>Roll Random</span>
              </button>

            </div>
          </div>

          {/* Rolled Title Highlight (if dice was pressed) */}
          {rolledTitle && (
            <div className="dice-rolled-banner fade-in">
              <span className="dice-glyph">🎲</span>
              <div style={{ flex: 1 }}>
                <strong>Random Pick: {rolledTitle.title} ({rolledTitle.year})</strong>
                <span>Rating: ⭐ {rolledTitle.rating.toFixed(1)} / 10 • Ready to stream!</span>
              </div>
              <Link
                to={`/title/${rolledTitle.source}/${rolledTitle.externalId}?type=${rolledTitle.type}`}
                className="btn-view-rolled"
              >
                View Now
              </Link>
              <button
                type="button"
                className="btn-dismiss-rolled"
                onClick={() => {
                  setRolledTitle(null);
                  try {
                    sessionStorage.removeItem(randomPickStorageKey);
                  } catch {}
                }}
                title="Dismiss random pick"
              >
                ✕
              </button>
            </div>
          )}

          {/* Cards Grid / List View */}
          {loading || isSearching ? (
            <div className="simkl-grid-skeleton">
              {Array.from({ length: 14 }).map((_, i) => (
                <div key={i} className="skeleton-card" />
              ))}
            </div>
          ) : displayedItems.length > 0 ? (
            <>
              <div className="simkl-cards-container poster-mode">
              {displayedItems.map((item, index) => {
                const rankNumber = index + 1;
                const isWatched = libraryIds.has(String(item.externalId));

                return (
                  <div
                    key={item.id}
                    id={`card-${item.id}`}
                    className={`simkl-poster-card ${rolledTitle?.id === item.id ? 'highlight-rolled' : ''}`}
                  >
                    {/* Rank Badge (#1, #2, #3...) */}
                    <div className="simkl-rank-tag">{rankNumber}</div>

                    {/* Poster Thumbnail */}
                    <Link
                      to={`/title/${item.source}/${item.externalId}?type=${item.type}`}
                      className="simkl-poster-link"
                    >
                      <img
                        src={item.posterPath || item.backdropPath || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500&auto=format&fit=crop&q=80'}
                        alt={item.title}
                        className="simkl-poster-img"
                        loading="lazy"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (item.backdropPath && target.src !== item.backdropPath) {
                            target.src = item.backdropPath;
                          }
                        }}
                      />

                      {/* Watched Indicator Badge */}
                      {isWatched && (
                        <div className="simkl-watched-indicator" title="In your library">
                          <FiCheck />
                        </div>
                      )}

                      {/* Hover Overlay with Quick Actions */}
                      <div className="simkl-card-hover-overlay">
                        <div className="hover-score-pill">
                          <FiStar /> {item.rating.toFixed(1)}
                        </div>
                        <h4 className="hover-title">{item.title}</h4>
                        <span className="hover-year">{item.year}</span>
                        <div className="hover-actions-row">
                          <span className="hover-action-btn">Details ➔</span>
                        </div>
                      </div>
                    </Link>

                    {/* Card Label beneath */}
                    <div className="simkl-card-bottom-label">
                      <Link
                        to={`/title/${item.source}/${item.externalId}?type=${item.type}`}
                        className="card-text-title"
                        title={item.title}
                      >
                        {item.title}
                      </Link>
                      <div className="card-sub-meta">
                        <span className="card-score-badge">⭐ {item.rating.toFixed(1)}</span>
                        {item.year && <span className="card-year-badge">{item.year}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>

              {/* Deep Catalog Infinite Scroll & Fast-Expand Controls (5,000+ titles support) */}
              {!searchQuery.trim() && (hasMore || loadingMore) && (
                <div className="load-more-catalog-bar" ref={loadMoreSentinelRef}>
                  <span className="catalog-total-pill">
                    Showing <strong>{displayedItems.length.toLocaleString()}</strong> of{' '}
                    <strong>{Math.max(displayedItems.length, totalAvailable).toLocaleString()}</strong> titles
                  </span>
                  <div className="catalog-expand-actions">
                    <button
                      type="button"
                      className="catalog-expand-btn"
                      disabled={loadingMore}
                      onClick={() => loadMoreBatches(10, 1)}
                    >
                      {loadingMore ? 'Loading more titles...' : 'Load +200 More'}
                    </button>
                    <button
                      type="button"
                      className="catalog-expand-btn primary"
                      disabled={loadingMore}
                      onClick={() => loadMoreBatches(25, 2)}
                    >
                      {loadingMore ? 'Expanding catalog...' : 'Load +1,000 Fast'}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="simkl-empty-state">
              <span className="empty-icon">📺</span>
              <h3>No {pageTitle} matched your specific filters</h3>
              <p>Try resetting filters or expanding to "All Platforms" and "All Languages".</p>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setSelectedGenres([]);
                  setSelectedProvider('');
                  setSelectedLanguage('');
                  setMinRating(0);
                  setSearchQuery('');
                  setYearFilter('');
                }}
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>
      </div>

      {/* ── 3. Centered Animated Dice Roll & Showcase Card Modal ── */}
      {rollModalOpen && (
        <div className="dice-modal-overlay" onClick={handleCloseRollModal}>
          <div className="dice-modal-container" onClick={(e) => e.stopPropagation()}>
            <button className="dice-modal-close-btn" onClick={handleCloseRollModal} title="Close">
              <FiX />
            </button>

            {isRolling ? (
              /* Rolling State: Centered dramatic tumbling dice */
              <div className="dice-rolling-stage">
                <div className="dice-rolling-glow-pulse" />
                <div className="dice-rolling-box">
                  <span className="dice-rolling-glyph">{diceFace}</span>
                </div>
                <h3 className="dice-rolling-title">ROLLING THE DICE...</h3>
                <p className="dice-rolling-subtitle">
                  Picking from your <strong>{displayedItems.length || results.length}</strong> matching titles
                </p>
              </div>
            ) : rolledTitle ? (
              /* Result State: Cinematic Showcase Card */
              <div className="dice-result-card fade-in">
                <div className="dice-result-header-badge">
                  <span className="dice-badge-icon">🎲</span>
                  <span>RANDOM PICK MATCHING YOUR FILTERS</span>
                </div>

                <div className="dice-result-body">
                  <div className="dice-result-poster-wrap">
                    <img
                      src={rolledTitle.posterPath || 'https://via.placeholder.com/300x450?text=No+Poster'}
                      alt={rolledTitle.title}
                      className="dice-result-poster"
                    />
                    <div className="dice-result-rating-pill">
                      <FiStar /> {rolledTitle.rating.toFixed(1)}
                    </div>
                  </div>

                  <div className="dice-result-info">
                    <div className="dice-result-meta-row">
                      <span className="dice-type-badge">
                        {rolledTitle.type === 'movie' ? 'MOVIE' : rolledTitle.type === 'series' ? 'TV SHOW' : 'ANIME'}
                      </span>
                      {rolledTitle.year && <span className="dice-year-badge">{rolledTitle.year}</span>}
                      {rolledTitle.runtime && <span className="dice-runtime-badge">{rolledTitle.runtime}</span>}
                    </div>

                    <h2 className="dice-result-title">{rolledTitle.title}</h2>
                    {rolledTitle.originalTitle && rolledTitle.originalTitle !== rolledTitle.title && (
                      <p className="dice-result-orig-title">{rolledTitle.originalTitle}</p>
                    )}

                    {rolledTitle.genres && rolledTitle.genres.length > 0 && (
                      <div className="dice-result-genres">
                        {rolledTitle.genres.slice(0, 4).map((g) => (
                          <span key={g} className="dice-genre-pill">{g}</span>
                        ))}
                      </div>
                    )}

                    <p className="dice-result-overview">
                      {rolledTitle.overview || 'No overview available for this title.'}
                    </p>

                    {rolledTitle.streamingSources && rolledTitle.streamingSources.length > 0 && (
                      <div className="dice-result-streaming">
                        <span className="dice-stream-label">Where to watch:</span>
                        <div className="dice-stream-sources">
                          {rolledTitle.streamingSources.slice(0, 4).map((s) => (
                            <span key={s.name} className="dice-stream-pill">
                              {s.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="dice-result-actions">
                      <Link
                        to={`/title/${rolledTitle.source}/${rolledTitle.externalId}?type=${rolledTitle.type}`}
                        className="dice-btn-watch"
                      >
                        <FiPlay /> Watch Now / Details
                      </Link>
                      <button
                        type="button"
                        className="dice-btn-reroll"
                        onClick={handleRollDice}
                      >
                        <FiRefreshCw /> Roll Again
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
