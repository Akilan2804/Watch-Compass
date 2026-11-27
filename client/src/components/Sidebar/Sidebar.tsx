import { Link, useLocation } from 'react-router-dom';
import {
  FiHome,
  FiTv,
  FiFilm,
  FiCompass,
  FiUsers,
  FiHeart,
  FiPlayCircle,
  FiSettings,
} from 'react-icons/fi';
import { FaApple, FaWindows, FaAndroid } from 'react-icons/fa';
import './Sidebar.css';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  isExternal?: boolean;
}

export default function Sidebar() {
  const location = useLocation();

  const navItems: NavItem[] = [
    { to: '/', label: 'HOME', icon: <FiHome /> },
    { to: '/finder?type=series', label: 'TV SHOWS', icon: <FiTv /> },
    { to: '/finder?type=movie', label: 'MOVIES', icon: <FiFilm /> },
    { to: '/compass', label: 'COMPASS', icon: <FiCompass />, badge: 'HOT' },
    { to: '/library', label: 'SOCIAL', icon: <FiUsers /> },
    { to: '/library', label: 'FAVOURITE', icon: <FiHeart /> },
    { to: '/finder', label: 'TRAILERS', icon: <FiPlayCircle /> },
    { to: '/login', label: 'SETTINGS', icon: <FiSettings /> },
  ];

  const isActive = (item: NavItem) => {
    if (item.to === '/') {
      return location.pathname === '/';
    }
    if (item.to.includes('?')) {
      return location.pathname + location.search === item.to;
    }
    return location.pathname.startsWith(item.to);
  };

  return (
    <aside className="cinematic-sidebar" id="cinematic-sidebar">
      {/* Top Logo Badge */}
      <Link to="/" className="sidebar-brand" id="sidebar-logo" title="Watch Compass">
        <img src="/logo.png" alt="Watch Compass" className="sidebar-logo-img" />
      </Link>

      {/* Main Nav Items */}
      <nav className="sidebar-nav">
        {navItems.map((item, index) => {
          const active = isActive(item);
          return (
            <Link
              key={index}
              to={item.to}
              className={`sidebar-nav-item ${active ? 'active' : ''}`}
              title={item.label}
            >
              <div className="nav-icon-wrapper">
                {item.icon}
                {item.badge && <span className="nav-badge-dot">{item.badge}</span>}
              </div>
              <span className="nav-label">{item.label}</span>
              {active && <span className="active-indicator" />}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Platform Icons & More */}
      <div className="sidebar-footer">
        <div className="platform-icons">
          <span title="Apple TV / iOS" className="platform-glyph"><FaApple /></span>
          <span title="Windows" className="platform-glyph"><FaWindows /></span>
          <span title="Android" className="platform-glyph"><FaAndroid /></span>
        </div>
        <div className="sidebar-more">
          <span>| MORE</span>
        </div>
      </div>
    </aside>
  );
}
