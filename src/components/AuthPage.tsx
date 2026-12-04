import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Scale,
  User,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api';
import { FIREBASE_PROJECT_INFO } from '../lib/firebase';
import { isValidUsername } from '../shared/domain';
import type { AuthAccount } from '../shared/types';
import { NotaryAuthScene3D } from './NotaryAuthScene3D';

interface AuthPageProps {
  onAuthenticated: (account: AuthAccount) => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [providerSetupNeeded, setProviderSetupNeeded] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setErrorMessage(null);
    setProviderSetupNeeded(false);
    setFieldErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setProviderSetupNeeded(false);
    setFieldErrors({});

    const cleanUsername = username.trim();
    const localErrors: Record<string, string> = {};
    if (!cleanUsername) {
      localErrors.username = 'Username wajib diisi.';
    } else if (mode === 'register' && !isValidUsername(cleanUsername)) {
      localErrors.username =
        'Gunakan 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).';
    }
    if (!password) {
      localErrors.password = 'Password wajib diisi.';
    } else if (mode === 'register' && password.length < 6) {
      localErrors.password = 'Password minimal 6 karakter.';
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    try {
      const account =
        mode === 'login'
          ? await api.login({ username: cleanUsername, password })
          : await api.register({ username: cleanUsername, password });
      onAuthenticated(account);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        if (err.code === 'EMAIL_PASSWORD_DISABLED') {
          setProviderSetupNeeded(true);
        }
      } else {
        setErrorMessage('Terjadi gangguan saat memproses permintaan. Coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_INFO.projectId}/authentication/providers`;

  return (
    <div className="min-h-screen bg-[#0B1F2A] text-[#172A3A] grid grid-cols-1 lg:grid-cols-12">
      {/* Interactive 3D Showcase Panel (Full height on desktop, sleek hero on mobile) */}
      <section
        aria-label="Visualisasi 3D Invoice Notaris"
        className="relative lg:col-span-7 h-[320px] sm:h-[360px] lg:h-auto lg:min-h-screen overflow-hidden bg-[#0B1F2A]"
      >
        {/* Dedicated Isolated 3D WebGL Canvas Container */}
        <div className="absolute inset-0">
          <NotaryAuthScene3D />
        </div>

        {/* Subtle edge vignette gradient for crisp title contrast without blocking center 3D subject */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#081720]/70 via-transparent to-[#081720]/85"
        />

        {/* Top-Left Brand Mark */}
        <div className="relative z-10 p-5 sm:p-8 lg:p-10 flex items-center gap-3 pointer-events-none">
          <div className="w-10 h-10 rounded-xl bg-[#12695E] border border-[#E6BF67]/40 flex items-center justify-center shadow-lg">
            <Scale className="w-5 h-5 text-[#F6E2B3]" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-base sm:text-lg font-semibold tracking-tight text-white">
              Invoice Notaris
            </span>
            <span className="block text-[11px] text-[#9DD7CE] tracking-wide">
              Sistem Administrasi &amp; Arsip Resmi
            </span>
          </div>
        </div>

        {/* Bottom Caption (pinned low so center 3D animation stays 100% unobstructed) */}
        <div className="hidden lg:block absolute bottom-10 left-10 right-10 z-10 pointer-events-none max-w-xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight text-balance">
            Kelola Invoice &amp; Kwitansi Kantor Notaris Secara Presisi
          </h1>
          <p className="text-sm text-white/75 leading-relaxed">
            Format dokumen A4 serif formal, pengesahan PDF permanen, dan rekap penagihan otomatis
            dalam satu ruang kerja terisolasi.
          </p>
        </div>
      </section>

      {/* Right Panel: Simple Username & Password Auth Card */}
      <main className="lg:col-span-5 bg-[#F3F6F9] flex flex-col justify-center px-5 py-7 sm:px-10 lg:px-12 rounded-t-[28px] lg:rounded-none -mt-6 lg:mt-0 relative z-20 shadow-[0_-12px_36px_rgba(6,20,28,0.35)] lg:shadow-none">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[400px] mx-auto space-y-6"
        >
          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Pilih masuk atau daftar"
            className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2.5 px-3 rounded-xl text-sm font-medium transition-all ${
                mode === 'login'
                  ? 'bg-white text-[#172A3A] shadow-xs'
                  : 'text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2.5 px-3 rounded-xl text-sm font-medium transition-all ${
                mode === 'register'
                  ? 'bg-white text-[#172A3A] shadow-xs'
                  : 'text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              Daftar
            </button>
          </div>

          {/* Auth Card */}
          <div className="bg-white rounded-[20px] border border-slate-200/90 shadow-xs p-6 sm:p-7 space-y-5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-1"
              >
                <h2 className="text-xl font-semibold tracking-tight text-[#172A3A]">
                  {mode === 'login' ? 'Masuk ke Akun' : 'Buat Akun Baru'}
                </h2>
                <p className="text-sm text-[#172A3A]/65">
                  {mode === 'login'
                    ? 'Masukkan username dan password Anda untuk melanjutkan.'
                    : 'Cukup masukkan username dan password untuk mulai menggunakan aplikasi.'}
                </p>
              </motion.div>
            </AnimatePresence>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-3 text-sm text-[#991B1B] space-y-2"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>

                {providerSetupNeeded && (
                  <div className="pl-7 space-y-1.5 text-xs text-[#7F1D1D]">
                    <p className="font-medium">Aktifkan sekali di Firebase Console:</p>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>Buka halaman Sign-in Method proyek Firebase Anda.</li>
                      <li>Pilih <strong>Email/Password</strong>, aktifkan tombol <strong>Enable</strong>, lalu klik <strong>Save</strong>.</li>
                      <li>Kembali ke sini dan klik <strong>{mode === 'login' ? 'Masuk' : 'Daftar'}</strong> lagi.</li>
                    </ol>
                    <a
                      href={firebaseProvidersUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline text-[#991B1B] hover:text-[#7F1D1D] pt-1"
                    >
                      <span>Buka Firebase Authentication Console</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-username"
                  className="block text-sm font-medium text-[#172A3A]"
                >
                  Username
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: notaris.indramayu"
                    className={`w-full rounded-xl border bg-white pl-10 pr-3.5 py-2.5 text-sm text-[#172A3A] placeholder:text-slate-400 transition-colors ${
                      fieldErrors.username
                        ? 'border-[#991B1B]'
                        : 'border-slate-300 focus:border-[#12695E]'
                    }`}
                  />
                </div>
                {fieldErrors.username && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.username}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium text-[#172A3A]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'Minimal 6 karakter' : 'Masukkan password'}
                    className={`w-full rounded-xl border bg-white pl-10 pr-11 py-2.5 text-sm text-[#172A3A] placeholder:text-slate-400 transition-colors ${
                      fieldErrors.password
                        ? 'border-[#991B1B]'
                        : 'border-slate-300 focus:border-[#12695E]'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-[#172A3A]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#12695E] hover:bg-[#0E544B] active:scale-[0.99] text-white text-sm font-medium transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-xs"
              >
                <span>
                  {submitting
                    ? mode === 'login'
                      ? 'Memverifikasi...'
                      : 'Mendaftarkan...'
                    : mode === 'login'
                      ? 'Masuk'
                      : 'Daftar'}
                </span>
                {!submitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
              </button>
            </form>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
