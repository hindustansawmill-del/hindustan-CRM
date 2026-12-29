import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { apiFetch } from '@/services/api';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  roles: string[];
  loading: boolean;
  rolesLoading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [rolesForUserId, setRolesForUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setRoles([]);
        setRolesForUserId(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const currentUserId = session?.user?.id ?? null;
  const rolesLoading = Boolean(currentUserId && rolesForUserId !== currentUserId);

  useEffect(() => {
    if (!currentUserId) {
      setRoles([]);
      setRolesForUserId(null);
      return;
    }
    let active = true;
    apiFetch<{ data: { roles: string[] } }>('/organization/me')
      .then((res) => {
        if (active) {
          setRoles(res.data?.roles ?? []);
          setRolesForUserId(currentUserId);
        }
      })
      .catch(() => {
        if (active) {
          setRoles([]);
          setRolesForUserId(currentUserId);
        }
      });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  const effectiveRoles = rolesLoading ? [] : roles;

  const signIn = async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const sendPasswordReset = async (email: string) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        roles: effectiveRoles,
        loading,
        rolesLoading,
        configured: isSupabaseConfigured,
        signIn,
        sendPasswordReset,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
