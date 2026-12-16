import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { authAPI, setStoredAuthToken, clearStoredAuthToken } from '../services/api';
import { syncUserLibrary } from './useMyList';
import type { User } from '../types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authAPI.getMe()
      .then((res) => {
        setUser(res.data.user);
        syncUserLibrary(res.data.user);
      })
      .catch((err) => {
        if (err?.response?.status === 401) {
          clearStoredAuthToken();
        }
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await authAPI.login({ email: normalizedEmail, password });
    if (res.data?.token) {
      setStoredAuthToken(res.data.token);
    }
    setUser(res.data.user);
    syncUserLibrary(res.data.user);
  };

  const register = async (name: string, email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await authAPI.register({ name: name.trim(), email: normalizedEmail, password });
    if (res.data?.token) {
      setStoredAuthToken(res.data.token);
    }
    setUser(res.data.user);
    syncUserLibrary(res.data.user);
  };

  const logout = async () => {
    try {
      await authAPI.logout();
    } catch {
      // Clear client session state even if network call fails
    } finally {
      clearStoredAuthToken();
      try {
        localStorage.removeItem('wc_my_list');
        sessionStorage.removeItem('wc_last_random_pick');
      } catch {}
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
