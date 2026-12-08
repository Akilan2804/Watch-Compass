import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { titlesAPI } from '../../services/api';
import type { NormalizedTitle } from '../../types';
import TitleCard from '../../components/TitleCard/TitleCard';
import CinematicShowcase from '../../components/CinematicShowcase/CinematicShowcase';
import './TitleDetail.css';

export default function TitleDetail() {
  const { source, id } = useParams<{ source: string; id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const typeParam = searchParams.get('type') || undefined;
  const [titleData, setTitleData] = useState<NormalizedTitle | null>(null);
  const [rawData, setRawData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const recsScrollRef = useRef<HTMLDivElement>(null);

  const loadDetail = useCallback(async () => {
    if (!source || !id) return;
    setLoading(true);
    setError('');
    try {
      const res = await titlesAPI.detail(source, id, typeParam);
      setTitleData(res.data.normalized);
      setRawData(res.data.raw);
    } catch (err: any) {
      console.error(err);
      setError('Failed to load title details.');
    } finally {
      setLoading(false);
    }
  }, [source, id, typeParam]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  if (loading) {
    return (
      <div className="title-detail-loading">
        <div className="spinner-glow" />
        <p>Loading cinematic experience...</p>
      </div>
    );
  }

  if (error || !titleData) {
    return (
      <div className="title-detail-error">
        <h2>{error || 'Title not found'}</h2>
        <button className="back-btn-pill" onClick={() => navigate(-1)}>← Back</button>
      </div>
    );
  }

  // Recommendations
  const recList: NormalizedTitle[] =
    source === 'tmdb'
      ? (rawData?.recommendations?.results || rawData?.similar?.results || [])
          .slice(0, 10)
          .map((item: any) => ({
            id: `tmdb-${titleData.type}-${item.id}`,
            externalId: String(item.id),
            source: 'tmdb' as const,
            type: titleData.type,
            title: item.title || item.name || '',
            originalTitle: item.original_title || item.original_name || '',
            overview: item.overview || '',
            posterPath: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
            backdropPath: item.backdrop_path ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}` : '',
            rating: item.vote_average || 0,
            voteCount: item.vote_count || 0,
            genres: [],
            year: item.release_date ? parseInt(item.release_date.split('-')[0]) : null,
            language: item.original_language || '',
            status: '',
          }))
      : [];

  const scrollRecs = (direction: 'left' | 'right') => {
    if (recsScrollRef.current) {
      const scrollAmount = direction === 'left' ? -480 : 480;
      recsScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  return (
    <div className="title-detail-cinematic-page" id="title-detail-page">
      {/* Full cinematic detail page */}
      <CinematicShowcase title={titleData} rawDetails={rawData} />

      {/* More Like This shelf */}
      {recList.length > 0 && (
        <section className="detail-recommendations-section">
          <div className="recs-header">
            <h3>MORE LIKE THIS</h3>
            <div className="recs-nav-arrows">
              <button
                className="recs-arrow-btn"
                onClick={() => scrollRecs('left')}
                title="Scroll Left"
                aria-label="Scroll Left"
              >
                <FiChevronLeft />
              </button>
              <button
                className="recs-arrow-btn"
                onClick={() => scrollRecs('right')}
                title="Scroll Right"
                aria-label="Scroll Right"
              >
                <FiChevronRight />
              </button>
            </div>
          </div>
          <div className="recs-scroll-row" ref={recsScrollRef}>
            {recList.map((rec) => (
              <div key={rec.id} className="recs-card-item">
                <TitleCard title={rec} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
