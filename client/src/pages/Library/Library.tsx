import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiBookmark, FiTrash2, FiStar, FiFilm, FiTv, FiSearch, FiArrowLeft } from 'react-icons/fi';
import { useMyList, type MyListItem, type MyListStatus } from '../../hooks/useMyList';
import TopBar from '../../components/TopBar/TopBar';
import './Library.css';

type TypeFilter = 'all' | 'movie' | 'series' | 'anime';

const COLUMNS: {
  key: 'watching' | 'completed' | 'favourite';
  label: string;
  emoji: string;
  colorClass: string;
  emptyText: string;
}[] = [
  {
    key: 'watching',
    label: 'Watching',
    emoji: '▶️',
    colorClass: 'col-watching',
    emptyText: 'No titles currently watching. Add titles from Home or Search.',
  },
  {
    key: 'completed',
    label: 'Completed',
    emoji: '✅',
    colorClass: 'col-completed',
    emptyText: 'No completed titles yet. Mark titles as completed when finished.',
  },
  {
    key: 'favourite',
    label: 'Favourite',
    emoji: '⭐',
    colorClass: 'col-favourite',
    emptyText: 'No favourites saved. Star titles you love to feature them here.',
  },
];

const ANIME_SVG = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16v12H4z" /><path d="M9 20h6" /><path d="M12 16v4" />
    <circle cx="9" cy="10" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="15" cy="10" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export default function Library() {
  const { list, updateStatus, removeFromList } = useMyList();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');

  // Filter items based on type filter and search text
  const filterItem = (item: MyListItem) => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (search.trim() && !item.title.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  };

  // Group items into the 3 columns
  // Note: legacy 'plan_to_watch' maps to 'watching' column
  const watchingItems = list.filter((item) => (item.status === 'watching' || item.status === 'plan_to_watch') && filterItem(item));
  const completedItems = list.filter((item) => item.status === 'completed' && filterItem(item));
  const favouriteItems = list.filter((item) => item.status === 'favourite' && filterItem(item));

  const columnItemsMap: Record<string, MyListItem[]> = {
    watching: watchingItems,
    completed: completedItems,
    favourite: favouriteItems,
  };

  const totalFilteredCount = watchingItems.length + completedItems.length + favouriteItems.length;

  return (
    <div className="mylist-page" id="library-page">
      {/* ── Top Navigation ── */}
      <div className="mylist-topbar-nav">
        <Link to="/finder" className="mylist-back-btn">
          <FiArrowLeft /> Back to Finder
        </Link>
        <TopBar />
      </div>

      {/* ── Header ── */}
      <div className="mylist-header">
        <div className="mylist-header-text">
          <h1 className="mylist-title">
            My <span className="gradient-text">List</span>
          </h1>
          <p className="mylist-subtitle">
            Organized across 3 columns: Watching, Completed, and Favourite.
          </p>
        </div>

        {/* Stats Strip */}
        <div className="mylist-stats glass">
          <div className="mylist-stat">
            <span className="mylist-stat-num">{list.length}</span>
            <span className="mylist-stat-label">Total</span>
          </div>
          <div className="mylist-stat">
            <span className="mylist-stat-num">{watchingItems.length}</span>
            <span className="mylist-stat-label">Watching</span>
          </div>
          <div className="mylist-stat">
            <span className="mylist-stat-num">{completedItems.length}</span>
            <span className="mylist-stat-label">Completed</span>
          </div>
          <div className="mylist-stat">
            <span className="mylist-stat-num">⭐ {favouriteItems.length}</span>
            <span className="mylist-stat-label">Favourites</span>
          </div>
        </div>
      </div>

      {/* ── Filter Controls ── */}
      <div className="mylist-controls glass">
        {/* Search */}
        <div className="mylist-search-wrap">
          <FiSearch className="mylist-search-icon" />
          <input
            type="text"
            className="mylist-search-input"
            placeholder="Search within your lists..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Type pills */}
        <div className="mylist-type-pills">
          {(['all', 'movie', 'series', 'anime'] as TypeFilter[]).map((t) => (
            <button
              key={t}
              className={`mylist-pill ${typeFilter === t ? 'active' : ''}`}
              onClick={() => setTypeFilter(t)}
            >
              {t === 'all' && <FiBookmark />}
              {t === 'movie' && <FiFilm />}
              {t === 'series' && <FiTv />}
              {t === 'anime' && ANIME_SVG}
              {t === 'all' ? 'All' : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Three Separate Columns ── */}
      {list.length === 0 ? (
        <div className="mylist-empty glass">
          <span className="mylist-empty-icon">🧭</span>
          <h3>Your list is empty</h3>
          <p>Hit the <strong>+</strong> button on any movie card and select a column to save it here.</p>
          <div className="mylist-empty-actions">
            <Link to="/finder" className="btn btn-primary">
              <FiSearch /> Explore Finder
            </Link>
            <Link to="/trending" className="btn btn-secondary">
              Trending Now
            </Link>
          </div>
        </div>
      ) : totalFilteredCount === 0 ? (
        <div className="mylist-empty glass">
          <span className="mylist-empty-icon">🔍</span>
          <h3>No matching titles</h3>
          <p>No titles matched your current search or type filter.</p>
        </div>
      ) : (
        <div className="mylist-three-columns-container">
          {COLUMNS.map((col) => {
            const items = columnItemsMap[col.key] || [];

            return (
              <div key={col.key} className={`mylist-column ${col.colorClass}`}>
                {/* Column Header */}
                <div className="mylist-column-header">
                  <div className="mylist-column-title-group">
                    <span className="mylist-column-emoji">{col.emoji}</span>
                    <h2 className="mylist-column-title">{col.label}</h2>
                  </div>
                  <span className="mylist-column-count">{items.length}</span>
                </div>

                {/* Column Items */}
                <div className="mylist-column-body">
                  {items.length === 0 ? (
                    <div className="mylist-column-empty">
                      <p>{col.emptyText}</p>
                    </div>
                  ) : (
                    <div className="mylist-column-grid">
                      {items.map((item) => (
                        <MyListCard
                          key={item.externalId}
                          item={item}
                          onUpdateStatus={updateStatus}
                          onRemove={removeFromList}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Individual Card in Column ─── */
function MyListCard({
  item,
  onUpdateStatus,
  onRemove,
}: {
  item: MyListItem;
  onUpdateStatus: (id: string, status: MyListStatus) => void;
  onRemove: (id: string) => void;
}) {
  const typeBadgeClass =
    item.type === 'movie' ? 'badge-movie' :
    item.type === 'series' ? 'badge-series' : 'badge-anime';

  const ratingClass =
    item.rating >= 7.5 ? 'rating-excellent' :
    item.rating >= 6 ? 'rating-good' : 'rating-average';

  const detailPath = `/title/${item.source}/${item.externalId}`;

  return (
    <div className="mylist-col-card fade-in">
      <Link to={detailPath} className="mylist-card-poster-link">
        {item.posterPath ? (
          <img src={item.posterPath} alt={item.title} className="mylist-card-poster" loading="lazy" />
        ) : (
          <div className="mylist-card-no-poster">🎬</div>
        )}

        {/* Type badge */}
        <span className={`mylist-card-type badge ${typeBadgeClass}`}>
          {item.type}
        </span>

        {/* Rating */}
        {item.rating > 0 && (
          <span className={`mylist-card-rating ${ratingClass}`}>
            <FiStar /> {item.rating.toFixed(1)}
          </span>
        )}

        {/* Hover overlay with remove btn */}
        <div className="mylist-card-overlay">
          <button
            className="mylist-remove-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove(item.externalId);
            }}
            title="Remove from My List"
          >
            <FiTrash2 />
          </button>
        </div>
      </Link>

      <div className="mylist-card-info">
        <Link to={detailPath} className="mylist-card-title-link">
          <h3 className="mylist-card-title" title={item.title}>{item.title}</h3>
        </Link>
        <div className="mylist-card-meta">
          {item.year && <span>{item.year}</span>}
          {item.genres?.[0] && <span>{item.genres[0]}</span>}
        </div>

        {/* Status Mover Selector */}
        <div className="mylist-status-select-wrap">
          <select
            className="mylist-status-select"
            value={item.status === 'plan_to_watch' ? 'watching' : item.status}
            onChange={(e) => onUpdateStatus(item.externalId, e.target.value as MyListStatus)}
            title="Move to another column"
          >
            <option value="watching">▶️ Watching</option>
            <option value="completed">✅ Completed</option>
            <option value="favourite">⭐ Favourite</option>
          </select>
        </div>
      </div>
    </div>
  );
}
