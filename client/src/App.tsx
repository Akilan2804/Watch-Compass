import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { lazy, Suspense, type ReactNode } from 'react';
import { AuthProvider } from './components/AuthProvider';
import { useAuth } from './hooks/useAuth';
import './App.css';

const Compass = lazy(() => import('./pages/Compass/Compass'));
const Finder = lazy(() => import('./pages/Finder/Finder'));
const Search = lazy(() => import('./pages/Search/Search'));
const TitleDetail = lazy(() => import('./pages/TitleDetail/TitleDetail'));
const Library = lazy(() => import('./pages/Library/Library'));
const Premieres = lazy(() => import('./pages/Premieres/Premieres'));
const Trending = lazy(() => import('./pages/Trending/Trending'));
const Requests = lazy(() => import('./pages/Requests/Requests'));
const Entry = lazy(() => import('./pages/Entry/Entry'));
const AuthPage = lazy(() => import('./pages/Auth/Auth'));

function RouteLoader() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      height: '100vh', background: '#0B0B0B',
    }}>
      <img
        src="/logo.png"
        alt="Watch Compass"
        style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          objectFit: 'cover',
          border: '2px solid rgba(196, 154, 108, 0.5)',
        }}
      />
    </div>
  );
}

// ── Route guard: redirect to /login if not authenticated ──
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <RouteLoader />;
  }

  // Not logged in → go to login page
  if (!user) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

// ── Auth route: redirect to / if already logged in ──
function AuthRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <div className="cinematic-app-shell">
      <main className="cinematic-viewport">
        <Suspense fallback={<RouteLoader />}>
          <Routes>
            {/* Public auth routes */}
            <Route path="/login"    element={<AuthRoute><AuthPage initialMode="login" /></AuthRoute>} />
            <Route path="/register" element={<AuthRoute><AuthPage initialMode="register" /></AuthRoute>} />

            {/* Protected app routes */}
            <Route path="/"          element={<ProtectedRoute><Entry /></ProtectedRoute>} />
            <Route path="/home"      element={<ProtectedRoute><Finder /></ProtectedRoute>} />
            <Route path="/finder"    element={<ProtectedRoute><Finder /></ProtectedRoute>} />
            <Route path="/compass"   element={<ProtectedRoute><Compass /></ProtectedRoute>} />
            <Route path="/discover"  element={<ProtectedRoute><Compass /></ProtectedRoute>} />
            <Route path="/trending"  element={<ProtectedRoute><Trending /></ProtectedRoute>} />
            <Route path="/premieres" element={<ProtectedRoute><Premieres /></ProtectedRoute>} />
            <Route path="/search"    element={<ProtectedRoute><Search /></ProtectedRoute>} />
            <Route path="/library"   element={<ProtectedRoute><Library /></ProtectedRoute>} />
            <Route path="/requests"  element={<ProtectedRoute><Requests /></ProtectedRoute>} />
            <Route path="/title/:source/:id" element={<ProtectedRoute><TitleDetail /></ProtectedRoute>} />

            {/* Fallback → login */}
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}
