import { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FiSearch, FiLogOut, FiBookmark, FiX, FiArrowRight } from 'react-icons/fi';
import { useAuth } from '../../hooks/useAuth';
import './TopBar.css';

interface TopBarProps {
  hideSearch?: boolean;
}

export default function TopBar({ hideSearch = false }: TopBarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [userDropdown, setUserDropdown] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchOverlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserDropdown(false);
      }
      if (searchOverlayRef.current && !searchOverlayRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Auto-focus input when search opens
  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [searchOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}&autoOpen=true`);
      setSearchOpen(false);
      setSearchQuery('');
    }
  };

  return (
    <>
      {/* Search Overlay — full-screen backdrop */}
      {!hideSearch && searchOpen && (
        <div className="search-overlay-backdrop" onClick={() => { setSearchOpen(false); setSearchQuery(''); }} />
      )}

      <header className="cinematic-topbar" id="cinematic-topbar">
        <div className="topbar-right">

          {/* SIMKL-style Search Icon Button */}
          {!hideSearch && (
            <div className={`topbar-search-container ${searchOpen ? 'open' : ''}`} ref={searchOverlayRef}>
              {/* Icon trigger */}
              <button
                className="topbar-search-icon-btn"
                onClick={() => setSearchOpen(!searchOpen)}
                title="Search"
                id="topbar-search-btn"
              >
                {searchOpen ? <FiX /> : <FiSearch />}
              </button>

              {/* Expanded search panel */}
              {searchOpen && (
                <div className="topbar-search-panel">
                  <form onSubmit={handleSearchSubmit} className="topbar-search-form">
                    <FiSearch className="search-panel-icon" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      placeholder="Search movies, shows, anime..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="topbar-search-panel-input"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        className="search-panel-clear"
                        onClick={() => setSearchQuery('')}
                      >
                        <FiX />
                      </button>
                    )}
                    <button type="submit" className="search-panel-go" disabled={!searchQuery.trim()}>
                      <FiArrowRight />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* User Auth / Login */}
          <div className="user-auth-box" ref={userMenuRef}>
            {user ? (
              <div className="user-profile-trigger">
                <button
                  className="user-pill-btn"
                  onClick={() => setUserDropdown(!userDropdown)}
                >
                  <div className="avatar-circle">
                    {user.avatar ? (
                      <img src={user.avatar} alt={user.name} />
                    ) : (
                      <span>{user.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <span className="user-name-label">{user.name.split(' ')[0]}</span>
                </button>

                {userDropdown && (
                  <div className="user-dropdown-panel fade-in">
                    <div className="dropdown-user-header">
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                    </div>
                    <div className="dropdown-sep" />
                    <Link
                      to="/library"
                      className="dropdown-link"
                      onClick={() => setUserDropdown(false)}
                    >
                      <FiBookmark /> My Library
                    </Link>
                    <button className="dropdown-link logout" onClick={logout}>
                      <FiLogOut /> Log out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="topbar-login-btn">
                LOGIN
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
