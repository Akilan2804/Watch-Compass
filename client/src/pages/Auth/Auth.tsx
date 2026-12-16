import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FiLock, FiMail, FiUser, FiEye, FiEyeOff } from 'react-icons/fi';
import { useAuth } from '../../hooks/useAuth';
import './Auth.css';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
}

const BG = '/auth-bg.jpg';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthPage({ initialMode }: AuthPageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, register, user } = useAuth();

  const isRegisterRoute = initialMode === 'register' || location.pathname === '/register';
  const [isRegister, setIsRegister] = useState(isRegisterRoute);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [reConfirmPassword, setReConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [showReConfirmPw, setShowReConfirmPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (isRegister && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (isRegister) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Confirm Password does not match Password.');
        return;
      }
      if (reConfirmPassword !== confirmPassword || reConfirmPassword !== password) {
        setError('Re-confirm Password does not match Password.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isRegister) {
        await register(trimmedName, normalizedEmail, password);
      } else {
        await login(normalizedEmail, password);
      }
      navigate('/', { replace: true });
    } catch (err: any) {
      if (!err?.response) {
        setError('Unable to reach the Watch Compass server. Please wait a moment and try again.');
      } else {
        setError(err.response?.data?.message || err.message || 'Authentication failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (toRegister: boolean) => {
    setIsRegister(toRegister);
    setConfirmPassword('');
    setReConfirmPassword('');
    setError('');
  };

  const passwordFields = isRegister
    ? [
        {
          id: 'auth-password',
          label: 'Password',
          placeholder: 'Create password (min 6 characters)',
          value: password,
          onChange: setPassword,
          visible: showPw,
          toggle: () => setShowPw((v) => !v),
          autoComplete: 'new-password',
        },
        {
          id: 'auth-confirm-password',
          label: 'Confirm Password',
          placeholder: 'Confirm password',
          value: confirmPassword,
          onChange: setConfirmPassword,
          visible: showConfirmPw,
          toggle: () => setShowConfirmPw((v) => !v),
          autoComplete: 'new-password',
        },
        {
          id: 'auth-reconfirm-password',
          label: 'Re-confirm Password',
          placeholder: 'Re-confirm password',
          value: reConfirmPassword,
          onChange: setReConfirmPassword,
          visible: showReConfirmPw,
          toggle: () => setShowReConfirmPw((v) => !v),
          autoComplete: 'new-password',
        },
      ]
    : [
        {
          id: 'auth-password',
          label: 'Password',
          placeholder: 'Enter your password',
          value: password,
          onChange: setPassword,
          visible: showPw,
          toggle: () => setShowPw((v) => !v),
          autoComplete: 'current-password',
        },
      ];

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
            <div className="auth-error" role="alert">
              <span>⚠</span> {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            {isRegister && (
              <div className="auth-field">
                <label htmlFor="auth-full-name">Full Name</label>
                <div className="auth-input-wrap">
                  <FiUser className="auth-input-icon" />
                  <input
                    id="auth-full-name"
                    type="text"
                    placeholder="Your Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">Email Address</label>
              <div className="auth-input-wrap">
                <FiMail className="auth-input-icon" />
                <input
                  id="auth-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
              </div>
            </div>

            {passwordFields.map((field) => (
              <div className="auth-field" key={field.id}>
                <label htmlFor={field.id}>{field.label}</label>
                <div className="auth-input-wrap">
                  <FiLock className="auth-input-icon" />
                  <input
                    id={field.id}
                    type={field.visible ? 'text' : 'password'}
                    placeholder={field.placeholder}
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    autoComplete={field.autoComplete}
                    required
                  />
                  <button
                    type="button"
                    className="auth-pw-toggle"
                    onClick={field.toggle}
                    tabIndex={-1}
                    aria-label={field.visible ? `Hide ${field.label}` : `Show ${field.label}`}
                  >
                    {field.visible ? <FiEyeOff /> : <FiEye />}
                  </button>
                </div>
              </div>
            ))}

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
