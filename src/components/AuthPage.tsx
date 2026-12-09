import React, { Suspense, lazy, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LockKeyhole,
  Scale,
  User,
  UserRound,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api';
import { FIREBASE_PROJECT_INFO } from '../lib/firebase';
import { isValidUsername } from '../shared/domain';
import type { AuthAccount } from '../shared/types';
import { MobileCinematicBackdrop } from './MobileCinematicBackdrop';
import { NotaryAuthScene3D } from './NotaryAuthScene3D';

const LazyMobileNotaryHero3D = lazy(() =>
  import('./MobileNotaryHero3D').then((m) => ({ default: m.MobileNotaryHero3D })),
);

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
  const [heroWebGLReady, setHeroWebGLReady] = useState(true);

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
    <>
      {/* =====================================================================
          MOBILE & TABLET PORTRAIT EXPERIENCE (< 1024px)
          Premium Cinematic Glassmorphism Legal-Tech Workspace
         ===================================================================== */}
      <div className="lg:hidden relative min-h-[100dvh] w-full overflow-x-hidden bg-[#031218] text-[#F5F8FA] flex flex-col justify-center">
        <MobileCinematicBackdrop showStaticHeroFallback={!heroWebGLReady} />

        <div className="relative z-10 w-full flex flex-col items-center pt-[max(env(safe-area-inset-top),10px)] pb-[max(env(safe-area-inset-bottom),12px)]">
          {/* Top Centered Brand Identity */}
          <motion.header
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="px-5 flex flex-col items-center text-center shrink-0"
          >
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-[13px] sm:rounded-[15px] bg-gradient-to-br from-[#0F7668] via-[#0A5A50] to-[#064E46] border border-[#6EE7D2]/35 shadow-[0_8px_22px_rgba(6,78,70,0.65),inset_0_1px_0_rgba(255,255,255,0.22)] flex items-center justify-center">
              <Scale className="w-5 h-5 sm:w-6 sm:h-6 text-[#F5F8FA]" aria-hidden="true" />
            </div>

            <div className="mt-1.5 sm:mt-2 flex flex-col items-center">
              <h1 className="font-display text-[26px] sm:text-[32px] font-bold leading-none tracking-tight text-[#F5F8FA]">
                Notara
              </h1>
              <span
                aria-hidden="true"
                className="mt-1 block w-20 sm:w-24 h-[1.5px] bg-gradient-to-r from-transparent via-[#D6B77A]/85 to-transparent"
              />
            </div>

            <div className="mt-1 flex items-center gap-2">
              <span aria-hidden="true" className="w-4 sm:w-5 h-px bg-[#78929C]/45" />
              <p className="text-[12px] sm:text-[13.5px] font-medium tracking-wide text-[#A8C0C7]">
                Workspace Digital Notaris
              </p>
              <span aria-hidden="true" className="w-4 sm:w-5 h-px bg-[#78929C]/45" />
            </div>
          </motion.header>

          {/* Integrated 3D Legal-Tech Hero Illustration (compact adaptive height so card fits above the fold) */}
          <section
            aria-label="Ilustrasi 3D Workspace Digital Notaris"
            className="relative w-full h-[clamp(122px,20dvh,225px)] mt-1 shrink-0 pointer-events-none"
          >
            {heroWebGLReady && (
              <Suspense fallback={null}>
                <LazyMobileNotaryHero3D onWebGLUnavailable={() => setHeroWebGLReady(false)} />
              </Suspense>
            )}
          </section>

          {/* Single Dark Glassmorphism Authentication Card */}
          <motion.main
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="-mt-2.5 sm:-mt-3 w-[calc(100%-32px)] sm:w-[calc(100%-40px)] max-w-[420px] mx-auto rounded-[24px] sm:rounded-[26px] bg-[rgba(12,39,48,0.65)] backdrop-blur-[22px] border border-white/[0.16] shadow-[0_24px_56px_-12px_rgba(3,18,24,0.88),inset_0_1px_0_rgba(255,255,255,0.22),0_0_24px_-6px_rgba(25,184,154,0.16)] p-4 sm:p-6 shrink-0"
          >
            {/* Segmented Control: Masuk & Daftar */}
            <div
              role="tablist"
              aria-label="Pilih mode autentikasi"
              className="grid grid-cols-2 p-1 h-[42px] sm:h-[46px] rounded-[14px] bg-[#031218]/48 border border-white/[0.12] relative"
            >
              {(['login', 'register'] as const).map((tabMode) => {
                const active = mode === tabMode;
                return (
                  <button
                    key={tabMode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchMode(tabMode)}
                    className={`relative z-10 flex items-center justify-center rounded-[10px] text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                      active ? 'text-[#F5F8FA]' : 'text-[#A8C0C7] hover:text-[#F5F8FA]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mobile-auth-tab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        aria-hidden="true"
                        className="absolute inset-0 -z-10 rounded-[10px] bg-gradient-to-r from-[#19B89A]/85 via-[#12695E] to-[#087F70] border border-[#6EE7D2]/30 shadow-[0_4px_14px_rgba(18,105,94,0.45)]"
                      />
                    )}
                    <span>{tabMode === 'login' ? 'Masuk' : 'Daftar'}</span>
                  </button>
                );
              })}
            </div>

            {/* Form Title (concise, no long helper text) */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={mode}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="mt-3.5 sm:mt-4 text-[21px] sm:text-[25px] font-semibold tracking-tight text-[#F5F8FA]"
              >
                {mode === 'login' ? 'Masuk ke Akun' : 'Buat Akun Baru'}
              </motion.h2>
            </AnimatePresence>

            {/* Error Alert */}
            {errorMessage && (
              <div
                role="alert"
                className="mt-3 rounded-xl bg-[#991B1B]/20 border border-[#E06C75]/45 px-3 py-2 text-xs sm:text-sm text-[#FCA5A5] space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FCA5A5]" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>

                {providerSetupNeeded && (
                  <div className="pl-6 space-y-1 text-xs text-[#FECACA]">
                    <p className="font-medium">Aktifkan sekali di Firebase Console:</p>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>Buka halaman Sign-in Method proyek Firebase Anda.</li>
                      <li>Aktifkan <strong>Email/Password</strong> lalu klik <strong>Save</strong>.</li>
                      <li>Kembali ke sini dan tekan <strong>{mode === 'login' ? 'Masuk' : 'Daftar'}</strong>.</li>
                    </ol>
                    <a
                      href={firebaseProvidersUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline text-[#F5F8FA] pt-0.5"
                    >
                      <span>Buka Firebase Authentication Console</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Auth Form: Username & Password Only */}
            <form onSubmit={handleSubmit} className="mt-3 sm:mt-4 space-y-2.5 sm:space-y-3.5" noValidate>
              <div className="space-y-1">
                <label
                  htmlFor="mobile-auth-username"
                  className="block text-xs sm:text-sm font-medium text-[#F5F8FA]/90"
                >
                  Username
                </label>
                <div className="relative">
                  <UserRound
                    className="w-[17px] h-[17px] text-[#A8C0C7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="mobile-auth-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    className={`w-full h-[44px] sm:h-[48px] rounded-[12px] border bg-white/[0.05] pl-10 pr-4 text-[16px] text-[#F5F8FA] placeholder:text-[#78929C] transition-all duration-150 focus:outline-none focus:bg-white/[0.08] ${
                      fieldErrors.username
                        ? 'border-[#E06C75]/75 focus:border-[#E06C75] focus:ring-2 focus:ring-[#E06C75]/25'
                        : 'border-white/[0.18] focus:border-[#19B89A] focus:ring-2 focus:ring-[#19B89A]/25'
                    }`}
                  />
                </div>
                {fieldErrors.username && (
                  <p className="text-xs text-[#FCA5A5]">{fieldErrors.username}</p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="mobile-auth-password"
                  className="block text-xs sm:text-sm font-medium text-[#F5F8FA]/90"
                >
                  Password
                </label>
                <div className="relative">
                  <LockKeyhole
                    className="w-[17px] h-[17px] text-[#A8C0C7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="mobile-auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className={`w-full h-[44px] sm:h-[48px] rounded-[12px] border bg-white/[0.05] pl-10 pr-12 text-[16px] text-[#F5F8FA] placeholder:text-[#78929C] transition-all duration-150 focus:outline-none focus:bg-white/[0.08] ${
                      fieldErrors.password
                        ? 'border-[#E06C75]/75 focus:border-[#E06C75] focus:ring-2 focus:ring-[#E06C75]/25'
                        : 'border-white/[0.18] focus:border-[#19B89A] focus:ring-2 focus:ring-[#19B89A]/25'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 rounded-xl text-[#A8C0C7] hover:text-[#F5F8FA] transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-[17px] h-[17px]" aria-hidden="true" />
                    ) : (
                      <Eye className="w-[17px] h-[17px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="text-xs text-[#FCA5A5]">{fieldErrors.password}</p>
                )}
              </div>

              <div className="pt-1.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[46px] sm:h-[50px] px-5 rounded-[13px] bg-gradient-to-r from-[#12695E] to-[#087F70] hover:brightness-110 active:scale-[0.985] text-white text-[15px] font-semibold transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_12px_26px_-8px_rgba(18,105,94,0.72)]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      <span>{mode === 'login' ? 'Memverifikasi...' : 'Mendaftarkan...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'login' ? 'Masuk' : 'Daftar'}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.main>
        </div>
      </div>

      {/* =====================================================================
          DESKTOP SPLIT VIEW (>= 1024px) — Preserved Layout with Updated Branding
         ===================================================================== */}
      <div className="hidden lg:grid min-h-screen bg-[#0B1F2A] text-[#172A3A] lg:grid-cols-12">
        {/* Interactive 3D Showcase Panel */}
        <section
          aria-label="Visualisasi 3D Notara"
          className="relative lg:col-span-7 min-h-screen overflow-hidden bg-[#0B1F2A]"
        >
          <div className="absolute inset-0">
            <NotaryAuthScene3D />
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#081720]/70 via-transparent to-[#081720]/85"
          />

          {/* Top-Left Brand Mark (Updated to Notara + Workspace Digital Notaris) */}
          <div className="relative z-10 p-10 flex items-center gap-3 pointer-events-none">
            <div className="w-10 h-10 rounded-xl bg-[#12695E] border border-[#E6BF67]/40 flex items-center justify-center shadow-lg">
              <Scale className="w-5 h-5 text-[#F6E2B3]" aria-hidden="true" />
            </div>
            <div>
              <span className="block font-display text-xl font-bold tracking-tight text-white">
                Notara
              </span>
              <span className="block text-xs text-[#9DD7CE] tracking-wide">
                Workspace Digital Notaris
              </span>
            </div>
          </div>
        </section>

        {/* Right Panel: Desktop Auth Card */}
        <main className="lg:col-span-5 bg-[#F3F6F9] flex flex-col justify-center px-10 xl:px-12 relative z-20">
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
            <div className="bg-white rounded-[20px] border border-slate-200/90 shadow-xs p-7 space-y-5">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={mode}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                >
                  <h2 className="text-xl font-semibold tracking-tight text-[#172A3A]">
                    {mode === 'login' ? 'Masuk ke Akun' : 'Buat Akun Baru'}
                  </h2>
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
                    htmlFor="desktop-auth-username"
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
                      id="desktop-auth-username"
                      name="username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username"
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
                    htmlFor="desktop-auth-password"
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
                      id="desktop-auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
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
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      <span>{mode === 'login' ? 'Memverifikasi...' : 'Mendaftarkan...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'login' ? 'Masuk' : 'Daftar'}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            </div>
          </motion.div>
        </main>
      </div>
    </>
  );
}
