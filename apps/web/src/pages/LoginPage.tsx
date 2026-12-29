import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/BrandLogo';
import { useAuth } from '@/hooks/useAuth';

interface RolePreset {
  role: string;
  email: string;
}

const DEFAULT_DEV_ROLES: RolePreset[] = [
  { role: 'Owner', email: 'owner@hindustansawmill.in' },
  { role: 'Accountant', email: 'accountant@hindustansawmill.in' },
  { role: 'General Manager', email: 'gm@hindustansawmill.in' },
  { role: 'Sales', email: 'sales@hindustansawmill.in' },
  { role: 'Super Admin', email: 'superadmin@hindustansawmill.in' },
];

export function LoginPage() {
  const { signIn, sendPasswordReset, configured } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const demoEnabled =
    import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true' || import.meta.env.DEV;
  const demoPassword = (import.meta.env.VITE_DEMO_LOGIN_PASSWORD as string | undefined) ?? '';

  const rolePresets = useMemo<RolePreset[]>(() => {
    const raw = import.meta.env.VITE_DEMO_USERS_JSON as string | undefined;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed as RolePreset[];
      } catch {
        // Fallback to default role list below
      }
    }
    return DEFAULT_DEV_ROLES;
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        navigate('/');
      } else {
        await sendPasswordReset(email);
        setNotice('Password reset instructions have been sent to your email.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRoleSelect = async (preset: RolePreset, autoSignIn = false) => {
    setMode('login');
    setError(null);
    setNotice(null);
    setEmail(preset.email);
    if (demoPassword) {
      setPassword(demoPassword);
      if (autoSignIn && configured) {
        setLoading(true);
        try {
          await signIn(preset.email, demoPassword);
          navigate('/');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Authentication failed');
        } finally {
          setLoading(false);
        }
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory p-4">
      <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-8 shadow-sm">
        <BrandLogo className="mb-6" />

        <h1 className="text-xl font-semibold tracking-tight text-charcoal">
          {mode === 'login' ? 'Sign in' : 'Reset your password'}
        </h1>
        <p className="mt-1 text-sm text-stoneMuted">
          {mode === 'login'
            ? 'Authorized personnel only.'
            : 'Enter your registered email address to receive a reset link.'}
        </p>

        {!configured && (
          <div className="mt-4 flex items-start gap-2.5 rounded-md border border-sandstone bg-ivory p-3 text-xs text-charcoal">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-walnut" />
            <div>
              <strong>Supabase not configured:</strong> Set{' '}
              <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{' '}
              <code>.env</code> to enable authentication.
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-crimson/30 bg-crimson/5 p-3 text-xs text-crimson">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-moss/30 bg-moss/10 p-3 text-xs text-moss">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-charcoal">
              Work Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-stoneMuted" />
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-md border border-[var(--color-border)] bg-surface py-2 pl-9 pr-3 text-sm text-charcoal focus:border-walnut focus:outline-none"
              />
            </div>
          </div>

          {mode === 'login' && (
            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-charcoal">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-stoneMuted" />
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-[var(--color-border)] bg-surface py-2 pl-9 pr-3 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !configured}
            className="w-full rounded-md bg-walnut px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-walnut/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Send Reset Link'}
          </button>
        </form>

        {demoEnabled && mode === 'login' && (
          <div className="mt-6 border-t border-[var(--color-border)] pt-4">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <span>Quick Role Login</span>
              {demoPassword && <span className="text-[10px] font-normal text-moss">1-Click Enabled</span>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {rolePresets.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRoleSelect(acc, Boolean(demoPassword))}
                  className={`rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                    email.toLowerCase() === acc.email.toLowerCase()
                      ? 'border-walnut bg-walnut/10 font-semibold text-walnut'
                      : 'border-[var(--color-border)] bg-ivory/50 text-charcoal hover:border-sandstone hover:bg-ivory'
                  }`}
                >
                  <div>{acc.role}</div>
                  <div className="truncate text-[10px] font-normal text-stoneMuted">{acc.email}</div>
                </button>
              ))}
            </div>
            {!demoPassword && (
              <p className="mt-2 text-[10px] text-stoneMuted">
                Set <code>VITE_DEMO_LOGIN_PASSWORD</code> in <code>.env</code> for 1-click sign-in.
              </p>
            )}
          </div>
        )}

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'reset' : 'login');
              setError(null);
              setNotice(null);
            }}
            className="text-xs font-medium text-walnut hover:underline"
          >
            {mode === 'login' ? 'Forgot your password?' : 'Back to sign in'}
          </button>
        </div>
      </div>
    </div>
  );
}
