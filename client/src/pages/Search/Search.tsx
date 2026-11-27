import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  FiSearch,
  FiX,
  FiFilm,
  FiTv,
  FiStar,
  FiPlay,
  FiInfo,
  FiExternalLink,
  FiGlobe,
  FiShuffle,
  FiGrid,
  FiPlus,
  FiCheck,
  FiHeart
} from 'react-icons/fi';
import { titlesAPI, finderAPI, discoverAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import TitleCard, { TitleCardSkeleton } from '../../components/TitleCard/TitleCard';
import VoronoiFinder from '../../components/VoronoiFinder/VoronoiFinder';
import TopBar from '../../components/TopBar/TopBar';
import { useMyList } from '../../hooks/useMyList';
import './Search.css';

interface EditorialModalItem {
  id: string;
  externalId: string;
  source: string;
  type: string;
  title: string;
  director: string;
  tagline: string;
  format: string;
  cast: string;
  reviewQuote: string;
  reviewerName: string;
  reviewerOutlet: string;
  reviewerAvatar: string;
  language: string;
  overview: string;
  releaseDate: string;
  formattedDate: string;
  posterPath: string;
  backdropPath: string;
  rating: number;
  voteCount: number;
  category: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  ta: 'Tamil',
  hi: 'Hindi',
  te: 'Telugu',
  ml: 'Malayalam',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  zh: 'Chinese',
};

interface MoodChoice {
  id: string;
  label: string;
  emoji: string;
  tmdbGenres: string;
  anilistGenre: string;
}

const NOTHING_TO_WATCH_MOODS: MoodChoice[] = [
  { id: 'mind_bending',  label: 'Mind-Bending',      emoji: '🧠', tmdbGenres: '878,9648',     anilistGenre: 'Sci-Fi' },
  { id: 'action_packed', label: 'Action-Packed',     emoji: '💥', tmdbGenres: '28,12',        anilistGenre: 'Action' },
  { id: 'feel_good',     label: 'Feel-Good & Cozy',  emoji: '☀️', tmdbGenres: '35,10751',     anilistGenre: 'Comedy' },
  { id: 'dark_thriller', label: 'Dark & Thrilling',  emoji: '🔪', tmdbGenres: '53,80,9648',   anilistGenre: 'Thriller' },
  { id: 'heartwarming',  label: 'Heartwarming',      emoji: '❤️', tmdbGenres: '18,10749',     anilistGenre: 'Drama' },
  { id: 'short_funny',   label: 'Quick & Funny',     emoji: '😂', tmdbGenres: '35',           anilistGenre: 'Comedy' },
  { id: 'scary',         label: 'Late-Night Scary',  emoji: '👻', tmdbGenres: '27,9648',      anilistGenre: 'Horror' },
  { id: 'epic_fantasy',  label: 'Epic Fantasy',      emoji: '🐉', tmdbGenres: '14,12',        anilistGenre: 'Fantasy' },
];

function toEditorialItem(title: NormalizedTitle): EditorialModalItem {
  const langKey = (title.language || 'en').toLowerCase();
  const langName = LANGUAGE_LABELS[langKey] || langKey.toUpperCase();
  const castList = title.cast && title.cast.length > 0
    ? title.cast.slice(0, 3).map((c) => c.name).join(', ')
    : 'Starring Acclaimed Ensemble Cast';

  return {
    id: title.id,
    externalId: title.externalId,
    source: title.source || 'tmdb',
    type: title.type || 'movie',
    title: title.title,
    director: 'Visionary Filmmaker',
    tagline: 'An unforgettable cinematic masterpiece that commands your full attention.',
    format: 'IMAX 70mm & Dolby Atmos',
    cast: castList,
    reviewQuote: 'A masterwork of visual storytelling that lingers long after the credits roll.',
    reviewerName: 'Christopher Reath',
    reviewerOutlet: 'The Cinema Guild',
    reviewerAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
    language: langName,
    overview: title.overview || 'Overview coming soon for this featured title.',
    releaseDate: title.year ? `${title.year}-01-01` : '2024-01-01',
    formattedDate: title.year ? String(title.year) : 'Feature Film',
    posterPath: title.posterPath || 'https://image.tmdb.org/t/p/w500/jNcZH8yplxttRlf0wwqfGGMKHxX.jpg',
    backdropPath: title.backdropPath || title.posterPath || '',
    rating: Math.round((title.rating || 7.5) * 10) / 10,
    voteCount: title.voteCount || 1000,
    category: title.genres && title.genres.length > 0 ? title.genres.join(', ') : 'Cinema',
  };
}

export default function Search() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialQuery = searchParams.get('q') || '';

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<NormalizedTitle[]>([]);
  const [loading, setLoading] = useState(false);

  // Selected movie for the editorial details modal (matching Premieres news)
  const [selectedMovie, setSelectedMovie] = useState<EditorialModalItem | null>(null);

  // "Nothing to Watch?" Voronoi / Fisheye universe state
  const [viewMode, setViewMode] = useState<'voronoi' | 'grid'>('voronoi');
  const [ntwCategory, setNtwCategory] = useState<'all' | 'movie' | 'series' | 'anime'>('all');
  const [ntwMood, setNtwMood] = useState<string>('all');
  const [ntwResults, setNtwResults] = useState<NormalizedTitle[]>([]);
  const [ntwLoading, setNtwLoading] = useState(false);
  const [universeSeed, setUniverseSeed] = useState(1);

  // Live lens hover & top-left floating inspector card (nothing-to-watch.port80.ch style)
  const [hoveredLensTitle, setHoveredLensTitle] = useState<NormalizedTitle | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const { isInList, getStatus, addToList, removeFromList } = useMyList();

  const searchInputRef = useRef<HTMLInputElement>(null);

  const handleHoverTitle = useCallback((t: NormalizedTitle | null) => {
    setHoveredLensTitle(t);
  }, []);

  const handleLensSelect = useCallback((t: NormalizedTitle) => {
    setHoveredLensTitle(t);
    setInspectorOpen(true);
  }, []);

  // Load ~80 titles for the dense fisheye poster mosaic
  useEffect(() => {
    if (query.trim()) return;
    let cancelled = false;
    setNtwLoading(true);

    const loadUniverse = async () => {
      try {
        const pages = [universeSeed, universeSeed + 1, universeSeed + 2, universeSeed + 3];
        let items: NormalizedTitle[] = [];

        if (ntwMood !== 'all') {
          const moodObj = NOTHING_TO_WATCH_MOODS.find((m) => m.id === ntwMood) || NOTHING_TO_WATCH_MOODS[0];
          const responses = await Promise.all(
            pages.map((p) =>
              ntwCategory === 'all'
                ? discoverAPI.mood(ntwMood, p)
                : finderAPI.find({
                    type: ntwCategory,
                    genre: ntwCategory === 'anime' ? moodObj.anilistGenre : moodObj.tmdbGenres,
                    minRating: 6.5,
                    sort: 'popularity',
                    page: p,
                  })
            )
          );
          items = responses.flatMap((r) => r.data?.results || []);
        } else {
          const targetType = ntwCategory === 'all' ? 'movie' : ntwCategory;
          const responses = await Promise.all(
            pages.map((p) =>
              finderAPI.find({ type: targetType, minRating: 6.8, sort: 'popularity', page: p })
            )
          );
          items = responses.flatMap((r) => r.data?.results || []);
        }

        const seen = new Set<string>();
        const unique = items.filter((t) => {
          const k = `${t.source}-${t.externalId}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });

        if (!cancelled) {
          setNtwResults(unique);
          if (unique.length > 0) {
            setHoveredLensTitle(unique[0]);
          }
        }
      } catch (err) {
        console.error('Fisheye universe load error:', err);
      } finally {
        if (!cancelled) setNtwLoading(false);
      }
    };

    loadUniverse();
    return () => {
      cancelled = true;
    };
  }, [ntwCategory, ntwMood, universeSeed, query]);

  // Live search as user types with smooth 220ms debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await titlesAPI.search(trimmed, 1);
        const fetched: NormalizedTitle[] = res.data.results || [];
        setResults(fetched);
      } catch (err) {
        console.error('Search error:', err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMovie(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const enrichMovieDetails = async (item: EditorialModalItem) => {
    try {
      const res = await titlesAPI.detail(item.source, item.externalId);
      const raw = res.data?.raw;
      if (!raw) return;

      const directorName =
        raw.credits?.crew?.find((c: any) => c.job === 'Director')?.name ||
        raw.director ||
        item.director;

      const castNames =
        raw.credits?.cast?.slice(0, 4).map((c: any) => c.name).join(', ') ||
        item.cast;

      const releaseYear = raw.release_date
        ? raw.release_date.split('-')[0]
        : item.formattedDate;

      setSelectedMovie((prev) => {
        if (!prev || prev.externalId !== item.externalId) return prev;
        return {
          ...prev,
          director: directorName,
          tagline: raw.tagline || prev.tagline,
          cast: castNames,
          formattedDate: releaseYear,
          overview: raw.overview || prev.overview,
          rating: raw.vote_average ? Math.round(raw.vote_average * 10) / 10 : prev.rating,
        };
      });
    } catch {
      // Fallback already displayed smoothly
    }
  };

  const handleOpenModal = (title: NormalizedTitle) => {
    const item = toEditorialItem(title);
    setSelectedMovie(item);
    enrichMovieDetails(item);
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchParams({ q: trimmed });
    setLoading(true);
    titlesAPI.search(trimmed, 1).then((res) => {
      const fetched = res.data.results || [];
      setResults(fetched);
    }).catch(console.error).finally(() => setLoading(false));
  };

  const handleClear = () => {
    setQuery('');
    setSearchParams({});
    setResults([]);
    setSelectedMovie(null);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  const handleShuffleUniverse = () => {
    setUniverseSeed((prev) => (prev >= 5 ? 1 : prev + 2));
  };

  const activeTitles = query.trim() ? results : ntwResults;
  const activeLoading = query.trim() ? loading : ntwLoading;

  return (
    <div className="search-page-wrapper">
      {/* ── 1. Top Sub-Navigation Toolbar (Consistent across entire app) ── */}
      <div className="simkl-subnav-bar">
        <div className="subnav-left">
          {/* Main Category Pills */}
          <div className="subnav-category-pills">
            <button className="cat-pill" onClick={() => navigate('/finder?type=series')}>
              <FiTv size={13} style={{ marginRight: 6 }} /> TV SHOWS
            </button>
            <button className="cat-pill" onClick={() => navigate('/finder?type=movie')}>
              <FiFilm size={13} style={{ marginRight: 6 }} /> MOVIES
            </button>
            <button className="cat-pill" onClick={() => navigate('/finder?type=anime')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, display: 'inline-block', verticalAlign: 'middle' }}>
                <path d="M4 6h16M2 3h20M6 6v15M18 6v15M9 10h6" />
              </svg>
              ANIME
            </button>
          </div>

          {/* Subnav Navigation Links */}
          <div className="subnav-links">
            <button
              className="subnav-link subnav-search-btn active"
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

        <TopBar />
      </div>

      {/* ── Main Global Finder Workspace: Voronoi Universe + Floating HUD ── */}
      <div className="voronoi-finder-shell" id="search-page">
        {/* Floating Top HUD */}
        <div className="voronoi-hud-top">
          <div className="voronoi-hud-row">
            <form className="voronoi-search-form" onSubmit={handleManualSearch}>
              <div className="voronoi-search-pill">
                <FiSearch className="voronoi-search-icon" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="voronoi-search-input"
                  placeholder="There's nothing to watch… search or explore the map"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  id="global-search-input"
                  autoComplete="off"
                />
                {query && (
                  <button
                    type="button"
                    className="voronoi-clear-btn"
                    onClick={handleClear}
                    title="Clear search"
                  >
                    <FiX />
                  </button>
                )}
              </div>
            </form>

            <div className="voronoi-hud-actions">
              <button
                type="button"
                className="voronoi-hud-btn"
                onClick={handleShuffleUniverse}
                disabled={activeLoading}
                title="Load a fresh batch of titles"
              >
                <FiShuffle size={14} /> Shuffle
              </button>
              <button
                type="button"
                className={`voronoi-hud-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode((v) => (v === 'voronoi' ? 'grid' : 'voronoi'))}
                title="Toggle Voronoi Map / Grid View"
              >
                {viewMode === 'voronoi' ? <><FiGrid size={14} /> Grid</> : <><FiGlobe size={14} /> Voronoi Map</>}
              </button>
            </div>
          </div>

          {/* Floating Category & Mood Pills */}
          {!query.trim() && (
            <div className="voronoi-filter-strip">
              <div className="voronoi-chip-group">
                {([
                  { key: 'all', label: 'All' },
                  { key: 'movie', label: 'Movies' },
                  { key: 'series', label: 'TV Shows' },
                  { key: 'anime', label: 'Anime' },
                ] as const).map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    className={`voronoi-chip ${ntwCategory === cat.key ? 'active' : ''}`}
                    onClick={() => setNtwCategory(cat.key)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <span className="voronoi-chip-divider" />

              <div className="voronoi-chip-group">
                <button
                  type="button"
                  className={`voronoi-chip ${ntwMood === 'all' ? 'active' : ''}`}
                  onClick={() => setNtwMood('all')}
                >
                  ✨ Top Picks
                </button>
                {NOTHING_TO_WATCH_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`voronoi-chip ${ntwMood === m.id ? 'active' : ''}`}
                    onClick={() => setNtwMood(m.id)}
                  >
                    {m.emoji} {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Fisheye Mosaic OR Grid View */}
        {viewMode === 'voronoi' ? (
          <>
            <VoronoiFinder
              titles={activeTitles}
              loading={activeLoading}
              pinnedActive={inspectorOpen}
              onHoverTitle={handleHoverTitle}
              onSelectTitle={handleLensSelect}
            />

            {/* Top-Center Hover Title HUD (shown when inspector card is closed) */}
            {hoveredLensTitle && !inspectorOpen && !activeLoading && (
              <div className="ntw-center-hud fade-in">
                <h2 className="ntw-hud-title">
                  {hoveredLensTitle.title}{' '}
                  {hoveredLensTitle.year && <span className="ntw-hud-year">({hoveredLensTitle.year})</span>}
                </h2>
                <div className="ntw-hud-genres">
                  {hoveredLensTitle.genres?.slice(0, 4).map((g) => (
                    <span key={g} className="ntw-genre-pill">{g}</span>
                  ))}
                  {hoveredLensTitle.rating > 0 && (
                    <span className="ntw-score-ring" title="Audience Score">
                      <svg viewBox="0 0 36 36" className="ntw-ring-svg">
                        <path
                          className="ntw-ring-bg"
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                        <path
                          className="ntw-ring-fg"
                          strokeDasharray={`${Math.round(hoveredLensTitle.rating * 10)}, 100`}
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                      </svg>
                      <span>{Math.round(hoveredLensTitle.rating * 10)}<small>%</small></span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Top-Left Floating Backdrop Inspector Card (appears on click, live-updates on hover like nothing-to-watch.port80.ch) */}
            {inspectorOpen && hoveredLensTitle && (
              <div className="ntw-inspector-card fade-in" id="ntw-inspector-card">
                {(hoveredLensTitle.backdropPath || hoveredLensTitle.posterPath) && (
                  <img
                    src={hoveredLensTitle.backdropPath || hoveredLensTitle.posterPath}
                    alt={hoveredLensTitle.title}
                    className="ntw-inspector-bg"
                  />
                )}
                <div className="ntw-inspector-scrim" />

                <div className="ntw-inspector-content">
                  <div className="ntw-inspector-head">
                    <div>
                      <h2 className="ntw-inspector-title">
                        {hoveredLensTitle.title}{' '}
                        {hoveredLensTitle.year && <span>({hoveredLensTitle.year})</span>}
                      </h2>
                      <div className="ntw-inspector-genres">
                        {hoveredLensTitle.genres?.slice(0, 4).map((g) => (
                          <span key={g} className="ntw-genre-pill">{g}</span>
                        ))}
                      </div>
                    </div>

                    {hoveredLensTitle.rating > 0 && (
                      <div className="ntw-score-ring lg">
                        <svg viewBox="0 0 36 36" className="ntw-ring-svg">
                          <path
                            className="ntw-ring-bg"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                          <path
                            className="ntw-ring-fg"
                            strokeDasharray={`${Math.round(hoveredLensTitle.rating * 10)}, 100`}
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                        </svg>
                        <span>{Math.round(hoveredLensTitle.rating * 10)}<small>%</small></span>
                      </div>
                    )}
                  </div>

                  <p className="ntw-inspector-overview">
                    {hoveredLensTitle.overview || 'Discover this title on Watch Compass.'}
                  </p>

                  <div className="ntw-inspector-actions">
                    <button
                      type="button"
                      className="ntw-insp-btn"
                      onClick={() => handleOpenModal(hoveredLensTitle)}
                    >
                      <FiInfo size={13} /> Details & Trailer
                    </button>
                    <button
                      type="button"
                      className={`ntw-insp-btn icon ${isInList(hoveredLensTitle.externalId) ? 'active' : ''}`}
                      onClick={() =>
                        isInList(hoveredLensTitle.externalId)
                          ? removeFromList(hoveredLensTitle.externalId)
                          : addToList(hoveredLensTitle, 'watching')
                      }
                      title={isInList(hoveredLensTitle.externalId) ? 'In My List' : 'Add to Watching'}
                    >
                      {isInList(hoveredLensTitle.externalId) ? <FiCheck size={14} /> : <FiPlus size={14} />}
                    </button>
                    <button
                      type="button"
                      className={`ntw-insp-btn icon ${getStatus(hoveredLensTitle.externalId) === 'favourite' ? 'fav' : ''}`}
                      onClick={() => addToList(hoveredLensTitle, 'favourite')}
                      title="Mark Favourite"
                    >
                      <FiHeart size={14} />
                    </button>
                    <button
                      type="button"
                      className="ntw-insp-btn close"
                      onClick={() => setInspectorOpen(false)}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="voronoi-grid-scroll container">
            {activeLoading && activeTitles.length === 0 ? (
              <div className="titles-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <TitleCardSkeleton key={i} />
                ))}
              </div>
            ) : activeTitles.length > 0 ? (
              <div className="titles-grid">
                {activeTitles.map((title) => (
                  <TitleCard
                    key={`grid-${title.source}-${title.id}`}
                    title={title}
                    onCardClick={handleOpenModal}
                  />
                ))}
              </div>
            ) : (
              <div className="search-no-results glass">
                <FiSearch size={32} style={{ color: '#888', marginBottom: 10, display: 'inline-block' }} />
                <h3>No titles found</h3>
                <p>Try clearing your search or shuffling the universe.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Editorial Movie Details Popup Modal (Matching Premieres News) ── */}
      {selectedMovie && (
        <div
          className="premiere-modal-backdrop fade-in"
          onClick={() => setSelectedMovie(null)}
        >
          <div
            className="premiere-modal-card"
            onClick={(e) => e.stopPropagation()}
            id="premiere-detail-modal"
          >
            {/* Close button (top right) */}
            <button
              className="modal-close-icon-btn"
              onClick={() => setSelectedMovie(null)}
              title="Close modal (Esc)"
            >
              <FiX />
            </button>

            <div className="premiere-modal-inner">
              {/* Left Column: Floating Poster with Aura */}
              <div className="modal-poster-col">
                <div className="poster-aura-container">
                  <div className="poster-soft-aura" />
                  <img
                    src={selectedMovie.posterPath}
                    alt={selectedMovie.title}
                    className="modal-floating-poster"
                  />
                </div>

                <button
                  className="modal-preview-text-btn"
                  onClick={() => {
                    const q = encodeURIComponent(`${selectedMovie.title} official trailer`);
                    window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank');
                  }}
                  title="Watch Official Trailer"
                >
                  <FiPlay /> CLICK FOR PREVIEW
                </button>
              </div>

              {/* Right Column: Editorial Details */}
              <div className="modal-editorial-col">
                {/* Title */}
                <h2 className="editorial-title">{selectedMovie.title}</h2>

                {/* Byline */}
                <div className="editorial-byline">
                  <span className="by-label">BY </span>
                  <span className="by-name">
                    {selectedMovie.director ? selectedMovie.director.toUpperCase() : 'ACCLAIMED FILMMAKER'}
                  </span>
                </div>

                {/* Italic Callout Quote / Tagline */}
                <p className="editorial-callout-quote">
                  "{selectedMovie.tagline || 'A thrilling cinematic vision bringing audiences together for an unforgettable experience.'}"
                </p>

                {/* Synopsis Paragraph */}
                <div className="editorial-synopsis-body">
                  <p>{selectedMovie.overview}</p>
                </div>

                <div className="editorial-divider" />

                {/* Metadata Grid (2 Columns, 6 Fields) */}
                <div className="editorial-meta-grid">
                  <div className="meta-col">
                    <div className="meta-pair">
                      <span className="meta-label">Director</span>
                      <span className="meta-val">{selectedMovie.director}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Release Date</span>
                      <span className="meta-val">{selectedMovie.formattedDate}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Format</span>
                      <span className="meta-val">{selectedMovie.format}</span>
                    </div>
                  </div>

                  <div className="meta-col">
                    <div className="meta-pair">
                      <span className="meta-label">Features</span>
                      <span className="meta-val">{selectedMovie.cast}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Language</span>
                      <span className="meta-val">{selectedMovie.language}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Score</span>
                      <span className="meta-val">
                        <FiStar className="star-icon" size={13} style={{ marginRight: 4, color: "#f59e0b" }} />
                        {selectedMovie.rating} / 10 TMDb
                      </span>
                    </div>
                  </div>
                </div>

                <div className="editorial-divider" />

                {/* Featured Critic Reviewer Block */}
                <div className="editorial-reviewer-box">
                  <div className="reviewer-header">
                    <img
                      src={selectedMovie.reviewerAvatar}
                      alt="Critic Avatar"
                      className="reviewer-avatar"
                    />
                    <div className="reviewer-info">
                      <span className="reviewed-by-tag">Reviewed By</span>
                      <strong className="reviewer-name">
                        {selectedMovie.reviewerName}
                        {selectedMovie.reviewerOutlet ? ` (${selectedMovie.reviewerOutlet})` : ''}
                      </strong>
                    </div>
                  </div>
                  <blockquote className="reviewer-quote">
                    "{selectedMovie.reviewQuote}"
                  </blockquote>
                </div>

                {/* Bottom Action Buttons */}
                <div className="editorial-actions-bar">
                  <button
                    className="btn-modal-trailer"
                    onClick={() => {
                      const q = encodeURIComponent(`${selectedMovie.title} official trailer`);
                      window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank');
                    }}
                  >
                    <FiPlay /> Watch Official Trailer
                  </button>
                  <Link
                    to={`/title/${selectedMovie.source}/${selectedMovie.externalId}`}
                    className="btn-modal-details"
                  >
                    <FiInfo /> Full Cast & Crew <FiExternalLink />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
