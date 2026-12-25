import React, { useEffect, useState } from 'react';
import { X, Shield, LogOut } from 'lucide-react';
import { api } from '../api';
import type { SafeUser } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode: 'login' | 'signup' | 'profile';
  user: SafeUser | null;
  adminSetupAvailable: boolean;
  onClose: () => void;
  onSuccess: (user: SafeUser) => void;
  onLogout: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode,
  user,
  adminSetupAvailable,
  onClose,
  onSuccess,
  onLogout,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'admin_setup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setPassword('');
      if (initialMode === 'signup') setMode('signup');
      else setMode('login');
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let signedUser: SafeUser;
      if (mode === 'login') {
        signedUser = await api.login({ email, password });
      } else if (mode === 'signup') {
        signedUser = await api.signup({ name, email, password });
      } else {
        signedUser = await api.setupAdmin({ name, email, password });
      }
      onSuccess(signedUser);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account"
    >
      <div className="relative w-full max-w-md rounded-xl border border-[#1E3252] bg-[#0D192E] p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-md p-1.5 text-[#98ABC4] hover:bg-[#13233D] hover:text-[#F4F7FB] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {user && initialMode === 'profile' ? (
          <div>
            <h2 className="font-display text-xl font-bold text-[#F4F7FB]">Your Profile</h2>
            <p className="mt-1 text-sm text-[#98ABC4]">Signed in to Krikbuzz Live</p>

            <div className="mt-6 space-y-3 border-t border-[#1E3252] pt-5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#98ABC4]">Name</span>
                <span className="font-medium text-[#F4F7FB]">{user.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98ABC4]">Email</span>
                <span className="font-medium text-[#F4F7FB]">{user.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98ABC4]">Role</span>
                <span className="font-medium capitalize text-[#00E676]">{user.role}</span>
              </div>
            </div>

            {user.role === 'admin' && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#1E3252] bg-[#13233D] p-3 text-xs text-[#C7D4E5]">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#00E676]" />
                <span>Admin simulator controls are enabled on the live match dashboard.</span>
              </div>
            )}

            <button
              type="button"
              onClick={async () => {
                await onLogout();
                onClose();
              }}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-md border border-[#1E3252] bg-[#13233D] px-4 py-2.5 text-sm font-medium text-[#F4F7FB] hover:border-[#FF4D6A] hover:text-[#FF4D6A] transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        ) : (
          <div>
            <h2 className="font-display text-xl font-bold text-[#F4F7FB]">
              {mode === 'login' ? 'Sign in to Krikbuzz Live' : mode === 'signup' ? 'Create Fan Account' : 'Claim First Admin Account'}
            </h2>
            <p className="mt-1 text-sm text-[#98ABC4]">
              {mode === 'login'
                ? 'Join predictions, fan chat, and compete on the live leaderboard.'
                : mode === 'signup'
                  ? 'Register to predict upcoming overs and chat with fellow fans.'
                  : 'Set up the one-time administrator account for match simulator controls.'}
            </p>

            <div className="mt-5 flex items-center gap-1 rounded-lg bg-[#07101F] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'signup' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
                }`}
              >
                Sign Up
              </button>
              {adminSetupAvailable && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin_setup');
                    setError(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'admin_setup' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode !== 'login' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#C7D4E5]">
                    Display Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Cricket Fan"
                    className="mt-1.5 w-full rounded-md border border-[#1E3252] bg-[#07101F] px-3 py-2.5 text-sm text-[#F4F7FB] placeholder-[#5B708E] focus:border-[#00E676] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#C7D4E5]">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@example.com"
                  className="mt-1.5 w-full rounded-md border border-[#1E3252] bg-[#07101F] px-3 py-2.5 text-sm text-[#F4F7FB] placeholder-[#5B708E] focus:border-[#00E676] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#C7D4E5]">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Enter password' : 'At least 6 characters'}
                  className="mt-1.5 w-full rounded-md border border-[#1E3252] bg-[#07101F] px-3 py-2.5 text-sm text-[#F4F7FB] placeholder-[#5B708E] focus:border-[#00E676] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#00E676] px-4 py-2.5 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Create Admin Account'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
