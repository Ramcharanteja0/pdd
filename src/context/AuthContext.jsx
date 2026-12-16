import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);
const STORAGE_KEY = 'crowdiq_auth_user';
const LEGACY_USERS_KEY = 'crowdiq_offline_users_v1';

function findLegacyUser(email, password) {
  try {
    const users = JSON.parse(localStorage.getItem(LEGACY_USERS_KEY) || '[]');
    return users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase() && u.password === password,
    ) || null;
  } catch {
    return null;
  }
}

function readCachedUser() {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function persist(user) {
  if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  else localStorage.removeItem(STORAGE_KEY);
}

function buildUserObj(supaUser) {
  const meta = supaUser.user_metadata || {};
  return {
    id: supaUser.id,
    email: supaUser.email,
    name: meta.name || supaUser.email?.split('@')[0] || 'Event Organizer',
    org: meta.org || 'Evenbuzz Operations',
    role: meta.role || 'Event Organizer',
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readCachedUser);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      if (session?.user) {
        const next = buildUserObj(session.user);
        setUser(next);
        persist(next);
      } else {
        setUser(null);
        persist(null);
      }
    }).catch(() => {});

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        const next = buildUserObj(session.user);
        setUser(next);
        persist(next);
      } else {
        setUser(null);
        persist(null);
      }
    });

    return () => {
      active = false;
      subscription?.unsubscribe?.();
    };
  }, []);

  const register = async ({ name, email, password, org, role }) => {
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name, org, role } },
      });
      if (error) throw new Error(error.message);
      // With email confirmation enabled there is no session yet: the caller
      // shows the "check your inbox" state instead of signing the user in.
      if (data?.session?.user) {
        const next = buildUserObj(data.session.user);
        setUser(next);
        persist(next);
      }
      return data?.session ? data.user : null;
    } finally {
      setLoading(false);
    }
  };

  const login = async ({ email, password }) => {
    setLoading(true);
    try {
      const normalizedEmail = email.trim();
      let { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
      if (error?.message?.toLowerCase().includes('invalid login credentials')) {
        const legacy = findLegacyUser(normalizedEmail, password);
        if (legacy) {
          const migrated = await supabase.auth.signUp({
            email: legacy.email,
            password,
            options: { data: legacy.user_metadata || {} },
          });
          if (!migrated.error) {
            ({ data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password }));
          }
        }
      }
      if (error) throw new Error(error.message);
      if (!data?.user) throw new Error('Invalid login credentials');
      const next = buildUserObj(data.user);
      setUser(next);
      persist(next);
      return data.user;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      persist(null);
    }
    setUser(null);
    persist(null);
  };

  const resetPassword = async (email) => {
    setLoading(true);
    try {
      const origin = window.location.origin;
      const envRedirectUrl = import.meta.env.VITE_PASSWORD_RESET_REDIRECT_URL;
      const redirectBase = envRedirectUrl?.trim() || origin;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${redirectBase}/reset-password`,
      });
      if (error) throw new Error(error.message);
      return { method: 'email' };
    } finally {
      setLoading(false);
    }
  };

  const verifyResetToken = (email, token) => {
    try {
      const store = JSON.parse(localStorage.getItem('evenbuzz_reset_tokens') || '{}');
      const entry = store[email];
      if (!entry) return false;
      if (Date.now() > entry.expires) return false;
      return entry.token === token;
    } catch {
      return false;
    }
  };

  const updatePasswordWithToken = (email, token, newPassword) => {
    if (!verifyResetToken(email, token)) throw new Error('Invalid or expired reset token.');
    // Update local user record password
    const USERS_KEY = 'crowdiq_local_users';
    try {
      const users = JSON.parse(localStorage.getItem(USERS_KEY) || '{}');
      if (users[email]) {
        users[email].password = newPassword;
        localStorage.setItem(USERS_KEY, JSON.stringify(users));
      }
    } catch { /* no local users store, that's fine */ }
    // Clear token
    try {
      const store = JSON.parse(localStorage.getItem('evenbuzz_reset_tokens') || '{}');
      delete store[email];
      localStorage.setItem('evenbuzz_reset_tokens', JSON.stringify(store));
    } catch { /* ignore */ }
  };

  return (
  <AuthContext.Provider value={{ user, loading, login, register, logout, resetPassword, verifyResetToken, updatePasswordWithToken, isAuth: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
