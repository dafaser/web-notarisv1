import React, { useMemo, useState } from 'react';
import {
  BriefcaseBusiness,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Monitor,
  Scale,
  Smartphone,
  Tablet,
  Wallet,
} from 'lucide-react';
import {
  getContextualCopy,
  resolveAppearanceTokens,
  THEME_REGISTRY,
} from '../../shared/appearanceRegistry';
import type {
  AppearanceConfigPayload,
  ResolvedAppearanceMode,
} from '../../shared/appearanceTypes';
import { BackgroundPatternLayer } from './BackgroundPatternLayer';
import { NotaraMascot } from './NotaraMascot';
import { SeasonalOverlay } from './SeasonalOverlay';

export type PreviewPageMode =
  | 'dashboard'
  | 'financial'
  | 'work'
  | 'form'
  | 'empty'
  | 'success';

export type PreviewDeviceMode = 'desktop' | 'tablet' | 'mobile';

interface LiveWorkspacePreviewProps {
  config: AppearanceConfigPayload;
  systemPrefersDark?: boolean;
  customImageUrl?: string | null;
  compact?: boolean;
}

const PAGE_MODES: Array<{ id: PreviewPageMode; label: string }> = [
  { id: 'dashboard', label: 'Invoice & Kwitansi' },
  { id: 'financial', label: 'Keuangan' },
  { id: 'work', label: 'Work Mgmt' },
  { id: 'form', label: 'Formulir' },
  { id: 'empty', label: 'Empty State' },
  { id: 'success', label: 'Success' },
];

export function LiveWorkspacePreview({
  config,
  systemPrefersDark = false,
  customImageUrl = null,
  compact = false,
}: LiveWorkspacePreviewProps) {
  const [pageMode, setPageMode] = useState<PreviewPageMode>('dashboard');
  const [device, setDevice] = useState<PreviewDeviceMode>('desktop');

  const resolvedMode: ResolvedAppearanceMode =
    config.appearanceMode === 'dark'
      ? 'dark'
      : config.appearanceMode === 'light'
        ? 'light'
        : systemPrefersDark
          ? 'dark'
          : 'light';

  const tokens = useMemo(
    () => resolveAppearanceTokens(config, resolvedMode),
    [config, resolvedMode],
  );

  const v = tokens.cssVars;
  const themeDef = THEME_REGISTRY[config.themeId] || THEME_REGISTRY.professional;
  const headerStyle =
    config.components.headerStyle === 'theme-default'
      ? themeDef.defaultHeaderStyle
      : config.components.headerStyle;
  const isColoredHeader = headerStyle === 'solid' || headerStyle === 'gradient';
  const sidebarStyle = config.components.sidebarStyle;
  const showSidebar = device === 'desktop';
  const isIconSidebar = sidebarStyle === 'icon-only';
  const isFloatingSidebar = sidebarStyle === 'floating';

  const showMascot = config.mascot.enabled && config.mascot.mascotId !== 'none';
  const mascotAnim =
    config.mascot.animationEnabled &&
    config.animation.mascotAnimation &&
    config.animation.mode !== 'off' &&
    config.animation.mode !== 'reduced';

  const cardStyleObj: React.CSSProperties = {
    backgroundColor: v['--color-surface'],
    borderColor: v['--color-border'],
    borderRadius: v['--radius-card'],
    boxShadow: v['--shadow-card'],
    ...(config.components.cardStyle === 'glass' || config.themeId === 'glassmorphism'
      ? { backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }
      : {}),
  };

  const buttonStyleObj: React.CSSProperties = {
    backgroundColor: v['--color-primary'],
    color: v['--color-primary-foreground'],
    borderRadius: v['--radius-button'],
  };

  const frameWidthClass =
    device === 'mobile'
      ? 'max-w-[270px] mx-auto'
      : device === 'tablet'
        ? 'max-w-[380px] mx-auto'
        : 'w-full';

  const emptyCopy = getContextualCopy(config.themeId, 'empty_invoices');
  const successCopy = getContextualCopy(config.themeId, 'success_invoice');

  return (
    <div className="space-y-3">
      {/* Preview Toolbar: Page Mode + Device Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {PAGE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPageMode(m.id)}
              className="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap"
              style={{
                backgroundColor:
                  pageMode === m.id ? 'var(--color-primary-soft)' : 'transparent',
                color:
                  pageMode === m.id
                    ? 'var(--color-primary-text)'
                    : 'var(--color-text-muted)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div
          className="inline-flex items-center p-0.5 rounded-lg border"
          style={{ borderColor: 'var(--color-border)' }}
        >
          {(
            [
              { id: 'desktop', icon: Monitor, label: 'Desktop' },
              { id: 'tablet', icon: Tablet, label: 'Tablet' },
              { id: 'mobile', icon: Smartphone, label: 'Mobile' },
            ] as const
          ).map((d) => {
            const Icon = d.icon;
            const active = device === d.id;
            return (
              <button
                key={d.id}
                type="button"
                title={d.label}
                aria-label={`Pratinjau ${d.label}`}
                onClick={() => setDevice(d.id)}
                className="p-1.5 rounded-md transition-colors"
                style={{
                  backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text-muted)',
                }}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Isolated Scoped Preview Viewport */}
      <div
        className={`${frameWidthClass} transition-all duration-200 rounded-2xl border overflow-hidden shadow-md`}
        style={{
          borderColor: v['--color-border'],
          fontFamily: v['--font-family'],
        }}
      >
        <div
          className={`relative flex ${compact ? 'min-h-[300px]' : 'min-h-[350px]'} overflow-hidden`}
          style={{
            backgroundColor: v['--color-background'],
            color: v['--color-text-primary'],
            fontSize:
              config.typography.fontSize === 'small'
                ? '11px'
                : config.typography.fontSize === 'extra-large'
                  ? '13px'
                  : '12px',
          }}
        >
          {/* Scoped Ambient Background & Seasonal Overlay */}
          <BackgroundPatternLayer
            config={config}
            resolvedMode={resolvedMode}
            primaryHex={tokens.primaryHex}
            customImageUrl={customImageUrl}
            contained
          />
          <SeasonalOverlay config={config} contained />

          {/* Miniature Sidebar (Desktop only) */}
          {showSidebar && (
            <div
              className={`relative z-10 shrink-0 border-r flex flex-col justify-between transition-all ${
                isIconSidebar ? 'w-11 items-center py-2.5 px-1' : 'w-[106px] py-2.5 px-2'
              } ${isFloatingSidebar ? 'm-2 rounded-xl border shadow-xs' : ''} ${
                sidebarStyle === 'rounded' ? 'rounded-r-2xl' : ''
              }`}
              style={{
                backgroundColor: v['--color-sidebar'],
                color: v['--color-sidebar-text'],
                borderColor: v['--color-border'],
              }}
            >
              <div className="space-y-2 w-full">
                <div className={`flex items-center ${isIconSidebar ? 'justify-center' : 'gap-1.5 px-1'}`}>
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                    style={buttonStyleObj}
                  >
                    <Scale className="w-3 h-3" aria-hidden="true" />
                  </span>
                  {!isIconSidebar && (
                    <span className="font-bold text-[11px] truncate">Notara</span>
                  )}
                </div>

                <div className="space-y-1">
                  {[
                    { icon: Wallet, label: 'Keuangan', active: pageMode === 'financial' },
                    { icon: BriefcaseBusiness, label: 'Pekerjaan', active: pageMode === 'work' },
                    { icon: FilePlus2, label: 'Invoice', active: pageMode === 'dashboard' || pageMode === 'form' },
                    { icon: ClipboardList, label: 'Laporan', active: false },
                  ].map((nav) => {
                    const NavIcon = nav.icon;
                    return (
                      <div
                        key={nav.label}
                        className={`flex items-center ${
                          isIconSidebar ? 'justify-center py-1.5' : 'gap-1.5 px-2 py-1.5'
                        } text-[10px] font-medium`}
                        style={{
                          borderRadius: v['--radius-button'],
                          backgroundColor: nav.active ? v['--color-sidebar-active'] : 'transparent',
                          color: nav.active ? v['--color-primary-text'] : v['--color-sidebar-text'],
                        }}
                      >
                        <NavIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {!isIconSidebar && <span className="truncate">{nav.label}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {showMascot && config.mascot.placements.sidebar && !isIconSidebar && (
                <div
                  className="p-1.5 rounded-xl border flex items-center gap-1.5"
                  style={{
                    backgroundColor: v['--color-primary-soft'],
                    borderColor: v['--color-border-tint'],
                  }}
                >
                  <NotaraMascot
                    mascotId={config.mascot.mascotId}
                    expression="waving"
                    size={24}
                    accentColor={config.mascot.accentColor || tokens.primaryHex}
                    animated={mascotAnim}
                  />
                  <span className="text-[9px] font-semibold truncate">
                    {config.mascot.mascotName || 'Buddy'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Miniature Main Column */}
          <div className="relative z-10 flex-1 min-w-0 flex flex-col">
            {/* Mini Header */}
            <div
              className="h-9 px-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={
                isColoredHeader
                  ? {
                      background:
                        headerStyle === 'gradient'
                          ? v['--color-banner-gradient']
                          : v['--color-primary'],
                      color:
                        headerStyle === 'gradient' ? '#FFFFFF' : v['--color-primary-foreground'],
                      borderColor: 'transparent',
                    }
                  : {
                      backgroundColor: v['--color-header'],
                      borderColor: headerStyle === 'minimal' ? 'transparent' : v['--color-border'],
                    }
              }
            >
              <span className="text-[11px] font-semibold truncate">
                {PAGE_MODES.find((m) => m.id === pageMode)?.label}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className="w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center"
                  style={{
                    backgroundColor: isColoredHeader
                      ? 'rgba(255,255,255,0.22)'
                      : v['--color-primary-soft'],
                    color: isColoredHeader ? '#FFFFFF' : v['--color-primary-text'],
                  }}
                >
                  AN
                </span>
              </div>
            </div>

            {/* Mini Page Content */}
            <div
              className={`flex-1 ${
                config.components.layoutDensity === 'compact'
                  ? 'p-2.5 space-y-2'
                  : config.components.layoutDensity === 'spacious'
                    ? 'p-4 space-y-3.5'
                    : 'p-3 space-y-2.5'
              }`}
            >
              {pageMode === 'dashboard' && (
                <>
                  {/* Mini Banner */}
                  <div
                    className="p-3 text-white flex items-center justify-between gap-2"
                    style={{
                      background: v['--color-banner-gradient'],
                      borderRadius: v['--radius-card'],
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-[9px] opacity-80">Kamis, 10 Desember 2026</p>
                      <p className="text-xs font-bold truncate">Invoice &amp; Kwitansi</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {showMascot && config.mascot.placements.welcomeBanner && (
                        <NotaraMascot
                          mascotId={config.mascot.mascotId}
                          expression="holding-document"
                          size={32}
                          accentColor={config.mascot.accentColor || tokens.primaryHex}
                          animated={mascotAnim}
                        />
                      )}
                      <span
                        className="px-2 py-1 text-[10px] font-semibold"
                        style={buttonStyleObj}
                      >
                        + Buat
                      </span>
                    </div>
                  </div>

                  {/* Mini KPI Cards */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Hari Ini', value: 'Rp 8,5 Jt' },
                      { label: 'Minggu Ini', value: 'Rp 24,2 Jt' },
                      { label: 'Bulan Ini', value: 'Rp 86,0 Jt' },
                    ].map((kpi) => (
                      <div key={kpi.label} className="p-2 border" style={cardStyleObj}>
                        <p className="text-[9px]" style={{ color: v['--color-text-muted'] }}>
                          {kpi.label}
                        </p>
                        <p className="text-[11px] font-bold tabular-nums mt-0.5">{kpi.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Mini Table */}
                  <div className="border overflow-hidden" style={cardStyleObj}>
                    <div
                      className="px-2.5 py-1.5 border-b text-[10px] font-semibold flex justify-between"
                      style={{ borderColor: v['--color-divider'] }}
                    >
                      <span>Daftar Dokumen</span>
                      <span style={{ color: v['--color-primary-text'] }}>3 Final</span>
                    </div>
                    {[
                      { no: 'INV/12/018', client: 'PT Maju Bersama', status: 'Final', ok: true },
                      { no: 'INV/12/019', client: 'Budi Santoso', status: 'Draft', ok: false },
                    ].map((row) => (
                      <div
                        key={row.no}
                        className="px-2.5 py-1.5 border-b last:border-b-0 flex items-center justify-between gap-2 text-[10px]"
                        style={{ borderColor: v['--color-divider'] }}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{row.no}</p>
                          <p className="text-[9px] truncate" style={{ color: v['--color-text-muted'] }}>
                            {row.client}
                          </p>
                        </div>
                        <span
                          className="px-1.5 py-0.5 rounded-md text-[9px] font-semibold shrink-0"
                          style={{
                            backgroundColor: row.ok
                              ? v['--color-success-background']
                              : v['--color-warning-background'],
                            color: row.ok ? v['--color-success'] : v['--color-warning'],
                          }}
                        >
                          {row.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {pageMode === 'financial' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 border" style={cardStyleObj}>
                      <p className="text-[9px]" style={{ color: v['--color-text-muted'] }}>
                        Laba Bersih
                      </p>
                      <p className="text-xs font-bold tabular-nums" style={{ color: v['--color-success'] }}>
                        Rp 54.200.000
                      </p>
                    </div>
                    <div className="p-2.5 border" style={cardStyleObj}>
                      <p className="text-[9px]" style={{ color: v['--color-text-muted'] }}>
                        Piutang Terbuka
                      </p>
                      <p className="text-xs font-bold tabular-nums" style={{ color: v['--color-warning'] }}>
                        Rp 12.500.000
                      </p>
                    </div>
                  </div>
                  <div className="p-2.5 border space-y-2" style={cardStyleObj}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold">Tren Keuangan</span>
                      <span className="text-[9px]" style={{ color: v['--color-text-muted'] }}>
                        {config.chartPreferences.paletteMode === 'standard-analytics'
                          ? 'Standard Analytics'
                          : 'Follow Theme'}
                      </span>
                    </div>
                    <div className="h-24 flex items-end justify-around gap-1.5 pt-2">
                      {[65, 85, 50, 95, 76].map((h, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            className="w-full max-w-[20px] rounded-t-sm"
                            style={{
                              height: `${h}%`,
                              backgroundColor: tokens.chartColors[i % tokens.chartColors.length],
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {pageMode === 'work' && (
                <>
                  <div className="p-2.5 border flex items-center justify-between gap-2" style={cardStyleObj}>
                    <div>
                      <p className="text-xs font-bold">Work Management</p>
                      <p className="text-[10px]" style={{ color: v['--color-text-muted'] }}>
                        14 pekerjaan aktif · 3 jatuh tempo
                      </p>
                    </div>
                    {showMascot && config.mascot.placements.workManagement && (
                      <NotaraMascot
                        mascotId={config.mascot.mascotId}
                        expression="holding-checklist"
                        size={34}
                        accentColor={config.mascot.accentColor || tokens.primaryHex}
                        animated={mascotAnim}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { title: 'AJB Kavling BSD', progress: 80, status: 'Proses BPN', badgeBg: v['--color-primary-soft'], badgeFg: v['--color-primary-text'] },
                      { title: 'Pendirian PT Nusantara', progress: 100, status: 'Selesai', badgeBg: v['--color-success-background'], badgeFg: v['--color-success'] },
                    ].map((wk) => (
                      <div key={wk.title} className="p-2.5 border space-y-1.5" style={cardStyleObj}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-semibold truncate">{wk.title}</span>
                        </div>
                        <span
                          className="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-semibold"
                          style={{ backgroundColor: wk.badgeBg, color: wk.badgeFg }}
                        >
                          {wk.status}
                        </span>
                        <div className="h-1.5 rounded-full bg-slate-200/60 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${wk.progress}%`, backgroundColor: v['--color-primary'] }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {pageMode === 'form' && (
                <div className="p-3 border space-y-2.5" style={cardStyleObj}>
                  <p className="text-xs font-semibold">Formulir Invoice Baru</p>
                  <div className="space-y-1.5">
                    <div>
                      <label className="text-[9px] block mb-0.5" style={{ color: v['--color-text-muted'] }}>
                        Nama Klien
                      </label>
                      <div
                        className="h-7 px-2 border flex items-center text-[10px]"
                        style={{
                          backgroundColor: v['--color-input'],
                          borderColor: v['--color-primary'],
                          borderRadius: v['--radius-input'],
                          boxShadow: `0 0 0 2px ${v['--color-focus-ring']}`,
                        }}
                      >
                        PT Sentosa Abadi
                      </div>
                    </div>
                    <div>
                      <label className="text-[9px] block mb-0.5" style={{ color: v['--color-text-muted'] }}>
                        Nominal Jasa Akta
                      </label>
                      <div
                        className="h-7 px-2 border flex items-center text-[10px] tabular-nums"
                        style={{
                          backgroundColor: v['--color-input'],
                          borderColor: v['--color-border'],
                          borderRadius: v['--radius-input'],
                        }}
                      >
                        Rp 15.000.000
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-1.5 pt-1">
                    <span
                      className="px-2.5 py-1 border text-[10px] font-medium"
                      style={{ borderColor: v['--color-border'], borderRadius: v['--radius-button'] }}
                    >
                      Simpan Draft
                    </span>
                    <span className="px-2.5 py-1 text-[10px] font-semibold" style={buttonStyleObj}>
                      Finalisasi
                    </span>
                  </div>
                </div>
              )}

              {pageMode === 'empty' && (
                <div className="p-5 border text-center space-y-2" style={cardStyleObj}>
                  {showMascot ? (
                    <div className="flex justify-center">
                      <NotaraMascot
                        mascotId={config.mascot.mascotId}
                        expression="thinking"
                        size={52}
                        accentColor={config.mascot.accentColor || tokens.primaryHex}
                        animated={mascotAnim}
                      />
                    </div>
                  ) : null}
                  <p className="text-xs font-bold">{emptyCopy.title}</p>
                  <p className="text-[10px]" style={{ color: v['--color-text-muted'] }}>
                    {emptyCopy.subtitle}
                  </p>
                  <span
                    className="inline-block px-3 py-1 text-[10px] font-semibold"
                    style={buttonStyleObj}
                  >
                    + Buat Invoice Pertama
                  </span>
                </div>
              )}

              {pageMode === 'success' && (
                <div className="p-5 border text-center space-y-2" style={cardStyleObj}>
                  {showMascot ? (
                    <div className="flex justify-center">
                      <NotaraMascot
                        mascotId={config.mascot.mascotId}
                        expression="celebrating"
                        size={54}
                        accentColor={config.mascot.accentColor || tokens.primaryHex}
                        animated={mascotAnim}
                      />
                    </div>
                  ) : (
                    <CheckCircle2
                      className="w-8 h-8 mx-auto"
                      style={{ color: v['--color-success'] }}
                      aria-hidden="true"
                    />
                  )}
                  <p className="text-xs font-bold">{successCopy.title}</p>
                  <p className="text-[10px]" style={{ color: v['--color-text-muted'] }}>
                    {successCopy.subtitle}
                  </p>
                  <p className="text-[9px]" style={{ color: v['--color-primary-text'] }}>
                    PDF resmi A4 tetap menggunakan format formal kantor notaris.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Token Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
        <span>
          Kontras Utama: <strong style={{ color: 'var(--color-text-primary)' }}>{tokens.contrastAudit.ratio.toFixed(1)}:1 ({tokens.contrastAudit.level})</strong>
        </span>
        <span>
          PDF Resmi: <strong style={{ color: 'var(--color-success)' }}>Dilindungi (Format Standar)</strong>
        </span>
      </div>
    </div>
  );
}
