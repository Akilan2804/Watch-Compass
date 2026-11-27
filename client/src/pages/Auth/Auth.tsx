import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FiLock, FiMail, FiUser, FiEye, FiEyeOff } from 'react-icons/fi';
import { useAuth } from '../../hooks/useAuth';
import './Auth.css';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
}

const BG = '/auth-bg.jpg';

export default function AuthPage({ initialMode }: AuthPageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, register, user } = useAuth();

  const isRegisterRoute = initialMode === 'register' || location.pathname === '/register';
  const [isRegister, setIsRegister] = useState(isRegisterRoute);

  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  if (user) { navigate('/finder'); }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isRegister) {
        if (!name.trim()) throw new Error('Please enter your name');
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      navigate('/finder');
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setEmail('cinephile@watchcompass.com');
    setPassword('Compass123!');
    setIsRegister(false);
  };

  const switchMode = (toRegister: boolean) => {
    setIsRegister(toRegister);
    setError('');
  };

  return (
    <div className="auth-root">
      {/* ── Cinematic background ── */}
      <div
        className="auth-bg-layer"
        style={{ backgroundImage: `url(${BG})` }}
      />
      <div className="auth-bg-overlay" />

      {/* ── Floating brand watermark ── */}
      <div className="auth-brand-corner" onClick={() => navigate('/')}>
        <img src="/logo.png" alt="Watch Compass" className="auth-brand-logo-img" />
        <span className="auth-brand-name">Watch Compass</span>
      </div>

      {/* ── Main card ── */}
      <div className="auth-stage">
        <div className="auth-card">

          {/* Card glow ring */}
          <div className="auth-card-glow" />

          {/* Heading */}
          <div className="auth-header">
            <h1 className="auth-title">
              {isRegister ? 'Create Account' : 'Welcome Back'}
            </h1>
            <p className="auth-subtitle">
              {isRegister
                ? 'Track every title. Never lose your watchlist.'
                : 'Your watchlist is waiting for you.'}
            </p>
          </div>

          {/* Tab switcher */}
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${!isRegister ? 'active' : ''}`}
              onClick={() => switchMode(false)}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-tab ${isRegister ? 'active' : ''}`}
              onClick={() => switchMode(true)}
            >
              Sign Up
            </button>
            <span className="auth-tab-indicator" style={{ transform: isRegister ? 'translateX(100%)' : 'translateX(0)' }} />
          </div>

          {/* Error */}
          {error && (
            <div className="auth-error">
              <span>⚠</span> {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            {isRegister && (
              <div className="auth-field">
                <label>Full Name</label>
                <div className="auth-input-wrap">
                  <FiUser className="auth-input-icon" />
                  <input
                    type="text"
                    placeholder="Your Name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label>Email Address</label>
              <div className="auth-input-wrap">
                <FiMail className="auth-input-icon" />
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label>Password</label>
              <div className="auth-input-wrap">
                <FiLock className="auth-input-icon" />
                <input
                  type={showPw ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  required
                />
                <button
                  type="button"
                  className="auth-pw-toggle"
                  onClick={() => setShowPw(v => !v)}
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={loading}
            >
              {loading ? (
                <span className="auth-spinner" />
              ) : (
                <>
                  {isRegister ? 'Create Account' : 'Sign In'}
                  <span className="auth-submit-arrow">→</span>
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="auth-divider">
            <span />
            <small>or</small>
            <span />
          </div>

          {/* Demo account */}
          <button type="button" className="auth-demo-btn" onClick={fillDemo}>
            🎬 Try Demo Account
          </button>

          {/* Footer switch */}
          <p className="auth-switch-text">
            {isRegister ? 'Already have an account? ' : "Don't have an account? "}
            <button type="button" onClick={() => switchMode(!isRegister)}>
              {isRegister ? 'Sign In' : 'Sign Up'}
            </button>
          </p>
        </div>

        {/* Side tagline (desktop only) */}
        <div className="auth-side-copy">
          <h2>Discover your next<br />obsession.</h2>
          <p>Movies, TV shows &amp; anime — all filtered<br />exactly the way you like them.</p>
          <div className="auth-side-badges">
            <span>🎬 Movies</span>
            <span>📺 TV Shows</span>
            <span>⚡ Anime</span>
          </div>
        </div>
      </div>
    </div>
  );
}
