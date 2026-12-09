import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Scale,
  Settings,
  Wallet,
} from 'lucide-react';
import type { AuthAccount } from '../shared/types';

export type AppRoute = 'dashboard' | 'financial' | 'editor' | 'settings';

interface LayoutProps {
  route: AppRoute;
  pageTitle: string;
  account: AuthAccount;
  profileFullName?: string;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
  isLoggingOut?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppRoute;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'financial', label: 'Dasbor Keuangan', mobileLabel: 'Keuangan', icon: Wallet },
  { id: 'dashboard', label: 'Dasbor Dokumen', mobileLabel: 'Dokumen', icon: LayoutDashboard },
  { id: 'editor', label: 'Buat Dokumen', mobileLabel: 'Buat', icon: FilePlus2 },
  { id: 'settings', label: 'Pengaturan', mobileLabel: 'Atur', icon: Settings },
];

const MOBILE_BOTTOM_NAV_ITEMS = NAV_ITEMS.filter((item) => item.id !== 'settings');

export function Layout({
  route,
  pageTitle,
  account,
  profileFullName,
  onNavigate,
  onLogout,
  isLoggingOut = false,
  children,
}: LayoutProps) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;

    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        profileMenuRef.current &&
        event.target instanceof Node &&
        !profileMenuRef.current.contains(event.target)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const displayName = profileFullName?.trim() || account.displayName || account.username;
  const initials = displayName.slice(0, 2);

  return (
    <div className="min-h-screen bg-[#F3F6F9] text-[#172A3A] flex">
      {/* Desktop Sidebar (236px wide, within 225-245px spec) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden lg:flex lg:flex-col lg:w-[236px] lg:shrink-0 bg-white border-r border-slate-200/90 sticky top-0 h-screen"
      >
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200/80">
          <div className="w-9 h-9 rounded-xl bg-[#172A3A] text-white flex items-center justify-center shrink-0">
            <Scale className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <span className="font-semibold text-[15px] tracking-tight text-[#172A3A] whitespace-nowrap">
            Notara
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Menu sidebar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#12695E]/10 text-[#12695E]'
                    : 'text-[#172A3A]/75 hover:bg-slate-100/90 hover:text-[#172A3A]'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/80">
          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#172A3A]/75 hover:bg-red-50 hover:text-[#991B1B] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <LogOut className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
            <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Bar with Account Identity (Mobile profile button opens Settings & Logout) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-slate-200/90 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#172A3A] text-white flex items-center justify-center">
                <Scale className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-semibold text-sm text-[#172A3A] whitespace-nowrap">
                Notara
              </span>
            </div>
            <span className="hidden lg:inline text-sm font-medium text-[#172A3A]/70 truncate">
              {pageTitle}
            </span>
          </div>

          {/* Desktop Static Profile Display */}
          <div className="hidden lg:flex items-center gap-3 min-w-0">
            <div className="text-right min-w-0">
              <p className="text-sm font-medium text-[#172A3A] truncate max-w-[260px]">
                {displayName}
              </p>
              <p className="text-xs text-[#172A3A]/60 truncate max-w-[260px]">
                @{account.username}
              </p>
            </div>
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-full bg-[#12695E]/12 text-[#12695E] font-semibold text-sm flex items-center justify-center shrink-0 uppercase"
            >
              {initials}
            </div>
          </div>

          {/* Mobile Interactive Profile Trigger -> Settings & Logout Dropdown */}
          <div ref={profileMenuRef} className="relative lg:hidden min-w-0">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              aria-label="Menu profil, pengaturan, dan keluar"
              className="flex items-center gap-2 rounded-xl py-1 pl-2 pr-1.5 hover:bg-slate-100/90 active:bg-slate-100 transition-colors min-h-[44px]"
            >
              <div className="text-right min-w-0">
                <p className="text-xs font-medium text-[#172A3A] truncate max-w-[130px] sm:max-w-[200px]">
                  {displayName}
                </p>
                <p className="text-[11px] text-[#172A3A]/60 truncate max-w-[130px] sm:max-w-[200px]">
                  @{account.username}
                </p>
              </div>
              <div
                aria-hidden="true"
                className="w-8 h-8 rounded-full bg-[#12695E]/12 text-[#12695E] font-semibold text-xs flex items-center justify-center shrink-0 uppercase"
              >
                {initials}
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#172A3A]/60 transition-transform duration-150 shrink-0 ${
                  profileMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="Menu akun mobile"
                className="absolute right-0 mt-2 w-56 rounded-2xl bg-white border border-slate-200/90 shadow-lg py-1.5 z-50"
              >
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <p className="text-xs font-semibold text-[#172A3A] truncate">{displayName}</p>
                  <p className="text-[11px] text-[#172A3A]/60 truncate">@{account.username}</p>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onNavigate('settings');
                    }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px] ${
                      route === 'settings'
                        ? 'bg-[#12695E]/10 text-[#12695E]'
                        : 'text-[#172A3A] hover:bg-slate-50'
                    }`}
                  >
                    <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Pengaturan</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoggingOut}
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] hover:bg-red-50 transition-colors disabled:opacity-60 min-h-[44px]"
                  >
                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 py-5 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (Only 3 Primary Workspace Tabs; Settings & Logout live in Profile menu) */}
      <nav
        aria-label="Navigasi ponsel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-3 py-1.5 shadow-[0_-4px_16px_rgba(23,42,58,0.06)]"
      >
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#12695E]/10 text-[#12695E]'
                    : 'text-[#172A3A]/70 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                <span className="leading-none whitespace-nowrap">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
