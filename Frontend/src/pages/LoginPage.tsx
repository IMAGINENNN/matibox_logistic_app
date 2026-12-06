import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGlassTheme } from '../context/ThemeContext';
import { MatiboxLogo } from '../components/MatiboxLogo';
import { Button } from '../components/ui/Button';
import { Lock, Mail, AlertCircle, Sun, Moon, Eye, EyeOff, ArrowRight } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { theme, toggleTheme } = useGlassTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      next.email = 'Enter your work email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      next.email = 'Enter a valid email address (for example, name@matibox.no).';
    }
    if (!password) {
      next.password = 'Enter your password.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      const msg = err?.message || '';
      if (!msg || msg === 'Failed to fetch' || msg.includes('NetworkError')) {
        setError('Unable to reach the MATiBOX dispatch server. Check your connection and try again.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] relative flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Top Right Theme Switcher */}
      <div className="fixed top-4 right-4 z-30">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="btn-secondary px-3.5 py-2 min-h-[40px] rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-[var(--status-warning-text)]" aria-hidden="true" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-[var(--accent-primary-text)]" aria-hidden="true" />
              <span>Dark</span>
            </>
          )}
        </button>
      </div>

      {/* Centered Operational Login Card */}
      <main className="w-full max-w-[440px] surface-card rounded-2xl p-6 sm:p-8 space-y-6 animate-enter">
        <div className="space-y-4 pb-5 border-b border-[var(--border-subtle)]">
          <MatiboxLogo
            size="lg"
            subtitle="Kindergarten & School Meal Logistics"
            badge="Portal"
          />
          <div className="space-y-1">
            <h1
              className="font-bold tracking-[-0.015em] leading-tight"
              style={{ fontSize: 'var(--font-size-display)', color: 'var(--text-heading)' }}
            >
              Sign in to MATiBOX
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Sign in with your dispatcher or driver account to manage daily deliveries and routes.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] text-sm font-medium leading-snug"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Email address
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                className="input-field w-full pl-10 pr-4 py-2.5 rounded-xl text-base min-h-[46px]"
                placeholder="name@matibox.no"
              />
            </div>
            {fieldErrors.email && (
              <p
                id="login-email-error"
                role="alert"
                className="text-xs font-medium text-[var(--status-danger-text)]"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                className="input-field w-full pl-10 pr-12 py-2.5 rounded-xl text-base min-h-[46px]"
                placeholder="Enter your password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide characters' : 'Reveal characters'}
                aria-pressed={showPassword}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-hover)] transition cursor-pointer"
                style={{ color: 'var(--text-body-color)' }}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <p
                id="login-password-error"
                role="alert"
                className="text-xs font-medium text-[var(--status-danger-text)]"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            className="mt-2"
          >
            <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
            {!submitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
          </Button>
        </form>
      </main>
    </div>
  );
};
