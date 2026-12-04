import React from 'react';
import { FilePlus2, LayoutDashboard, LogOut, Scale, Settings } from 'lucide-react';
import type { AuthAccount } from '../shared/types';

export type AppRoute = 'dashboard' | 'editor' | 'settings';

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
  { id: 'dashboard', label: 'Dasbor Dokumen', mobileLabel: 'Dasbor', icon: LayoutDashboard },
  { id: 'editor', label: 'Buat Dokumen', mobileLabel: 'Buat', icon: FilePlus2 },
  { id: 'settings', label: 'Pengaturan', mobileLabel: 'Pengaturan', icon: Settings },
];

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
            Invoice Notaris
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
        {/* Top Bar with Account Identity */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-slate-200/90 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#172A3A] text-white flex items-center justify-center">
                <Scale className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-semibold text-sm text-[#172A3A] whitespace-nowrap">
                Invoice Notaris
              </span>
            </div>
            <span className="hidden lg:inline text-sm font-medium text-[#172A3A]/70 truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-3 min-w-0">
            <div className="text-right min-w-0">
              <p className="text-sm font-medium text-[#172A3A] truncate max-w-[160px] sm:max-w-[260px]">
                {profileFullName?.trim() || account.displayName || account.username}
              </p>
              <p className="text-xs text-[#172A3A]/60 truncate max-w-[160px] sm:max-w-[260px]">
                @{account.username}
              </p>
            </div>
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-full bg-[#12695E]/12 text-[#12695E] font-semibold text-sm flex items-center justify-center shrink-0 uppercase"
            >
              {(profileFullName?.trim() || account.displayName || account.username).slice(0, 2)}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 py-5 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (touchable >= 44px, readable labels, <= 15% height) */}
      <nav
        aria-label="Navigasi ponsel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-2 py-1.5 shadow-[0_-4px_16px_rgba(23,42,58,0.06)]"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium transition-colors ${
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
          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium text-[#172A3A]/70 hover:bg-red-50 hover:text-[#991B1B] transition-colors disabled:opacity-60"
          >
            <LogOut className="w-4.5 h-4.5" aria-hidden="true" />
            <span className="leading-none whitespace-nowrap">Keluar</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
