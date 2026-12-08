import { Link } from 'react-router-dom';
import { FiExternalLink } from 'react-icons/fi';
import './Footer.css';

const CURRENT_YEAR = new Date().getFullYear();

export default function Footer() {
  return (
    <footer className="footer glass" id="main-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <Link to="/" className="footer-logo">
            <img src="/logo.png" alt="Watch Compass" className="footer-logo-img" />
            <span className="logo-text">
              Watch<span className="logo-highlight">Compass</span>
            </span>
          </Link>
          <p className="footer-desc">
            Your cinematic decision maker. Find your next favorite movie, series, or anime in seconds without the endless browsing.
          </p>
        </div>

        <div className="footer-links-group">
          <h4>Navigation</h4>
          <Link to="/">Home</Link>
          <Link to="/compass">Decision Compass</Link>
          <Link to="/finder">Filter Finder</Link>
          <Link to="/search">Universal Search</Link>
        </div>

        <div className="footer-links-group">
          <h4>Library</h4>
          <Link to="/library">My Watchlist</Link>
          <Link to="/login">Sign In</Link>
          <Link to="/register">Create Account</Link>
        </div>

        <div className="footer-links-group">
          <h4>Powered By</h4>
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">
            TMDB API <FiExternalLink />
          </a>
          <a href="https://anilist.co/" target="_blank" rel="noreferrer">
            AniList GraphQL <FiExternalLink />
          </a>
        </div>
      </div>

      <div className="footer-bottom container">
        <p>© {CURRENT_YEAR} Watch Compass. Built for movie and anime lovers.</p>
      </div>
    </footer>
  );
}
