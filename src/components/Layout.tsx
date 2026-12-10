import React, { useEffect, useRef, useState } from 'react';
import {
  BriefcaseBusiness,
  ChevronDown,
  ClipboardList,
  Eye,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Scale,
  Settings,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { THEME_REGISTRY } from '../shared/appearanceRegistry';
import type { AuthAccount } from '../shared/types';
import { BackgroundPatternLayer } from './appearance/BackgroundPatternLayer';
import { CelebrationOverlay } from './appearance/CelebrationOverlay';
import { NotaraMascot } from './appearance/NotaraMascot';
import { SeasonalOverlay } from './appearance/SeasonalOverlay';

export type AppRoute = 'dashboard' | 'financial' | 'work' | 'editor' | 'monthly-report' | 'settings';

interface LayoutProps {
  route: AppRoute;
  pageTitle: string;
  account: AuthAccount;
  profileFullName?: string;
  headerActions?: React.ReactNode;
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
  { id: 'dashboard', label: 'Dasbor Dokumen', mobileLabel: 'Dokumen', icon: LayoutDashboard },
  { id: 'financial', label: 'Dasbor Keuangan', mobileLabel: 'Keuangan', icon: Wallet },
  { id: 'work', label: 'Work Management', mobileLabel: 'Pekerjaan', icon: BriefcaseBusiness },
  { id: 'editor', label: 'Invoice & Kwitansi', mobileLabel: 'Invoice', icon: FilePlus2 },
  { id: 'monthly-report', label: 'Laporan Bulanan', mobileLabel: 'Laporan', icon: ClipboardList },
  { id: 'settings', label: 'Pengaturan', mobileLabel: 'Atur', icon: Settings },
];

const MOBILE_BOTTOM_NAV_ITEMS = NAV_ITEMS.filter((item) => item.id !== 'settings');

export function Layout({
  route,
  pageTitle,
  account,
  profileFullName,
  headerActions,
  onNavigate,
  onLogout,
  isLoggingOut = false,
  children,
}: LayoutProps) {
  const {
    activeConfig,
    resolvedMode,
    tokens,
    customBgObjectUrl,
    isTempPreviewActive,
    clearTempPreview,
    activeCelebration,
    dismissCelebration,
  } = useAppearance();

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeCelebration) return;
    const timer = window.setTimeout(() => {
      dismissCelebration();
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [activeCelebration, dismissCelebration]);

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

  const sidebarStyle = activeConfig.components.sidebarStyle;
  const isIconOnly = sidebarStyle === 'icon-only';
  const isCompactSidebar = sidebarStyle === 'compact';
  const isFloatingSidebar = sidebarStyle === 'floating';
  const isRoundedSidebar = sidebarStyle === 'rounded';

  const themeDef = THEME_REGISTRY[activeConfig.themeId] || THEME_REGISTRY.professional;
  const effectiveHeaderStyle =
    activeConfig.components.headerStyle === 'theme-default'
      ? themeDef.defaultHeaderStyle
      : activeConfig.components.headerStyle;

  const isColoredHeader = effectiveHeaderStyle === 'solid' || effectiveHeaderStyle === 'gradient';
  const isGlassHeader = effectiveHeaderStyle === 'glass';
  const isMinimalHeader = effectiveHeaderStyle === 'minimal';
  const isDecorativeHeader = effectiveHeaderStyle === 'decorative';

  const density = activeConfig.components.layoutDensity;
  const mainPaddingClass =
    density === 'compact'
      ? 'px-3 py-4 lg:px-6 lg:py-5 pb-24 lg:pb-8'
      : density === 'spacious'
        ? 'px-5 py-6 lg:px-10 lg:py-9 pb-28 lg:pb-12'
        : 'px-4 py-5 lg:px-8 lg:py-7 pb-24 lg:pb-10';

  const showSidebarMascot =
    activeConfig.mascot.enabled &&
    activeConfig.mascot.mascotId !== 'none' &&
    activeConfig.mascot.placements.sidebar;

  const sidebarWidthClass = isIconOnly
    ? 'lg:w-[76px]'
    : isCompactSidebar
      ? 'lg:w-[208px]'
      : 'lg:w-[236px]';

  const sidebarContainerStyle: React.CSSProperties = {
    backgroundColor: 'var(--color-sidebar)',
    color: 'var(--color-sidebar-text)',
    borderColor: 'var(--color-border)',
    ...(isFloatingSidebar ? { boxShadow: 'var(--shadow-card)' } : {}),
  };

  const headerInlineStyle: React.CSSProperties = isColoredHeader
    ? {
        background:
          effectiveHeaderStyle === 'gradient'
            ? 'var(--color-banner-gradient)'
            : 'var(--color-primary)',
        color:
          effectiveHeaderStyle === 'gradient'
            ? '#FFFFFF'
            : 'var(--color-primary-foreground)',
        borderColor: 'transparent',
      }
    : isGlassHeader
      ? {
          backgroundColor:
            resolvedMode === 'dark' ? 'rgba(15, 23, 42, 0.74)' : 'rgba(255, 255, 255, 0.74)',
          borderColor: 'var(--color-border)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        }
      : {
          backgroundColor: 'var(--color-header)',
          borderColor: isMinimalHeader ? 'transparent' : 'var(--color-border)',
        };

  const headerPrimaryTextColor = isColoredHeader
    ? effectiveHeaderStyle === 'gradient'
      ? '#FFFFFF'
      : 'var(--color-primary-foreground)'
    : 'var(--color-text-primary)';

  const headerMutedTextColor = isColoredHeader
    ? effectiveHeaderStyle === 'gradient'
      ? 'rgba(255,255,255,0.82)'
      : 'var(--color-primary-foreground)'
    : 'var(--color-text-muted)';

  return (
    <div
      className="notara-workspace-root relative min-h-screen flex"
      style={{
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text-primary)',
      }}
    >
      {/* Ambient Workspace Background & Seasonal Layers */}
      <BackgroundPatternLayer
        config={activeConfig}
        resolvedMode={resolvedMode}
        primaryHex={tokens.primaryHex}
        customImageUrl={customBgObjectUrl}
      />
      <SeasonalOverlay config={activeConfig} />

      {/* Post-Commit Celebration Overlay */}
      <CelebrationOverlay
        event={activeCelebration}
        config={activeConfig}
        primaryHex={tokens.primaryHex}
        onDismiss={dismissCelebration}
      />

      {/* Desktop Sidebar */}
      <aside
        aria-label="Navigasi utama"
        className={`hidden lg:flex lg:flex-col ${sidebarWidthClass} lg:shrink-0 sticky z-20 transition-all ${
          isFloatingSidebar
            ? 'top-3 ml-3 my-3 h-[calc(100vh-24px)] rounded-2xl border'
            : isRoundedSidebar
              ? 'top-0 h-screen rounded-r-3xl border-r'
              : 'top-0 h-screen border-r'
        }`}
        style={sidebarContainerStyle}
      >
        <div
          className={`h-16 flex items-center border-b ${
            isIconOnly ? 'justify-center px-2' : 'px-5 gap-2.5'
          }`}
          style={{ borderColor: 'var(--color-divider)' }}
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-foreground)',
            }}
          >
            <Scale className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          {!isIconOnly && (
            <span
              className="font-semibold text-[15px] tracking-tight whitespace-nowrap truncate"
              style={{ color: 'var(--color-sidebar-text)' }}
            >
              Notara
            </span>
          )}
        </div>

        <nav
          className={`flex-1 py-4 space-y-1 ${isIconOnly ? 'px-2' : 'px-3'}`}
          aria-label="Menu sidebar"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={isIconOnly ? item.label : undefined}
                aria-label={isIconOnly ? item.label : undefined}
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center ${
                  isIconOnly ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
                } text-sm font-medium transition-colors whitespace-nowrap`}
                style={{
                  borderRadius: 'var(--radius-button)',
                  backgroundColor: active ? 'var(--color-sidebar-active)' : 'transparent',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-sidebar-text)',
                  opacity: active ? 1 : 0.82,
                }}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                {!isIconOnly && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Optional Sidebar Mascot Companion */}
        {showSidebarMascot && !isIconOnly && (
          <div
            className="mx-3 mb-2 px-3 py-2.5 rounded-2xl border flex items-center gap-2.5"
            style={{
              backgroundColor: 'var(--color-primary-soft)',
              borderColor: 'var(--color-border-tint)',
            }}
          >
            <NotaraMascot
              mascotId={activeConfig.mascot.mascotId}
              expression={route === 'financial' ? 'holding-money' : route === 'work' ? 'working' : 'waving'}
              size={38}
              accentColor={activeConfig.mascot.accentColor || tokens.primaryHex}
              mascotName={activeConfig.mascot.mascotName}
              animated={
                activeConfig.mascot.animationEnabled &&
                activeConfig.animation.mascotAnimation &&
                activeConfig.animation.mode !== 'off' &&
                activeConfig.animation.mode !== 'reduced'
              }
            />
            <div className="min-w-0">
              <p
                className="text-xs font-semibold truncate"
                style={{ color: 'var(--color-text-primary)' }}
              >
                {activeConfig.mascot.mascotName || 'Notara Buddy'}
              </p>
              <p className="text-[11px] truncate" style={{ color: 'var(--color-text-muted)' }}>
                Siap menemani kerja
              </p>
            </div>
          </div>
        )}

        <div className="p-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
          <button
            type="button"
            title={isIconOnly ? 'Keluar' : undefined}
            aria-label={isIconOnly ? 'Keluar' : undefined}
            onClick={onLogout}
            disabled={isLoggingOut}
            className={`w-full flex items-center ${
              isIconOnly ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
            } text-sm font-medium hover:bg-red-500/10 hover:text-red-600 transition-colors disabled:opacity-60 whitespace-nowrap`}
            style={{
              borderRadius: 'var(--radius-button)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <LogOut className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
            {!isIconOnly && <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Bar */}
        <header
          className={`sticky top-0 z-20 h-14 lg:h-16 border-b px-4 lg:px-8 flex items-center justify-between gap-4 transition-colors ${
            !isColoredHeader && !isGlassHeader ? 'backdrop-blur-md' : ''
          }`}
          style={headerInlineStyle}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{
                  backgroundColor: isColoredHeader ? 'rgba(255,255,255,0.2)' : 'var(--color-primary)',
                  color: isColoredHeader ? '#FFFFFF' : 'var(--color-primary-foreground)',
                }}
              >
                <Scale className="w-4 h-4" aria-hidden="true" />
              </div>
              <span
                className="font-semibold text-sm whitespace-nowrap"
                style={{ color: headerPrimaryTextColor }}
              >
                Notara
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 min-w-0">
              {isDecorativeHeader && (
                <Sparkles
                  className="w-4 h-4 shrink-0"
                  style={{ color: isColoredHeader ? headerPrimaryTextColor : 'var(--color-primary-text)' }}
                  aria-hidden="true"
                />
              )}
              <span
                className="text-sm font-medium truncate"
                style={{ color: isColoredHeader ? headerPrimaryTextColor : 'var(--color-text-secondary)' }}
              >
                {pageTitle}
              </span>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2.5 min-w-0">
            {headerActions}

            {/* Desktop Static Profile Display */}
            <div className="hidden lg:flex items-center gap-3 min-w-0">
              <div className="text-right min-w-0">
                <p
                  className="text-sm font-medium truncate max-w-[240px]"
                  style={{ color: headerPrimaryTextColor }}
                >
                  {displayName}
                </p>
                <p
                  className="text-xs truncate max-w-[240px]"
                  style={{ color: headerMutedTextColor, opacity: isColoredHeader ? 0.85 : 1 }}
                >
                  @{account.username}
                </p>
              </div>
              <div
                aria-hidden="true"
                className="w-9 h-9 rounded-full font-semibold text-sm flex items-center justify-center shrink-0 uppercase"
                style={{
                  backgroundColor: isColoredHeader ? 'rgba(255,255,255,0.2)' : 'var(--color-primary-soft)',
                  color: isColoredHeader ? headerPrimaryTextColor : 'var(--color-primary-text)',
                }}
              >
                {initials}
              </div>
            </div>

            {/* Mobile Interactive Profile Trigger */}
            <div ref={profileMenuRef} className="relative lg:hidden min-w-0">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-label="Menu profil, pengaturan, dan keluar"
                className="flex items-center gap-2 rounded-xl py-1 pl-2 pr-1.5 transition-colors min-h-[44px]"
              >
                <div className="text-right min-w-0">
                  <p
                    className="text-xs font-medium truncate max-w-[130px] sm:max-w-[200px]"
                    style={{ color: headerPrimaryTextColor }}
                  >
                    {displayName}
                  </p>
                  <p
                    className="text-[11px] truncate max-w-[130px] sm:max-w-[200px]"
                    style={{ color: headerMutedTextColor, opacity: isColoredHeader ? 0.85 : 1 }}
                  >
                    @{account.username}
                  </p>
                </div>
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full font-semibold text-xs flex items-center justify-center shrink-0 uppercase"
                  style={{
                    backgroundColor: isColoredHeader ? 'rgba(255,255,255,0.2)' : 'var(--color-primary-soft)',
                    color: isColoredHeader ? headerPrimaryTextColor : 'var(--color-primary-text)',
                  }}
                >
                  {initials}
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                  style={{ color: headerMutedTextColor }}
                  aria-hidden="true"
                />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menu akun mobile"
                  className="absolute right-0 mt-2 w-56 rounded-2xl border shadow-lg py-1.5 z-50"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                  }}
                >
                  <div
                    className="px-3.5 py-2 border-b"
                    style={{ borderColor: 'var(--color-divider)' }}
                  >
                    <p
                      className="text-xs font-semibold truncate"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {displayName}
                    </p>
                    <p
                      className="text-[11px] truncate"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      @{account.username}
                    </p>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onNavigate('settings');
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px]"
                      style={{
                        backgroundColor:
                          route === 'settings' ? 'var(--color-primary-soft)' : 'transparent',
                        color:
                          route === 'settings'
                            ? 'var(--color-primary-text)'
                            : 'var(--color-text-primary)',
                      }}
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
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium hover:bg-red-500/10 transition-colors disabled:opacity-60 min-h-[44px]"
                      style={{ color: 'var(--color-danger)' }}
                    >
                      <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className={`flex-1 max-w-[1360px] w-full mx-auto ${mainPaddingClass}`}>
          {children}
        </main>
      </div>

      {/* Floating Banner for Temporary Whole-Workspace Preview */}
      {isTempPreviewActive && (
        <div className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 max-w-[95vw]">
          <div
            className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border shadow-xl text-xs sm:text-sm"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-primary)',
              color: 'var(--color-text-primary)',
            }}
          >
            <Eye
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--color-primary-text)' }}
              aria-hidden="true"
            />
            <span className="font-medium whitespace-nowrap">
              Pratinjau Sementara Aktif (belum disimpan)
            </span>
            {route !== 'settings' && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                }}
              >
                Kembali ke Personalisasi
              </button>
            )}
            <button
              type="button"
              onClick={clearTempPreview}
              aria-label="Tutup pratinjau sementara"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border whitespace-nowrap"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-secondary)',
              }}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Batal</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi ponsel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t px-3 py-1.5 shadow-[0_-4px_16px_rgba(23,42,58,0.06)]"
        style={{
          backgroundColor: 'var(--color-sidebar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--color-sidebar-active)' : 'transparent',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text-secondary)',
                }}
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
