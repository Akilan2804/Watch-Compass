import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiStar, FiPlus, FiCheck, FiPlay, FiX } from 'react-icons/fi';
import type { NormalizedTitle } from '../../types';
import { useMyList, type MyListStatus } from '../../hooks/useMyList';
import './TitleCard.css';

interface TitleCardProps {
  title: NormalizedTitle;
  showType?: boolean;
  onCardClick?: (title: NormalizedTitle) => void;
}

const STATUS_OPTIONS: { key: MyListStatus; label: string; emoji: string }[] = [
  { key: 'watching',      label: 'Watching',       emoji: '▶️' },
  { key: 'completed',     label: 'Completed',      emoji: '✅' },
  { key: 'favourite',     label: 'Favourite',      emoji: '⭐' },
];

export default function TitleCard({ title, showType = true, onCardClick }: TitleCardProps) {
  const { isInList, addToList, removeFromList } = useMyList();
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const inList = isInList(title.externalId);
  const detailPath = `/title/${title.source}/${title.externalId}?type=${title.type}`;

  const ratingClass =
    title.rating >= 7.5 ? 'rating-excellent' :
    title.rating >= 6  ? 'rating-good' : 'rating-average';

  const typeBadgeClass =
    title.type === 'movie'  ? 'badge-movie' :
    title.type === 'series' ? 'badge-series' : 'badge-anime';

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!dropdownOpen) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  const handleAddBtnClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (inList) {
      // Already in list → remove directly
      removeFromList(title.externalId);
      setNotice('Removed');
      setTimeout(() => setNotice(''), 1800);
    } else {
      // Not in list → open status picker dropdown
      setDropdownOpen((prev) => !prev);
    }
  };

  const handleSelectStatus = (e: React.MouseEvent, status: MyListStatus) => {
    e.preventDefault();
    e.stopPropagation();
    addToList(title, status);
    setDropdownOpen(false);
    const opt = STATUS_OPTIONS.find((o) => o.key === status);
    setNotice(`${opt?.emoji} Added!`);
    setTimeout(() => setNotice(''), 2000);
  };

  const handlePlayTrailer = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (title.trailerKey) {
      setTrailerOpen(true);
    } else {
      const q = encodeURIComponent(`${title.title} official trailer`);
      window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank');
    }
  };

  const posterInner = (
    <div className="title-card-poster">
      {title.posterPath ? (
        <img src={title.posterPath} alt={title.title} loading="lazy" />
      ) : (
        <div className="poster-placeholder"><span>🎬</span></div>
      )}

      {/* Hover overlay */}
      <div className="title-card-overlay">
        {/* Centred + / ✓ button */}
        <div className="card-add-wrapper" ref={dropdownRef}>
          <button
            type="button"
            className={`card-add-btn-center ${inList ? 'added' : ''}`}
            onClick={handleAddBtnClick}
            title={inList ? 'Remove from My List' : 'Add to My List'}
          >
            {inList ? <FiCheck /> : <FiPlus />}
          </button>

          {/* Status dropdown — centered inside card so border is never clipped */}
          {dropdownOpen && (
            <div className="card-status-dropdown" onClick={(e) => e.stopPropagation()}>
              <div className="card-status-dropdown-header">
                <span>+ MY LIST</span>
                <button
                  type="button"
                  className="card-status-close-btn"
                  onClick={() => setDropdownOpen(false)}
                  title="Close"
                >
                  <FiX />
                </button>
              </div>
              <div className="card-status-options-list">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`card-status-option ${opt.key === 'favourite' ? 'favourite' : ''}`}
                    onClick={(e) => handleSelectStatus(e, opt.key)}
                  >
                    <span className="card-status-emoji">{opt.emoji}</span>
                    <span className="card-status-label">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom bar */}
        <div className="card-overlay-bottom">
          <button
            type="button"
            className="card-quick-trailer-btn"
            onClick={handlePlayTrailer}
            title="Watch Trailer"
          >
            <FiPlay /> Trailer
          </button>
          <span className="card-overlay-list-label">
            {inList ? 'In My List' : 'Add to List'}
          </span>
        </div>
      </div>

      {/* Feedback toast */}
      {notice && <div className="card-notice-toast fade-in">{notice}</div>}

      {/* Rating Badge */}
      {title.rating > 0 && (
        <div className={`card-rating ${ratingClass}`}>
          <FiStar className="card-rating-star" />
          <span>{title.rating.toFixed(1)}</span>
        </div>
      )}

      {/* Type Badge */}
      {showType && (
        <div className={`card-type badge ${typeBadgeClass}`}>
          {title.type}
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="title-card fade-in" id={`title-${title.id}`}>
        {onCardClick ? (
          <div
            className="title-card-poster-link"
            style={{ cursor: 'pointer' }}
            onClick={(e) => { e.preventDefault(); onCardClick(title); }}
          >
            {posterInner}
          </div>
        ) : (
          <Link to={detailPath} className="title-card-poster-link">
            {posterInner}
          </Link>
        )}

        <div className="title-card-info">
          {onCardClick ? (
            <h3
              className="title-card-name text-truncate"
              style={{ cursor: 'pointer' }}
              onClick={() => onCardClick(title)}
            >
              {title.title}
            </h3>
          ) : (
            <Link to={detailPath} className="title-card-name-link">
              <h3 className="title-card-name">{title.title}</h3>
            </Link>
          )}
          <div className="title-card-meta-line">
            {title.year && <span className="title-card-year">{title.year}</span>}
            {title.genres && title.genres.length > 0 && (
              <span className="title-card-genre">{title.genres[0]}</span>
            )}
          </div>
        </div>
      </div>

      {/* Quick Trailer Modal */}
      {trailerOpen && title.trailerKey && (
        <div className="trailer-modal-backdrop" onClick={() => setTrailerOpen(false)}>
          <div className="trailer-modal-content glass" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setTrailerOpen(false)}>
              <FiX />
            </button>
            <div className="video-responsive">
              <iframe
                src={`https://www.youtube.com/embed/${title.trailerKey}?autoplay=1`}
                title={`${title.title} Trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function TitleCardSkeleton() {
  return (
    <div className="title-card title-card-skeleton">
      <div className="skeleton skeleton-poster" />
      <div className="skeleton-info">
        <div className="skeleton skeleton-line" style={{ width: '80%' }} />
        <div className="skeleton skeleton-line" style={{ width: '50%' }} />
      </div>
    </div>
  );
}
