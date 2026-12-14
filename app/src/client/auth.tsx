import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@cp/shared";
import { api, ApiError } from "./api";

const USER_KEY = "cp-user";

interface AuthState {
  user: User | null;
  loading: boolean;
  logout: () => Promise<void>;
  setUser: (u: User | null) => void;
}

const AuthContext = createContext<AuthState>({ user: null, loading: true, logout: async () => {}, setUser: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then((r) => {
        setUser(r.user);
        if (r.user) localStorage.setItem(USER_KEY, JSON.stringify(r.user));
        else localStorage.removeItem(USER_KEY);
      })
      .catch((err) => {
        // Offline: keep the last signed-in user so cached decks stay reachable (E4-7).
        // An HTTP error means the server answered, so don't trust the cached user then.
        const cached = err instanceof ApiError ? null : localStorage.getItem(USER_KEY);
        setUser(cached ? (JSON.parse(cached) as User) : null);
      })
      .finally(() => setLoading(false));
  }, []);

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const setAndRemember = useCallback((u: User | null) => {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
    setUser(u);
  }, []);

  return <AuthContext.Provider value={{ user, loading, logout, setUser: setAndRemember }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
