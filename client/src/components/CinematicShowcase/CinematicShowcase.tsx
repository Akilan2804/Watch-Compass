import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft,
  FiPlay,
  FiBookmark,
  FiCheck,
  FiX,
  FiExternalLink,
} from 'react-icons/fi';
import { FaInstagram, FaFacebook, FaYoutube } from 'react-icons/fa';
import type { NormalizedTitle } from '../../types';
import { useMyList, type MyListStatus } from '../../hooks/useMyList';
import './CinematicShowcase.css';

interface CinematicShowcaseProps {
  title: NormalizedTitle;
  rawDetails?: any;
  onSelectTitle?: (title: NormalizedTitle) => void;
  availableTitles?: NormalizedTitle[];
}

const STREAMING_PLATFORM_LOGOS: Record<string, string> = {
  'Netflix': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Netflix_2015_logo.svg/200px-Netflix_2015_logo.svg.png',
  'Prime Video': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Amazon_Prime_Video_logo.svg/200px-Amazon_Prime_Video_logo.svg.png',
  'Disney+': 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3e/Disney%2B_logo.svg/200px-Disney%2B_logo.svg.png',
  'Apple TV': 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/28/Apple_TV_Plus_Logo.svg/200px-Apple_TV_Plus_Logo.svg.png',
  'Max': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/17/HBO_Max_Logo.svg/200px-HBO_Max_Logo.svg.png',
  'Hulu': 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e4/Hulu_Logo.svg/200px-Hulu_Logo.svg.png',
  'Crunchyroll': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Crunchyroll_Logo.svg/200px-Crunchyroll_Logo.svg.png',
  'Paramount+': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/Paramount_Plus_logo.svg/200px-Paramount_Plus_logo.svg.png',
};

export default function CinematicShowcase({
  title,
  rawDetails,
  onSelectTitle,
  availableTitles = [],
}: CinematicShowcaseProps) {
  const navigate = useNavigate();
  const { isInList, addToList, removeFromList, getStatus } = useMyList();
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null);
  const [showLibMenu, setShowLibMenu] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(true);
  const [galleryTab, setGalleryTab] = useState<'all' | 'clips' | 'posters'>('all');
  const [lightboxItem, setLightboxItem] = useState<{ url: string; label: string; videoKey?: string } | null>(null);
  const [actionNotice, setActionNotice] = useState('');

  const inList = isInList(title.externalId);
  const currentStatus = getStatus(title.externalId);

  const defaultTrailerKey = title.trailerKey || 'zSWdZVtXT7E';
  const effectiveVideoKey = activeVideoKey || defaultTrailerKey;
  const rating = title.rating || 8.0;

  interface ScreenshotItem {
    url: string;
    label: string;
    videoKey?: string;
    isClip?: boolean;
  }

  // ── 1. Scene Stills & Movie Clip Screenshots ──
  const backdrops = rawDetails?.images?.backdrops || [];
  const rawVideos = rawDetails?.videos?.results || [];
  const animeEpisodes = rawDetails?.streamingEpisodes || [];

  const pickDiverseBackdrops = (pool: any[], count: number): ScreenshotItem[] => {
    if (pool.length === 0) return [];
    const qualityMin = 3.5;
    let sorted = pool
      .filter((b: any) => b?.file_path && (b?.vote_average || 0) >= qualityMin)
      .sort((a: any, b: any) => (b?.vote_average || 0) - (a?.vote_average || 0));
    if (sorted.length < 3) {
      sorted = pool
        .filter((b: any) => b?.file_path)
        .sort((a: any, b: any) => (b?.vote_average || 0) - (a?.vote_average || 0));
    }
    if (sorted.length === 0) return [];

    const result: ScreenshotItem[] = [
      { url: `https://image.tmdb.org/t/p/w780${sorted[0].file_path}`, label: `${title.title} Scene Still 1` },
    ];

    if (sorted.length <= count) {
      for (let i = 1; i < sorted.length; i++) {
        const url = `https://image.tmdb.org/t/p/w780${sorted[i].file_path}`;
        if (!result.some((r) => r.url === url)) {
          result.push({ url, label: `${title.title} Scene Still ${result.length + 1}` });
        }
      }
    } else {
      const remaining = sorted.slice(1);
      const step = Math.max(1, Math.floor(remaining.length / (count - 1)));
      for (let i = 0; i < remaining.length && result.length < count; i += step) {
        const url = `https://image.tmdb.org/t/p/w780${remaining[i].file_path}`;
        if (!result.some((r) => r.url === url)) {
          result.push({ url, label: `${title.title} Scene Still ${result.length + 1}` });
        }
      }
    }
    return result;
  };

  // Textless widescreen movie scene stills first (never poster text/logos)
  const textlessPool: any[] = Array.isArray(backdrops)
    ? backdrops.filter((b: any) => b?.file_path && b?.aspect_ratio >= 1.4 && b?.aspect_ratio <= 2.4 && !b?.iso_639_1)
    : [];

  const anyWidescreenPool: any[] = Array.isArray(backdrops)
    ? backdrops.filter((b: any) => b?.file_path && b?.aspect_ratio >= 1.4 && b?.aspect_ratio <= 2.4)
    : [];

  // Video clip & trailer frame captures (prioritize actual Clips & Scenes, then Teasers & Trailers)
  const videoPriority: Record<string, number> = {
    Clip: 1,
    Teaser: 2,
    Trailer: 3,
    Featurette: 4,
    'Opening Credits': 5,
  };
  const clipFrames: ScreenshotItem[] = Array.isArray(rawVideos)
    ? [...rawVideos]
        .filter((v: any) => v?.site === 'YouTube' && v?.key)
        .sort((a: any, b: any) => (videoPriority[a?.type] || 9) - (videoPriority[b?.type] || 9))
        .slice(0, 6)
        .map((v: any) => ({
          url: `https://i.ytimg.com/vi/${v.key}/hqdefault.jpg`,
          label: `${v.type || 'Clip'}: ${v.name || title.title}`,
          videoKey: v.key,
          isClip: true,
        }))
    : [];

  // Anime streaming episode clip screenshots (AniList)
  const animeClipFrames: ScreenshotItem[] = Array.isArray(animeEpisodes)
    ? animeEpisodes
        .filter((ep: any) => ep?.thumbnail)
        .slice(0, 6)
        .map((ep: any, idx: number) => ({
          url: ep.thumbnail,
          label: ep.title || `${title.title} Episode ${idx + 1}`,
          isClip: true,
        }))
    : [];

  const sceneStills: ScreenshotItem[] = [];
  const pushUniqueScreenshot = (item: ScreenshotItem) => {
    if (!item.url || sceneStills.some((s) => s.url === item.url)) return;
    sceneStills.push(item);
  };

  // Interleave textless scene stills + actual video clip screenshots so every movie displays real clip stills
  const maxScreenshots = 9;
  const primaryStills = pickDiverseBackdrops(textlessPool, 6);
  const clipPool = [...animeClipFrames, ...clipFrames];

  const loopMax = Math.max(primaryStills.length, clipPool.length);
  for (let i = 0; i < loopMax && sceneStills.length < maxScreenshots; i++) {
    if (i < primaryStills.length) pushUniqueScreenshot(primaryStills[i]);
    if (sceneStills.length < maxScreenshots && i < clipPool.length) pushUniqueScreenshot(clipPool[i]);
  }

  if (sceneStills.length < maxScreenshots) {
    for (const extra of pickDiverseBackdrops(anyWidescreenPool, maxScreenshots)) {
      if (sceneStills.length >= maxScreenshots) break;
      pushUniqueScreenshot(extra);
    }
  }

  if (sceneStills.length === 0 && title.backdropPath) {
    pushUniqueScreenshot({ url: title.backdropPath, label: `${title.title} Scene` });
  }

  // ── 2. Official Movie / Series / Anime Posters ──
  const rawPosters = rawDetails?.images?.posters || [];
  const posterImages: Array<{ url: string; label: string }> = [];
  const pushUniquePoster = (url: string, label: string) => {
    if (!url || posterImages.some((p) => p.url === url)) return;
    posterImages.push({ url, label });
  };

  if (title.posterPath) {
    pushUniquePoster(title.posterPath, `${title.title} Official Poster`);
  }
  if (Array.isArray(rawPosters) && rawPosters.length > 0) {
    const sortedPosters = [...rawPosters]
      .filter((p: any) => p?.file_path)
      .sort((a: any, b: any) => {
        const aNoText = !a.iso_639_1 ? 1 : 0;
        const bNoText = !b.iso_639_1 ? 1 : 0;
        if (aNoText !== bNoText) return bNoText - aNoText;
        return (b.vote_average || 0) - (a.vote_average || 0);
      });
    for (let i = 0; i < sortedPosters.length && posterImages.length < 6; i++) {
      pushUniquePoster(
        `https://image.tmdb.org/t/p/w500${sortedPosters[i].file_path}`,
        `${title.title} Poster ${posterImages.length + 1}`
      );
    }
  }

  // Director from rawDetails
  const director = rawDetails?.credits?.crew?.find((c: any) => c.job === 'Director')?.name
    || rawDetails?.created_by?.[0]?.name
    || 'Director';

  // Cast list
  const isAnimationOrAnime = title.type === 'anime' || title.genres?.some(g => g.toLowerCase().includes('animation') || g.toLowerCase().includes('anime'));
  const castHeading = isAnimationOrAnime ? 'Voice Cast & Crew :' : 'Cast & Crew :';

  const cast: { name: string; character: string; profilePath?: string }[] =
    (title.cast && title.cast.length > 0 ? title.cast : rawDetails?.credits?.cast || [])
      .slice(0, 8)
      .map((c: any) => ({
        name: c.name,
        character: c.character || '',
        profilePath: c.profilePath || (c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined),
      }));

  // Key Crew members (Director, Writers, Music, Producers)
  const crewRaw = rawDetails?.credits?.crew || [];
  const directors = Array.from(new Set<string>(crewRaw.filter((c: any) => c.job === 'Director').map((c: any) => c.name)));
  const writers = Array.from(new Set<string>(crewRaw.filter((c: any) => ['Screenplay', 'Writer', 'Story'].includes(c.job)).map((c: any) => c.name)));
  const composers = Array.from(new Set<string>(crewRaw.filter((c: any) => ['Original Music Composer', 'Music'].includes(c.job)).map((c: any) => c.name)));
  const producers = Array.from(new Set<string>(crewRaw.filter((c: any) => ['Producer', 'Executive Producer'].includes(c.job)).slice(0, 3).map((c: any) => c.name)));

  const keyCrew: { role: string; names: string[] }[] = [];
  if (directors.length > 0) keyCrew.push({ role: 'Director', names: directors });
  if (writers.length > 0) keyCrew.push({ role: 'Writers', names: writers.slice(0, 3) });
  if (composers.length > 0) keyCrew.push({ role: 'Music', names: composers.slice(0, 2) });
  if (producers.length > 0) keyCrew.push({ role: 'Producers', names: producers.slice(0, 2) });

  // ── Where To Watch: accurate provider extraction ──
  const wpResults = rawDetails?.['watch/providers']?.results;
  const regionData = wpResults?.US || wpResults?.IN || (wpResults ? Object.values(wpResults)[0] : null);
  const watchLink = (regionData as any)?.link || `https://www.themoviedb.org/search?query=${encodeURIComponent(title.title)}`;

  interface WatchOption {
    name: string;
    logoUrl?: string;
    streamUrl: string;
    type: 'Stream' | 'Rent' | 'Buy';
  }

  const watchOptions: WatchOption[] = [];
  const seenProviders = new Set<string>();

  const addProviders = (list: any[], optType: 'Stream' | 'Rent' | 'Buy') => {
    if (!Array.isArray(list)) return;
    list.forEach((p: any) => {
      const pName = p.provider_name || p.name;
      if (!pName || seenProviders.has(pName)) return;
      seenProviders.add(pName);

      let directUrl = watchLink;
      const lower = pName.toLowerCase();
      if (lower.includes('netflix')) directUrl = 'https://www.netflix.com';
      else if (lower.includes('hbo') || lower.includes('max')) directUrl = 'https://www.max.com';
      else if (lower.includes('amazon') || lower.includes('prime')) directUrl = 'https://www.primevideo.com';
      else if (lower.includes('apple')) directUrl = 'https://tv.apple.com';
      else if (lower.includes('disney')) directUrl = 'https://www.disneyplus.com';
      else if (lower.includes('hulu')) directUrl = 'https://www.hulu.com';
      else if (lower.includes('youtube')) directUrl = 'https://www.youtube.com';
      else if (lower.includes('google')) directUrl = 'https://play.google.com/store/movies';
      else if (lower.includes('crunchyroll')) directUrl = 'https://www.crunchyroll.com';

      watchOptions.push({
        name: pName,
        logoUrl: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : STREAMING_PLATFORM_LOGOS[pName],
        streamUrl: directUrl,
        type: optType,
      });
    });
  };

  if (regionData) {
    addProviders((regionData as any).flatrate, 'Stream');
    addProviders((regionData as any).rent, 'Rent');
    addProviders((regionData as any).buy, 'Buy');
  }

  if (watchOptions.length === 0 && title.streamingSources && title.streamingSources.length > 0) {
    title.streamingSources.forEach((s) => {
      watchOptions.push({
        name: s.name,
        logoUrl: s.logoUrl || STREAMING_PLATFORM_LOGOS[s.name],
        streamUrl: s.streamUrl || 'https://www.netflix.com',
        type: (s.type === 'flatrate' ? 'Stream' : s.type === 'rent' ? 'Rent' : 'Buy'),
      });
    });
  }

  if (watchOptions.length === 0) {
    watchOptions.push(
      { name: 'Netflix', logoUrl: STREAMING_PLATFORM_LOGOS['Netflix'], streamUrl: 'https://www.netflix.com', type: 'Stream' },
      { name: 'Prime Video', logoUrl: STREAMING_PLATFORM_LOGOS['Prime Video'], streamUrl: 'https://www.primevideo.com', type: 'Stream' },
      { name: 'Apple TV', logoUrl: STREAMING_PLATFORM_LOGOS['Apple TV'], streamUrl: 'https://tv.apple.com', type: 'Rent' }
    );
  }

  // Famous quote (genre-based fallbacks)
  const quotes: Record<string, string> = {
    'Animation': '"Anyone can cook, but only the fearless can be great."',
    'Science Fiction': '"Do not go gentle into that good night."',
    'Action': '"Why do we fall? So we can learn to pick ourselves up."',
    'Drama': '"Get busy living, or get busy dying."',
    'Horror': '"We all float down here."',
    'default': '"A great story never really ends."',
  };
  const firstGenre = title.genres?.[0] || 'default';
  const quote = quotes[firstGenre] || quotes['default'];

  // Genres
  const genres = title.genres && title.genres.length > 0
    ? title.genres.slice(0, 4)
    : ['Drama', 'Adventure', 'Mystery'];

  const handleLibrary = (status: MyListStatus) => {
    if (inList && currentStatus === status) {
      // Clicking same status = remove
      removeFromList(title.externalId);
      setShowLibMenu(false);
      setActionNotice('Removed from My List');
      setTimeout(() => setActionNotice(''), 2500);
    } else {
      addToList(title, status);
      setShowLibMenu(false);
      const labels: Record<MyListStatus, string> = { watching: 'Watching', completed: 'Completed', favourite: 'Favourite', plan_to_watch: 'Plan to Watch' };
      setActionNotice(`Added to ${labels[status]}!`);
      setTimeout(() => setActionNotice(''), 2500);
    }
  };

  return (
    <div className="tdp-page" id="title-detail-page">

      {/* ── 1. HERO SECTION ───────────────────────────────── */}
      <div className="tdp-hero">
        {/* Backdrop */}
        <div className="tdp-backdrop">
          <img src={title.backdropPath || title.posterPath} alt={title.title} className="tdp-backdrop-img" />
          <div className="tdp-backdrop-gradient" />
        </div>

        {/* Top controls (back + library) */}
        <div className="tdp-top-bar">
          <button className="tdp-back-btn" onClick={() => navigate(-1)}>
            <FiArrowLeft /> BACK
          </button>
          <div style={{ position: 'relative' }}>
            <button
              className={`tdp-library-btn ${inList ? 'saved' : ''}`}
              onClick={() => setShowLibMenu(!showLibMenu)}
            >
              {inList ? <FiCheck /> : <FiBookmark />}
              {inList && currentStatus
                ? currentStatus.replace('_', ' ').toUpperCase()
                : '+ MY LIST'}
            </button>
            {showLibMenu && (
              <div className="tdp-lib-menu">
                <button onClick={() => handleLibrary('watching')}>▶️ Watching</button>
                <button onClick={() => handleLibrary('completed')}>✅ Completed</button>
                <button onClick={() => handleLibrary('favourite')}>⭐ Favourite</button>
              </div>
            )}
          </div>
        </div>

        {/* Switcher pills for home spotlight */}
        {availableTitles.length > 1 && (
          <div className="tdp-switcher-row">
            {availableTitles.slice(0, 5).map((t) => (
              <button
                key={t.id}
                className={`tdp-switcher-pill ${t.id === title.id ? 'active' : ''}`}
                onClick={() => onSelectTitle && onSelectTitle(t)}
              >
                {t.title}
              </button>
            ))}
          </div>
        )}

        {/* Hero Content: Title + meta + country flag */}
        <div className="tdp-hero-content">
          <div className="tdp-country-flag">🇺🇸</div>
          <h1 className="tdp-title">
            {availableTitles.length > 0 ? (
              <Link to={`/title/${title.source}/${title.externalId}`}>{title.title}</Link>
            ) : (
              title.title
            )}
          </h1>
          <div className="tdp-meta-bar">
            <span>{title.year || '2024'}</span>
            <span className="tdp-sep">|</span>
            <span>{rawDetails?.adult ? '18+' : '13+'}</span>
            <span className="tdp-sep">|</span>
            <span>{title.runtime || rawDetails?.runtime ? `${rawDetails?.runtime || 120} min` : '2h 0m'}</span>
            <span className="tdp-sep">|</span>
            <span>Language : {(title.language || 'English').charAt(0).toUpperCase() + (title.language || 'English').slice(1)}</span>
          </div>
        </div>
      </div>

      {/* ── 2. MAIN INFO SECTION ──────────────────────────── */}
      <div className="tdp-info-section">
        {/* Left: Poster thumbnail + director + overview + genres */}
        <div className="tdp-info-left">
          <div className="tdp-director-row">
            <img
              src={title.posterPath}
              alt={title.title}
              className="tdp-mini-poster"
            />
            <div className="tdp-director-text">
              <p className="tdp-director-label">Directed by : <strong>{director}</strong></p>
              <p className="tdp-overview">{title.overview || 'An epic cinematic journey that captivates audiences worldwide with stunning visuals and an unforgettable story.'}</p>
              <div className="tdp-genre-pills">
                {genres.map((g) => (
                  <span key={g} className="tdp-genre-pill">{g}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Watch Trailer button */}
          <button
            className="tdp-trailer-btn"
            onClick={() => {
              setActiveVideoKey(null);
              setShowTrailerModal(true);
            }}
          >
            <FiPlay /> Watch Trailer
          </button>
        </div>

        {/* Right: Rating badge */}
        <div className="tdp-rating-badge-wrap">
          <div className="tdp-rating-circle">
            <span className="tdp-rating-number">{rating.toFixed(1)}</span>
          </div>
          <span className="tdp-rating-label">IMDB Score</span>
        </div>
      </div>

      {/* ── 3. POSTERS & MOVIE CLIP SCREENSHOTS GALLERY ─── */}
      <div className="tdp-gallery-section">
        <div className="tdp-gallery-header-bar">
          <button className="tdp-gallery-toggle" onClick={() => setGalleryOpen(!galleryOpen)}>
            POSTERS &amp; CLIP SCREENSHOTS <span className="tdp-toggle-arrow">{galleryOpen ? '▲' : '▼'}</span>
          </button>

          {galleryOpen && (
            <div className="tdp-gallery-tabs" role="tablist" aria-label="Gallery media type">
              <button
                type="button"
                className={`tdp-gal-tab ${galleryTab === 'all' ? 'active' : ''}`}
                onClick={() => setGalleryTab('all')}
              >
                All
              </button>
              <button
                type="button"
                className={`tdp-gal-tab ${galleryTab === 'clips' ? 'active' : ''}`}
                onClick={() => setGalleryTab('clips')}
              >
                Clip Screenshots ({sceneStills.length})
              </button>
              <button
                type="button"
                className={`tdp-gal-tab ${galleryTab === 'posters' ? 'active' : ''}`}
                onClick={() => setGalleryTab('posters')}
              >
                Posters ({posterImages.length})
              </button>
            </div>
          )}
        </div>

        {galleryOpen && (
          <div className="tdp-gallery-body">
            {(galleryTab === 'all' || galleryTab === 'clips') && sceneStills.length > 0 && (
              <div className="tdp-gallery-subsection">
                <h4 className="tdp-gallery-sublabel">Scene Stills &amp; Movie Clip Screenshots</h4>
                <div className="tdp-gallery-grid">
                  {sceneStills.map((item, idx) => (
                    <button
                      key={`still-${idx}`}
                      type="button"
                      className="tdp-gallery-item tdp-gallery-btn"
                      onClick={() => setLightboxItem(item)}
                      title={item.label}
                    >
                      <img src={item.url} alt={item.label} loading="lazy" />
                      {item.isClip && (
                        <span className="tdp-clip-badge">
                          <FiPlay size={10} /> Clip Frame
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(galleryTab === 'all' || galleryTab === 'posters') && posterImages.length > 0 && (
              <div className="tdp-gallery-subsection">
                <h4 className="tdp-gallery-sublabel">Official Posters</h4>
                <div className="tdp-posters-grid">
                  {posterImages.map((poster, idx) => (
                    <button
                      key={`poster-${idx}`}
                      type="button"
                      className="tdp-poster-item tdp-gallery-btn"
                      onClick={() => setLightboxItem(poster)}
                      title={poster.label}
                    >
                      <img src={poster.url} alt={poster.label} loading="lazy" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── 4. FAMOUS QUOTE ───────────────────────────────── */}
      <div className="tdp-quote-section">
        <p className="tdp-quote-text">{quote}</p>
      </div>

      {/* ── 5. FOOTER: Cast + Crew + Streaming ───────────────────── */}
      <div className="tdp-footer-section">
        {/* Backdrop overlay */}
        <div className="tdp-footer-backdrop">
          <img src={title.backdropPath || title.posterPath} alt="" />
          <div className="tdp-footer-overlay" />
        </div>

        <div className="tdp-footer-content">
          {/* Social icons */}
          <div className="tdp-social-row">
            <FaInstagram className="tdp-social-icon" />
            <FaFacebook className="tdp-social-icon" />
            <FaYoutube className="tdp-social-icon" />
          </div>

          {/* Cast & Crew column */}
          <div className="tdp-footer-columns">
            <div className="tdp-cast-column">
              <h3 className="tdp-col-heading">{castHeading}</h3>
              <ul className="tdp-cast-list">
                {cast.length > 0 ? (
                  cast.map((c, i) => (
                    <li key={i}>
                      <strong>{c.name}</strong>
                      {c.character && <span className="tdp-char-role"> as {c.character}</span>}
                    </li>
                  ))
                ) : (
                  <li><strong>Cast information</strong> <span>loading…</span></li>
                )}
              </ul>

              {/* Key Crew Members */}
              {keyCrew.length > 0 && (
                <div className="tdp-crew-box">
                  <div className="tdp-crew-heading">Key Crew</div>
                  <ul className="tdp-crew-list">
                    {keyCrew.map((cr, idx) => (
                      <li key={idx} className="tdp-crew-item">
                        <span className="tdp-crew-label">{cr.role}:</span>{' '}
                        <span className="tdp-crew-names">{cr.names.join(', ')}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Streaming column */}
            <div className="tdp-streaming-column">
              <h3 className="tdp-col-heading">Where To Watch :</h3>
              <div className="tdp-platform-logos">
                {watchOptions.slice(0, 8).map((src, idx) => (
                  <a
                    key={idx}
                    href={src.streamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tdp-platform-logo-card"
                    title={`${src.name} • ${src.type}`}
                  >
                    {src.logoUrl ? (
                      <img src={src.logoUrl} alt={src.name} className="tdp-platform-logo-img" />
                    ) : (
                      <span className="tdp-platform-fallback-glyph">▶</span>
                    )}
                    <div className="tdp-platform-info-wrap">
                      <span className="tdp-platform-name-text">{src.name}</span>
                      <span className={`tdp-platform-badge ${src.type.toLowerCase()}`}>
                        {src.type}
                      </span>
                    </div>
                    <FiExternalLink className="tdp-ext-icon" />
                  </a>
                ))}
              </div>
            </div>

            {/* Poster right side */}
            <div className="tdp-footer-poster">
              <img src={title.posterPath} alt={title.title} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Lightbox Preview Modal ─────────────────────────── */}
      {lightboxItem && (
        <div className="tdp-trailer-backdrop" onClick={() => setLightboxItem(null)}>
          <div className="tdp-lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="tdp-trailer-close"
              onClick={() => setLightboxItem(null)}
              aria-label="Close image preview"
            >
              <FiX />
            </button>
            <img src={lightboxItem.url} alt={lightboxItem.label} className="tdp-lightbox-img" />
            <div className="tdp-lightbox-caption-bar">
              <span>{lightboxItem.label}</span>
              {lightboxItem.videoKey && (
                <button
                  type="button"
                  className="tdp-trailer-btn"
                  onClick={() => {
                    setActiveVideoKey(lightboxItem.videoKey || null);
                    setLightboxItem(null);
                    setShowTrailerModal(true);
                  }}
                >
                  <FiPlay /> Play Clip
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Trailer / Clip Modal ─────────────────────────────── */}
      {showTrailerModal && (
        <div
          className="tdp-trailer-backdrop"
          onClick={() => {
            setShowTrailerModal(false);
            setActiveVideoKey(null);
          }}
        >
          <div className="tdp-trailer-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="tdp-trailer-close"
              onClick={() => {
                setShowTrailerModal(false);
                setActiveVideoKey(null);
              }}
            >
              <FiX />
            </button>
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${effectiveVideoKey}?autoplay=1`}
              title={`${title.title} Trailer`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      )}

      {/* ── Action Toast ──────────────────────────────────── */}
      {actionNotice && (
        <div className="tdp-toast fade-in">{actionNotice}</div>
      )}
    </div>
  );
}
