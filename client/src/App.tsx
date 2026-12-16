import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import type { ReactNode } from 'react';
import Compass from './pages/Compass/Compass';
import Finder from './pages/Finder/Finder';
import Search from './pages/Search/Search';
import TitleDetail from './pages/TitleDetail/TitleDetail';
import Library from './pages/Library/Library';
import Premieres from './pages/Premieres/Premieres';
import Trending from './pages/Trending/Trending';
import Requests from './pages/Requests/Requests';
import Entry from './pages/Entry/Entry';
import AuthPage from './pages/Auth/Auth';
import './App.css';

// ── Route guard: redirect to /login if not authenticated ──
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  // While checking session, show nothing (avoids flash)
  if (loading) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', background: '#0B0B0B',
      }}>
        <img
          src="/logo.png"
          alt="Watch Compass"
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            objectFit: 'cover',
            border: '2px solid rgba(196, 154, 108, 0.5)',
          }}
        />
      </div>
    );
  }

  // Not logged in → go to login page
  if (!user) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

// ── Auth route: redirect to /finder if already logged in ──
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
