import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FiCompass,
  FiRefreshCw,
  FiStar,
  FiCalendar,
  FiPlay,
  FiBookmark,
  FiCheck,
  FiX,
  FiSliders,
  FiExternalLink,
  FiTv,
} from 'react-icons/fi';
import { finderAPI, titlesAPI, libraryAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import { LANGUAGES, STREAMING_PROVIDERS } from '../../types';
import { useAuth } from '../../hooks/useAuth';
import { useMyList } from '../../hooks/useMyList';
import './Compass.css';

interface VibeOption {
  id: string;
  label: string;
  emoji: string;
  tagline: string;
  genre: string;
}

const VIBES: VibeOption[] = [
  { id: 'mind_bending', label: 'Mind Bending', emoji: '🧠', tagline: 'Mind-melting twists & sci-fi puzzles', genre: '878,9648' },
  { id: 'edge_of_seat', label: 'Edge of Your Seat', emoji: '🍿', tagline: 'High-stakes suspense & thrills', genre: '53,28' },
  { id: 'feel_good', label: 'Feel-Good', emoji: '☀️', tagline: 'Heartwarming, cozy & uplifting', genre: '35,10751' },
  { id: 'laugh_out_loud', label: 'Laugh Out Loud', emoji: '😂', tagline: 'Pure comedy & hysterics', genre: '35' },
  { id: 'dark_gritty', label: 'Dark & Gritty', emoji: '🔪', tagline: 'Noir crimes & brutal stories', genre: '80,53' },
  { id: 'adrenaline', label: 'Adrenaline Rush', emoji: '💥', tagline: 'Explosive, nonstop blockbuster action', genre: '28,12' },
  { id: 'tearjerker', label: 'Tearjerker', emoji: '😭', tagline: 'Bring tissues — emotional drama', genre: '18,10749' },
  { id: 'nightmare', label: 'Nightmare Fuel', emoji: '👻', tagline: 'Chilling horror & supernatural terrors', genre: '27,9648' },
  { id: 'fantasy_epic', label: 'Epic Escapes', emoji: '🐉', tagline: 'Mythical worlds & sweeping adventures', genre: '14,12' },
];

const ERAS = [
  { label: 'Any Era', from: '', to: '' },
  { label: 'Recent (2020+)', from: '2020', to: '2026' },
  { label: '2010s', from: '2010', to: '2019' },
  { label: '2000s', from: '2000', to: '2009' },
  { label: '90s Gold', from: '1990', to: '1999' },
  { label: 'Classics (<1990)', from: '1960', to: '1989' },
];

// Fisher-Yates shuffle
function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function Compass() {
  const { user } = useAuth();
  const { addToList } = useMyList();

  // Filters
  const [mediaType, setMediaType] = useState<'movie' | 'series' | 'anime'>('movie');
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [selectedVibe, setSelectedVibe] = useState<string>('mind_bending');
  const [minRating, setMinRating] = useState<number>(7.0);
  const [selectedEra, setSelectedEra] = useState<number>(0);
  const [language, setLanguage] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);

  // Results & Rotation State
  const [candidatePool, setCandidatePool] = useState<NormalizedTitle[]>([]);
  const [seenHistory, setSeenHistory] = useState<string[]>([]);
  const [currentRecommendation, setCurrentRecommendation] = useState<NormalizedTitle | null>(null);
  const [lastFilterSignature, setLastFilterSignature] = useState<string>('');
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [hasSpun, setHasSpun] = useState<boolean>(false);
  const [activeTrailerUrl, setActiveTrailerUrl] = useState<string | null>(null);
  const [isInWatchlist, setIsInWatchlist] = useState<boolean>(false);
  const [watchlistSuccessMsg, setWatchlistSuccessMsg] = useState<string>('');

  // Spin the Compass / Find title
  const handleSpinCompass = async (forceFetch = false) => {
    setIsSpinning(true);
    setWatchlistSuccessMsg('');
    setIsInWatchlist(false);

    const currentSignature = `${mediaType}|${selectedProvider}|${selectedVibe}|${minRating}|${selectedEra}|${language}`;
    const needsNewFetch = forceFetch || currentSignature !== lastFilterSignature || candidatePool.length === 0;

    try {
      let pool = candidatePool;
      let activeSeen = seenHistory;

      if (needsNewFetch) {
        const vibe = VIBES.find((v) => v.id === selectedVibe);
        const era = ERAS[selectedEra];

        const res = await finderAPI.find({
          type: mediaType,
          genre: vibe?.genre,
          minRating,
          provider: selectedProvider || undefined,
          lang: language || undefined,
          yearFrom: era.from || undefined,
          yearTo: era.to || undefined,
          sort: 'popularity',
          page: 1,
        });

        const fetchedPool: NormalizedTitle[] = res.data.results || [];
        pool = shuffleArray(fetchedPool);
        setCandidatePool(pool);
        setLastFilterSignature(currentSignature);
        activeSeen = [];
        setSeenHistory([]);
      }

      if (pool.length > 0) {
        // Pick from unseen titles to guarantee no immediate repeats
        const unseen = pool.filter((t) => !activeSeen.includes(t.id));
        let selected: NormalizedTitle;

        if (unseen.length > 0) {
          const randomIndex = Math.floor(Math.random() * unseen.length);
          selected = unseen[randomIndex];
          setSeenHistory([...activeSeen, selected.id]);
        } else {
          // All titles in pool have been seen! Pick another and start fresh cycle
          const poolOthers = pool.filter((t) => t.id !== currentRecommendation?.id);
          selected = poolOthers.length > 0
            ? poolOthers[Math.floor(Math.random() * poolOthers.length)]
            : pool[0];
          setSeenHistory([selected.id]);
        }
        setCurrentRecommendation(selected);
      } else {
        setCurrentRecommendation(null);
      }
    } catch (err) {
      console.error('Compass spin failed:', err);
    } finally {
      setTimeout(() => {
        setIsSpinning(false);
        setHasSpun(true);
      }, 500);
    }
  };

  const handleNextTitle = () => {
    handleSpinCompass(false);
  };

  const handleWatchTrailer = async () => {
    if (!currentRecommendation) return;

    if (currentRecommendation.trailerKey) {
      setActiveTrailerUrl(`https://www.youtube.com/embed/${currentRecommendation.trailerKey}`);
      return;
    }

    try {
      const res = await titlesAPI.detail(
        currentRecommendation.source,
        currentRecommendation.externalId
      );
      const detail = res.data.data || res.data.raw;
      const vids = detail?.videos?.results;
      const trailer = vids?.find(
        (v: any) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
      );
      if (trailer) {
        setActiveTrailerUrl(`https://www.youtube.com/embed/${trailer.key}`);
      } else {
        const query = encodeURIComponent(`${currentRecommendation.title} official trailer`);
        window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
      }
    } catch {
      const query = encodeURIComponent(`${currentRecommendation.title} official trailer`);
      window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
    }
  };

  const handleAddToWatchlist = async () => {
    if (!user) {
      setWatchlistSuccessMsg('Please log in to save to your library!');
      setTimeout(() => setWatchlistSuccessMsg(''), 3000);
      return;
    }
    if (!currentRecommendation) return;

    try {
      addToList(currentRecommendation, 'watching');
      libraryAPI.add({
        externalId: currentRecommendation.externalId,
        source: currentRecommendation.source,
        type: currentRecommendation.type,
        status: 'plan_to_watch',
        title: currentRecommendation.title,
        posterPath: currentRecommendation.posterPath,
      }).catch(() => {});
      setIsInWatchlist(true);
      setWatchlistSuccessMsg('Added to your Watchlist! 🎯');
      setTimeout(() => setWatchlistSuccessMsg(''), 3500);
    } catch {
      setWatchlistSuccessMsg('Already in your library or failed to add');
      setTimeout(() => setWatchlistSuccessMsg(''), 3000);
    }
  };

  // Keyboard shortcut: Spacebar to spin again
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && hasSpun && !isSpinning && !activeTrailerUrl) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'SELECT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          handleNextTitle();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasSpun, isSpinning, activeTrailerUrl, candidatePool, seenHistory, currentRecommendation, lastFilterSignature]);

  const activeVibeObj = VIBES.find((v) => v.id === selectedVibe);
  const selectedProviderObj = STREAMING_PROVIDERS.find((p) => p.id === selectedProvider);
  const primaryStreamSource = currentRecommendation?.streamingSources?.[0];

  return (
    <div className="compass-page container fade-in" id="compass-page">
      {/* Hero Header */}
      <div className="compass-hero">
        <div className="compass-badge-pill">
          <span className="badge-pulse"></span>
          <span>Decision Compass • "There is Nothing to Watch" Mode</span>
        </div>
        <h1 className="compass-title">
          Can't Decide What to Watch? <span className="gradient-text">Let Compass Choose.</span>
        </h1>
        <p className="compass-subtitle">
          Say goodbye to endless scrolling. Pick your streaming platform, choose your vibe, and get instant recommendations with where to watch.
        </p>
      </div>

      {/* Control Deck */}
      <div className="compass-deck glass">
        {/* Step 1: Format Selector */}
        <div className="deck-section">
          <label className="deck-label">1. Choose Format</label>
          <div className="format-toggle-group">
            <button
              className={`format-btn ${mediaType === 'movie' ? 'active' : ''}`}
              onClick={() => { setMediaType('movie'); setCandidatePool([]); }}
            >
              🎬 Movie
            </button>
            <button
              className={`format-btn ${mediaType === 'series' ? 'active' : ''}`}
              onClick={() => { setMediaType('series'); setCandidatePool([]); }}
            >
              📺 TV Series
            </button>
            <button
              className={`format-btn ${mediaType === 'anime' ? 'active' : ''}`}
              onClick={() => { setMediaType('anime'); setCandidatePool([]); }}
            >
              ⛩️ Anime
            </button>
          </div>
        </div>

        {/* Step 2: Where to Watch / Streaming Platforms */}
        <div className="deck-section">
          <label className="deck-label">
            2. Stream On Platform <span className="deck-hint">(Filter to your subscription)</span>
          </label>
          <div className="provider-filter-strip">
            {STREAMING_PROVIDERS.map((prov) => (
              <button
                key={prov.id}
                type="button"
                className={`provider-chip-btn ${selectedProvider === prov.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedProvider(prov.id);
                  setCandidatePool([]);
                }}
              >
                <span className="provider-chip-icon">{prov.icon}</span>
                <span className="provider-chip-label">{prov.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Step 3: Vibe / Mood Selector */}
        <div className="deck-section">
          <label className="deck-label">
            3. What's the Vibe? <span className="deck-hint">({activeVibeObj?.tagline})</span>
          </label>
          <div className="vibes-grid">
            {VIBES.map((vibe) => (
              <button
                key={vibe.id}
                className={`vibe-card ${selectedVibe === vibe.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedVibe(vibe.id);
                  setCandidatePool([]);
                }}
              >
                <span className="vibe-emoji">{vibe.emoji}</span>
                <span className="vibe-label">{vibe.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Step 4: Quick Filter Toggle */}
        <div className="deck-filters-header">
          <button
            className="filter-accordion-btn"
            onClick={() => setShowFilters(!showFilters)}
          >
            <FiSliders />
            <span>{showFilters ? 'Hide Fine-Tuning Filters' : 'Fine-Tune: Era, Rating & Language'}</span>
          </button>
        </div>

        {showFilters && (
          <div className="deck-filters-body fade-in">
            {/* Era */}
            <div className="filter-group">
              <label>Release Era</label>
              <div className="era-pills">
                {ERAS.map((era, idx) => (
                  <button
                    key={era.label}
                    className={`era-pill ${selectedEra === idx ? 'active' : ''}`}
                    onClick={() => { setSelectedEra(idx); setCandidatePool([]); }}
                  >
                    {era.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Min Rating Slider */}
            <div className="filter-group">
              <div className="filter-group-header">
                <label>Minimum Rating</label>
                <span className="slider-value">⭐ {minRating.toFixed(1)}+</span>
              </div>
              <input
                type="range"
                min="5.0"
                max="9.0"
                step="0.5"
                value={minRating}
                onChange={(e) => {
                  setMinRating(parseFloat(e.target.value));
                  setCandidatePool([]);
                }}
                className="range-slider"
              />
            </div>

            {/* Language */}
            <div className="filter-group">
              <label>Language</label>
              <select
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setCandidatePool([]);
                }}
                className="select-field"
              >
                <option value="">Any Language</option>
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Big Launch Action */}
        <div className="deck-action-row">
          <button
            className={`btn-spin-compass ${isSpinning ? 'spinning' : ''}`}
            onClick={() => handleSpinCompass(false)}
            disabled={isSpinning}
            id="spin-compass-btn"
          >
            <FiCompass className={`spin-icon ${isSpinning ? 'rotate-anim' : ''}`} />
            <span>{isSpinning ? 'Consulting the Stars...' : hasSpun ? 'Roll Another Movie (Different)' : 'Spin the Compass!'}</span>
          </button>
        </div>
      </div>

      {/* Result Section */}
      {hasSpun && (
        <div className="compass-result-wrapper fade-in" id="compass-result">
          {currentRecommendation ? (
            <div className="recommendation-card glass">
              {/* Backdrop glow */}
              {currentRecommendation.backdropPath && (
                <div
                  className="rec-backdrop-glow"
                  style={{ backgroundImage: `url(${currentRecommendation.backdropPath})` }}
                />
              )}

              <div className="rec-card-inner">
                {/* Poster */}
                <div className="rec-poster-col">
                  <div className="rec-poster-box">
                    <img
                      src={currentRecommendation.posterPath || 'https://via.placeholder.com/300x450?text=No+Poster'}
                      alt={currentRecommendation.title}
                      className="rec-poster-img"
                    />
                    <div className="rec-type-badge">
                      {currentRecommendation.type.toUpperCase()}
                    </div>
                  </div>
                </div>

                {/* Details */}
                <div className="rec-info-col">
                  <div className="rec-header">
                    <div className="rec-meta-tags">
                      <span className="rec-match-score">
                        🎯 Match #{seenHistory.length} of {candidatePool.length} ({selectedProviderObj?.label || 'All Platforms'})
                      </span>
                      {currentRecommendation.year && (
                        <span className="rec-meta-item">
                          <FiCalendar /> {currentRecommendation.year}
                        </span>
                      )}
                      <span className="rec-meta-item rec-rating">
                        <FiStar /> {currentRecommendation.rating.toFixed(1)} / 10
                      </span>
                      {currentRecommendation.language && (
                        <span className="rec-meta-item uppercase">
                          {currentRecommendation.language}
                        </span>
                      )}
                      {currentRecommendation.runtime && (
                        <span className="rec-meta-item">
                          ⏱️ {currentRecommendation.runtime}
                        </span>
                      )}
                    </div>

                    <h2 className="rec-title">{currentRecommendation.title}</h2>
                    {currentRecommendation.originalTitle && currentRecommendation.originalTitle !== currentRecommendation.title && (
                      <p className="rec-orig-title">({currentRecommendation.originalTitle})</p>
                    )}
                  </div>

                  {/* Genres */}
                  {currentRecommendation.genres?.length > 0 && (
                    <div className="rec-genres">
                      {currentRecommendation.genres.map((g) => (
                        <span key={g} className="rec-genre-chip">
                          {g}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Synopsis */}
                  <div className="rec-overview-box">
                    <h3 className="rec-overview-title">Why this fits your night:</h3>
                    <p className="rec-overview-text">
                      {currentRecommendation.overview || 'A captivating story chosen specifically according to your vibe preferences.'}
                    </p>
                  </div>

                  {/* Streaming Sources / Where to Watch */}
                  {currentRecommendation.streamingSources && currentRecommendation.streamingSources.length > 0 && (
                    <div className="rec-sources-box">
                      <div className="rec-sources-header">
                        <FiTv className="source-tv-icon" />
                        <span>Available to Watch On:</span>
                      </div>
                      <div className="rec-sources-list">
                        {currentRecommendation.streamingSources.map((source, idx) => (
                          <a
                            key={idx}
                            href={source.streamUrl || 'https://www.google.com/search?q=watch+' + encodeURIComponent(currentRecommendation.title)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="source-provider-link"
                          >
                            {source.logoUrl ? (
                              <img src={source.logoUrl} alt={source.name} className="source-logo-img" />
                            ) : (
                              <span>📺</span>
                            )}
                            <span className="source-link-name">{source.name}</span>
                            <span className="source-link-type">({source.type || 'stream'})</span>
                            <FiExternalLink className="source-external-icon" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Feedback Message */}
                  {watchlistSuccessMsg && (
                    <div className="watchlist-feedback fade-in">
                      {watchlistSuccessMsg}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="rec-actions">
                    {/* Direct stream CTA */}
                    {primaryStreamSource && (
                      <a
                        href={primaryStreamSource.streamUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-watch-stream"
                      >
                        <FiTv />
                        <span>Watch on {primaryStreamSource.name}</span>
                        <FiExternalLink />
                      </a>
                    )}

                    <button
                      className="btn-trailer"
                      onClick={handleWatchTrailer}
                      id="rec-trailer-btn"
                    >
                      <FiPlay />
                      <span>Watch Trailer</span>
                    </button>

                    <button
                      className={`btn-watchlist ${isInWatchlist ? 'added' : ''}`}
                      onClick={handleAddToWatchlist}
                      id="rec-watchlist-btn"
                    >
                      {isInWatchlist ? <FiCheck /> : <FiBookmark />}
                      <span>{isInWatchlist ? 'In Library' : 'Add to Watchlist'}</span>
                    </button>

                    <Link
                      to={`/title/${currentRecommendation.source}/${currentRecommendation.externalId}`}
                      className="btn-details"
                    >
                      <span>Full Cast & Details</span>
                    </Link>

                    <button
                      className="btn-try-another"
                      onClick={handleNextTitle}
                      title="Press Spacebar or click"
                      id="rec-next-btn"
                    >
                      <FiRefreshCw className={isSpinning ? 'rotate-anim' : ''} />
                      <span>Next Match</span>
                      <kbd className="space-kbd">Space</kbd>
                    </button>
                  </div>
                </div>
              </div>

              {/* Alternative Matches Row */}
              {candidatePool.length > 1 && (
                <div className="compass-alternatives-section">
                  <div className="alternatives-header">
                    <h4>More Matching Titles ({candidatePool.length} available):</h4>
                    <span className="alternatives-hint">Click any title to switch</span>
                  </div>
                  <div className="alternatives-shelf">
                    {candidatePool.map((item) => {
                      const isCurrent = item.id === currentRecommendation.id;
                      return (
                        <div
                          key={item.id}
                          className={`alt-thumb-card ${isCurrent ? 'active' : ''}`}
                          onClick={() => {
                            setCurrentRecommendation(item);
                            if (!seenHistory.includes(item.id)) {
                              setSeenHistory((prev) => [...prev, item.id]);
                            }
                          }}
                          title={item.title}
                        >
                          <img src={item.posterPath} alt={item.title} />
                          <div className="alt-thumb-title">{item.title}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="compass-empty glass">
              <span className="empty-emoji">🧭</span>
              <h3>No Exact Match in this Coordinates</h3>
              <p>Try lowering the minimum rating or choosing "All Platforms" to widen the search pool.</p>
              <button
                className="btn-spin-compass"
                onClick={() => {
                  setMinRating(6.0);
                  setSelectedProvider('');
                  setSelectedEra(0);
                  setTimeout(() => handleSpinCompass(true), 100);
                }}
              >
                Reset Platform & Spin Again
              </button>
            </div>
          )}
        </div>
      )}

      {/* Trailer Modal Embed */}
      {activeTrailerUrl && (
        <div className="trailer-modal-backdrop" onClick={() => setActiveTrailerUrl(null)}>
          <div className="trailer-modal-content glass" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setActiveTrailerUrl(null)}>
              <FiX />
            </button>
            <div className="video-responsive">
              <iframe
                src={`${activeTrailerUrl}?autoplay=1`}
                title="Trailer Player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
