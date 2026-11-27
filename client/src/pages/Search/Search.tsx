import { useState, useEffect, useRef } from 'react';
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
  FiGlobe
} from 'react-icons/fi';
import { titlesAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import TitleCard, { TitleCardSkeleton } from '../../components/TitleCard/TitleCard';
import TopBar from '../../components/TopBar/TopBar';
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

  const searchInputRef = useRef<HTMLInputElement>(null);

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
              onClick={() => navigate('/finder')}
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

      <div className="search-page container" id="search-page">
        {/* Search Header Bar */}
        <div className="search-header-box">
          {/* Search Input & Button Form */}
          <form className="search-form-row" onSubmit={handleManualSearch}>
            <div className="search-input-wrapper glass">
              <FiSearch className="search-bar-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="search-large-input"
                placeholder="Type a title, anime, franchise, or keywords..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                id="global-search-input"
                autoComplete="off"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={handleClear}
                  title="Clear search"
                >
                  <FiX />
                </button>
              )}
            </div>

            <button
              type="submit"
              className="search-submit-btn"
              id="search-submit-btn"
              disabled={!query.trim()}
            >
              <FiSearch /> Search
            </button>
          </form>
        </div>

        {/* ── Live Search Results Displayed in Cards as User Types ── */}
        {query.trim() && (
          <div className="search-results-section fade-in">
            <div className="search-results-header">
              <h2 className="search-results-title">
                {loading && results.length === 0
                  ? `Searching for "${query.trim()}"...`
                  : results.length > 0
                  ? `Matching Titles (${results.length})`
                  : !loading
                  ? `No titles found for "${query.trim()}"`
                  : ''}
              </h2>
            </div>

            {loading && results.length === 0 ? (
              <div className="titles-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <TitleCardSkeleton key={i} />
                ))}
              </div>
            ) : results.length > 0 ? (
              <div className="titles-grid">
                {results.map((title) => (
                  <TitleCard
                    key={`${title.source}-${title.id}`}
                    title={title}
                    onCardClick={handleOpenModal}
                  />
                ))}
              </div>
            ) : !loading ? (
              <div className="search-no-results glass">
                <FiSearch size={32} style={{ color: '#888', marginBottom: 10, display: 'inline-block' }} />
                <h3>No titles found matching "{query.trim()}"</h3>
                <p>Check your spelling or try searching for another title, actor, or genre.</p>
              </div>
            ) : null}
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
