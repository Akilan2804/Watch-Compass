import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { FiSearch, FiMenu, FiX, FiUser, FiLogOut, FiCompass, FiBookmark, FiHome, FiGrid } from 'react-icons/fi';
import { useAuth } from '../../hooks/useAuth';
import './Navbar.css';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [openMobilePath, setOpenMobilePath] = useState<string | null>(null);
  const mobileMenuOpen = openMobilePath === location.pathname;
  const setMobileMenuOpen = (open: boolean) => setOpenMobilePath(open ? location.pathname : null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery('');
    }
  };

  const navLinks = [
    { to: '/', label: 'Home', icon: <FiHome /> },
    { to: '/compass', label: 'Decision Compass', icon: <FiCompass /> },
    { to: '/finder', label: 'Finder', icon: <FiGrid /> },
    { to: '/search', label: 'Search', icon: <FiSearch /> },
  ];

  return (
    <nav className="navbar glass" id="main-navbar">
      <div className="navbar-inner container">
        {/* Logo */}
        <Link to="/" className="navbar-logo" id="nav-logo">
          <img src="/logo.png" alt="Watch Compass" className="navbar-logo-img" />
          <span className="logo-text">Watch<span className="logo-highlight">Compass</span></span>
        </Link>

        {/* Desktop Nav Links */}
        <div className="navbar-links">
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`nav-link ${location.pathname === link.to ? 'active' : ''}`}
            >
              {link.icon}
              <span>{link.label}</span>
            </Link>
          ))}
        </div>

        {/* Search Bar */}
        <form className="navbar-search" onSubmit={handleSearch} id="nav-search">
          <FiSearch className="search-icon" />
          <input
            type="text"
            placeholder="Search movies, series, anime..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="search-input"
            id="search-input"
          />
        </form>

        {/* Right Section */}
        <div className="navbar-right">
          {user ? (
            <>
              <Link to="/library" className="btn-icon nav-library-btn" title="My Library" id="nav-library">
                <FiBookmark />
              </Link>
              <div className="user-menu-wrapper" ref={userMenuRef}>
                <button
                  className="user-avatar-btn"
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  id="nav-user-menu"
                >
                  <div className="user-avatar">
                    {user.avatar ? (
                      <img src={user.avatar} alt={user.name} />
                    ) : (
                      <span>{user.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                </button>
                {userMenuOpen && (
                  <div className="user-dropdown fade-in">
                    <div className="dropdown-header">
                      <p className="dropdown-name">{user.name}</p>
                      <p className="dropdown-email">{user.email}</p>
                    </div>
                    <div className="dropdown-divider" />
                    <Link to="/profile" className="dropdown-item" onClick={() => setUserMenuOpen(false)}>
                      <FiUser /> Profile
                    </Link>
                    <Link to="/library" className="dropdown-item" onClick={() => setUserMenuOpen(false)}>
                      <FiBookmark /> My Library
                    </Link>
                    <div className="dropdown-divider" />
                    <button className="dropdown-item dropdown-logout" onClick={logout}>
                      <FiLogOut /> Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="auth-buttons">
              <Link to="/login" className="btn btn-ghost" id="nav-login">Log in</Link>
              <Link to="/register" className="btn btn-primary" id="nav-register">Sign up</Link>
            </div>
          )}

          {/* Mobile menu toggle */}
          <button
            className="btn-icon mobile-menu-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            id="nav-mobile-toggle"
          >
            {mobileMenuOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="mobile-menu glass fade-in">
          <form className="mobile-search" onSubmit={handleSearch}>
            <FiSearch className="search-icon" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
          </form>
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`mobile-nav-link ${location.pathname === link.to ? 'active' : ''}`}
            >
              {link.icon} {link.label}
            </Link>
          ))}
          {!user && (
            <div className="mobile-auth">
              <Link to="/login" className="btn btn-secondary" style={{ flex: 1 }}>Log in</Link>
              <Link to="/register" className="btn btn-primary" style={{ flex: 1 }}>Sign up</Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
