import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowRightCircle,
  FiShare2,
  FiCheck,
  FiCompass,
  FiFilm,
  FiTv,
  FiGlobe,
  FiTrendingUp,
  FiBookmark,
  FiMessageSquare,
} from 'react-icons/fi';
import { FaTelegram, FaFacebookF, FaRedditAlien, FaXTwitter } from 'react-icons/fa6';
import TopBar from '../../components/TopBar/TopBar';
import './Entry.css';

export default function Entry() {
  const navigate = useNavigate();
  const [copiedNotice, setCopiedNotice] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://watch-compass-web.vercel.app';
  const shareTitle = 'Watch Compass — Discover Movies, TV Shows & Anime Across World Cinema';

  const handleNativeOrCopyShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Watch Compass', text: shareTitle, url: shareUrl });
        return;
      }
    } catch {
      // Fallback to clipboard copy if user dismisses native share sheet
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2200);
    } catch {
      setCopiedNotice(false);
    }
  };

  return (
    <div className="entry-page" id="entry-page">
      <div className="entry-topbar-row">
        <TopBar hideSearch />
      </div>

      <main className="entry-main">
        {/* Stylized Cinema Brand Mark */}
        <div className="entry-brand-lockup" aria-label="Watch Compass">
          <div className="entry-logo-mark">
            <span className="entry-corner entry-corner-tl" aria-hidden="true" />
            <span className="entry-corner entry-corner-br" aria-hidden="true" />
            <div className="entry-wordmark">
              <span className="entry-word-watch">WATCH</span>
              <span className="entry-compass-icon" aria-hidden="true">
                <svg viewBox="0 0 36 36" fill="none">
                  <circle cx="18" cy="18" r="15" stroke="url(#wcRingGrad)" strokeWidth="2.2" />
                  <circle cx="18" cy="18" r="10.5" stroke="rgba(255,255,255,0.18)" strokeWidth="1" strokeDasharray="2 2" />
                  <polygon points="18,4.5 21.6,18 18,15.6 14.4,18" fill="#ef4444" />
                  <polygon points="18,31.5 21.6,18 18,20.4 14.4,18" fill="#fde08d" />
                  <circle cx="18" cy="18" r="2.2" fill="#ffffff" />
                  <defs>
                    <linearGradient id="wcRingGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#fde08d" />
                      <stop offset="55%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#ef4444" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
              <span className="entry-word-compass">COMPASS</span>
            </div>
          </div>
          <h1 className="entry-headline">Watch Compass : Your Guide to What to Watch Next</h1>
        </div>

        {/* Full-Width Golden CTA Button */}
        <button
          type="button"
          className="entry-cta-banner"
          id="entry-view-full-site"
          onClick={() => navigate('/finder')}
        >
          <span>View Full Site</span>
          <FiArrowRightCircle className="entry-cta-arrow" />
        </button>

        {/* Sleek Social Share Strip */}
        <section className="entry-share-bar" aria-label="Share Watch Compass">
          <div className="entry-share-left">
            <span className="entry-share-accent" aria-hidden="true" />
            <div className="entry-share-copy">
              <strong>Share Watch Compass</strong>
              <span>to your friends</span>
            </div>
          </div>

          <div className="entry-share-actions">
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="entry-social-btn telegram"
            >
              <FaTelegram /> <span>Share</span>
            </a>
            <a
              href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="entry-social-btn x-post"
            >
              <FaXTwitter /> <span>Post</span>
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="entry-social-btn facebook"
            >
              <FaFacebookF /> <span>Share</span>
            </a>
            <a
              href={`https://reddit.com/submit?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(shareTitle)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="entry-social-btn reddit"
            >
              <FaRedditAlien /> <span>Share</span>
            </a>
            <button
              type="button"
              className="entry-social-circle"
              onClick={handleNativeOrCopyShare}
              title={copiedNotice ? 'Link copied!' : 'Copy or share link'}
              aria-label="Share or copy link"
            >
              {copiedNotice ? <FiCheck /> : <FiShare2 />}
            </button>
          </div>
          {copiedNotice && <span className="entry-copied-pill">Link copied!</span>}
        </section>

        {/* Brief Overview Section */}
        <article className="entry-overview-section">
          <h2 className="entry-overview-heading">Brief overview of Watch Compass website</h2>

          <p>
            <strong className="entry-highlight-name">Watch Compass</strong> is your smart discovery companion for movies, TV shows, and anime across global and Indian cinema. Explore curated recommendations across Kollywood, Bollywood, Tollywood, Mollywood, Sandalwood, Hollywood, Korean, Japanese, and world cinema without endless scrolling.
          </p>

          <p>
            Filter cleanly across major streaming platforms including Netflix, Prime Video, Disney+, Apple TV, Crunchyroll, HBO Max, Paramount+, ZEE5, and SonyLIV. Open any title to inspect cast &amp; crew credits, watch trailers, browse high-resolution official posters alongside real movie clip screenshots, roll the 3D dice for instant random picks, or save titles directly to your personal My List.
          </p>

          <p>
            Need a quick visual tour? Explore the full <strong className="entry-highlight-name">Global Finder</strong> interactive universe, track weekly hits in Trending and upcoming Premieres, or let us know if you want a new title update or spot any issue on the Requests page.
          </p>

          <nav className="entry-quick-links" aria-label="Quick sections">
            <Link to="/finder?type=movie" className="entry-quick-pill"><FiFilm /> Movies</Link>
            <Link to="/finder?type=series" className="entry-quick-pill"><FiTv /> TV Shows</Link>
            <Link to="/finder?type=anime" className="entry-quick-pill"><FiCompass /> Anime</Link>
            <Link to="/search" className="entry-quick-pill"><FiGlobe /> Global Finder</Link>
            <Link to="/trending" className="entry-quick-pill"><FiTrendingUp /> Trending</Link>
            <Link to="/library" className="entry-quick-pill"><FiBookmark /> My List</Link>
            <Link to="/requests" className="entry-quick-pill"><FiMessageSquare /> Requests</Link>
          </nav>
        </article>
      </main>
    </div>
  );
}
