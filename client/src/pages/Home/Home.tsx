import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowRight, FiTrendingUp, FiStar, FiCalendar, FiCompass, FiZap, FiTv, FiFilm } from 'react-icons/fi';
import { titlesAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import { MOODS } from '../../types';
import TitleCard, { TitleCardSkeleton } from '../../components/TitleCard/TitleCard';
import CinematicShowcase from '../../components/CinematicShowcase/CinematicShowcase';
import TopBar from '../../components/TopBar/TopBar';
import './Home.css';

const DEFAULT_SPOTLIGHT_CANDIDATES: NormalizedTitle[] = [
  {
    id: 'tmdb-movie-model-citizen',
    externalId: '1022789',
    source: 'tmdb',
    type: 'movie',
    title: 'Model Citizen',
    originalTitle: 'Model Citizen',
    overview: "With his memories gone and his past a blur, ex-cop Steven Bay seeks treatment for his amnesia while working on an isolated farm. Instead, he's met with rising hostility, strange surveillance, and instincts he can't fully control. When the pressure becomes unbearable, Bay begins a desperate hunt for the truth behind his fractured reality.",
    posterPath: 'https://image.tmdb.org/t/p/w500/yvirUYr4f3UP5bVo6iqepk4epF.jpg',
    backdropPath: 'https://image.tmdb.org/t/p/w1280/xOm5eB399wK8b3s552hA6E8qgqV.jpg',
    rating: 6.5,
    voteCount: 2480,
    genres: ['Drama', 'Adventure', 'Mystery'],
    year: 2026,
    language: 'en',
    status: 'Released',
  },
  {
    id: 'tmdb-movie-the-odyssey',
    externalId: '1022790',
    source: 'tmdb',
    type: 'movie',
    title: 'The Odyssey',
    originalTitle: 'The Odyssey',
    overview: 'An epic adaptation of Homer’s ancient Greek poem, following Odysseus on his perilous ten-year journey home after the fall of Troy.',
    posterPath: 'https://image.tmdb.org/t/p/w500/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg',
    backdropPath: 'https://image.tmdb.org/t/p/w1280/8pjWz2lt29KyVGoVRUmZG5T7BgG.jpg',
    rating: 7.8,
    voteCount: 3120,
    genres: ['Adventure', 'Drama', 'History'],
    year: 2026,
    language: 'en',
    status: 'Released',
  },
  {
    id: 'tmdb-movie-heart-of-the-beast',
    externalId: '1022791',
    source: 'tmdb',
    type: 'movie',
    title: 'Heart of the Beast',
    originalTitle: 'Heart of the Beast',
    overview: 'A former Navy SEAL and his retired combat dog find themselves in a deadly battle for survival deep within the Alaskan wilderness.',
    posterPath: 'https://image.tmdb.org/t/p/w500/A73Y1aN0V9bY2qU0pM0w7rB8xZ8.jpg',
    backdropPath: 'https://image.tmdb.org/t/p/w1280/q8qm2ocLg11U1r6q6819b22z27B.jpg',
    rating: 7.2,
    voteCount: 1850,
    genres: ['Action', 'Thriller'],
    year: 2026,
    language: 'en',
    status: 'Released',
  },
  {
    id: 'tmdb-movie-other-mommy',
    externalId: '1022792',
    source: 'tmdb',
    type: 'movie',
    title: 'Other Mommy',
    originalTitle: 'Other Mommy',
    overview: 'A psychological thriller tracking a grieving mother who discovers an ominous mirror world reflecting a terrifying alternate family.',
    posterPath: 'https://image.tmdb.org/t/p/w500/t6HIqrRAclMCA60NsSmeqe9RmNV.jpg',
    backdropPath: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
    rating: 6.8,
    voteCount: 940,
    genres: ['Horror', 'Mystery', 'Thriller'],
    year: 2026,
    language: 'en',
    status: 'Released',
  },
];

export default function Home() {
  const [trending, setTrending] = useState<{ movies: NormalizedTitle[]; series: NormalizedTitle[]; anime: NormalizedTitle[] }>({ movies: [], series: [], anime: [] });
  const [topRated, setTopRated] = useState<{ movies: NormalizedTitle[]; series: NormalizedTitle[]; anime: NormalizedTitle[] }>({ movies: [], series: [], anime: [] });
  const [seasonal, setSeasonal] = useState<{ season: string; newMovies: NormalizedTitle[]; seasonalAnime: NormalizedTitle[] }>({ season: '', newMovies: [], seasonalAnime: [] });
  const [spotlightTitle, setSpotlightTitle] = useState<NormalizedTitle>(DEFAULT_SPOTLIGHT_CANDIDATES[0]);
  const [spotlightCandidates, setSpotlightCandidates] = useState<NormalizedTitle[]>(DEFAULT_SPOTLIGHT_CANDIDATES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [trendRes, topRes, seasonRes] = await Promise.allSettled([
          titlesAPI.trending('week'),
          titlesAPI.topRated(),
          titlesAPI.seasonal(),
        ]);

        if (trendRes.status === 'fulfilled') {
          const t = trendRes.value.data;
          const movies = t.movies || [];
          const series = t.series || [];
          const anime = t.anime || [];
          setTrending({ movies, series, anime });

          // All candidates with backdrops
          const candidates = [...movies, ...series].filter((i: NormalizedTitle) => i.backdropPath);
          setSpotlightCandidates(candidates);

          // Find Interstellar first if present, otherwise first candidate
          const interstellar = candidates.find((c) => c.title.toLowerCase().includes('interstellar'));
          if (interstellar) {
            setSpotlightTitle(interstellar);
          } else if (candidates.length > 0) {
            setSpotlightTitle(candidates[0]);
          }
        }
        if (topRes.status === 'fulfilled') {
          const r = topRes.value.data;
          setTopRated({ movies: r.movies || [], series: r.series || [], anime: r.anime || [] });
        }
        if (seasonRes.status === 'fulfilled') {
          const s = seasonRes.value.data;
          setSeasonal({ season: s.season || '', newMovies: s.newMovies || [], seasonalAnime: s.seasonalAnime || [] });
        }
      } catch (err) {
        console.error('Home data fetch error:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const renderRow = (title: string, icon: React.ReactNode, items: NormalizedTitle[], linkTo?: string) => (
    <section className="home-section fade-in" key={title}>
      <div className="section-header">
        <div>
          <h2 className="section-title flex items-center gap-sm">
            {icon} {title}
          </h2>
        </div>
        {linkTo && (
          <Link to={linkTo} className="section-see-all">
            See all <FiArrowRight />
          </Link>
        )}
      </div>
      <div className="scroll-row">
        {items.slice(0, 20).map((item) => (
          <div className="scroll-item" key={item.id}>
            <TitleCard title={item} />
          </div>
        ))}
      </div>
    </section>
  );

  const skeletonRow = () => (
    <section className="home-section">
      <div className="section-header">
        <div className="skeleton" style={{ width: 200, height: 28, borderRadius: 8 }} />
      </div>
      <div className="scroll-row">
        {Array.from({ length: 8 }).map((_, i) => (
          <div className="scroll-item" key={i}>
            <TitleCardSkeleton />
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div className="home-cinematic-page">
      {/* ── Sticky Home Nav Bar ──────────────────────────── */}
      <div className="home-nav-bar">
        <div className="home-nav-left">
          <Link to="/finder?type=series" className="home-nav-link">
            <FiTv size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> TV SHOWS
          </Link>
          <Link to="/finder?type=movie" className="home-nav-link">
            <FiFilm size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> MOVIES
          </Link>
          <Link to="/finder?type=anime" className="home-nav-link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, display: 'inline-block', verticalAlign: 'middle' }}>
              <path d="M4 6h16M2 3h20M6 6v15M18 6v15M9 10h6" />
            </svg>
            ANIME
          </Link>
          <Link to="/compass" className="home-nav-link">
            <FiCompass size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> COMPASS
          </Link>
        </div>
        <TopBar />
      </div>
      {/* ── Spotlight / Hero matching reference UI ─────── */}
      {spotlightTitle && (
        <CinematicShowcase
          title={spotlightTitle}
          onSelectTitle={(t) => setSpotlightTitle(t)}
          availableTitles={spotlightCandidates.slice(0, 6)}
        />
      )}

      {/* ── Mood Quick Picks ─────────────────────────── */}
      <section className="home-section container fade-in" style={{ marginTop: '1.5rem' }}>
        <div className="section-header">
          <h2 className="section-title flex items-center gap-sm">
            <FiZap style={{ color: '#00f2fe' }} /> Explore By Vibe & Mood
          </h2>
          <Link to="/compass" className="section-see-all">
            Spin Decision Compass <FiCompass style={{ marginLeft: 4 }} />
          </Link>
        </div>
        <div className="mood-grid">
          {MOODS.map((mood) => (
            <Link to={`/compass?mood=${mood.key}`} className="mood-card" key={mood.key} id={`mood-${mood.key}`}>
              <span className="mood-emoji">{mood.emoji}</span>
              <span className="mood-label">{mood.label}</span>
              <span className="mood-desc">{mood.description}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Content Shelves ─────────────────────────── */}
      <div className="container" style={{ paddingBottom: '3rem' }}>
        {loading ? (
          <>
            {skeletonRow()}
            {skeletonRow()}
            {skeletonRow()}
          </>
        ) : (
          <>
            {trending.movies.length > 0 && renderRow('Trending Movies', <FiTrendingUp style={{ color: '#00f2fe' }} />, trending.movies, '/finder?type=movie&sort=popularity')}
            {trending.series.length > 0 && renderRow('Trending Series', <FiTrendingUp style={{ color: '#8b5cf6' }} />, trending.series, '/finder?type=series&sort=popularity')}
            {trending.anime.length > 0 && renderRow('Popular Anime', <FiTrendingUp style={{ color: '#f43f5e' }} />, trending.anime, '/finder?type=anime&sort=popularity')}
            {topRated.movies.length > 0 && renderRow('Top Rated Blockbusters', <FiStar style={{ color: '#f59e0b' }} />, topRated.movies, '/finder?type=movie&sort=rating')}
            {topRated.series.length > 0 && renderRow('Acclaimed TV Shows', <FiStar style={{ color: '#10b981' }} />, topRated.series, '/finder?type=series&sort=rating')}
            {topRated.anime.length > 0 && renderRow('Top Rated Anime', <FiStar style={{ color: '#f43f5e' }} />, topRated.anime, '/finder?type=anime&sort=rating')}
            {seasonal.newMovies.length > 0 && renderRow(`Now In Theaters & Streaming`, <FiCalendar />, seasonal.newMovies)}
            {seasonal.seasonalAnime.length > 0 && renderRow(`${seasonal.season} Anime Season`, <FiCalendar />, seasonal.seasonalAnime)}
          </>
        )}
      </div>
    </div>
  );
}
