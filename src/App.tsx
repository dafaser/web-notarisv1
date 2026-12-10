import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Scale } from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { DocumentEditorPage } from './components/DocumentEditorPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancialDashboardPage } from './components/FinancialDashboardPage';
import { InvoiceKwitansiPage } from './components/invoice-kwitansi/InvoiceKwitansiPage';
import { Layout, type AppRoute } from './components/Layout';
import { MonthlyReportPage } from './components/monthly-report/MonthlyReportPage';
import { SettingsPage, type SettingsTab } from './components/SettingsPage';
import { NotificationCenterBell } from './components/work/NotificationCenterBell';
import { WorkManagementPage } from './components/work/WorkManagementPage';
import { AppearanceProvider } from './contexts/AppearanceContext';
import { api } from './lib/api';
import { auth } from './lib/firebase';
import { firestoreStore } from './lib/firestoreStore';
import {
  invoiceKwitansiSubRouteToPath,
  parseInvoiceKwitansiLocation,
  type InvoiceKwitansiPresetFilter,
  type InvoiceKwitansiSubRoute,
  type InvoiceKwitansiTab,
} from './shared/invoiceKwitansiDomain';
import type {
  AuthAccount,
  DocumentType,
  MonthlyReportSubRoute,
  NotaryDocument,
  SettingsBundle,
  WorkDataBundle,
  WorkInvoicePrefillPayload,
  WorkReminderNotification,
  WorkSubRoute,
} from './shared/types';
import { enrichAllWorks, generateWorkReminders } from './shared/workDomain';

const DEFAULT_WORK_SUB: WorkSubRoute = { mode: 'home' };
const DEFAULT_MR_SUB: MonthlyReportSubRoute = { mode: 'home' };
const DEFAULT_IK_SUB: InvoiceKwitansiSubRoute = { mode: 'hub', tab: 'overview' };

interface ParsedAppLocation {
  route: AppRoute;
  workSubRoute: WorkSubRoute;
  monthlyReportSubRoute: MonthlyReportSubRoute;
  invoiceKwitansiSubRoute: InvoiceKwitansiSubRoute;
  redirectedFromLegacy?: boolean;
}

function parseLocationToAppState(pathname: string, search = ''): ParsedAppLocation {
  const clean = pathname.replace(/\/+$/, '') || '/';

  // Unified Invoice & Kwitansi (including legacy /dashboard, /editor, /documents/:id)
  const ikParsed = parseInvoiceKwitansiLocation(clean, search);
  if (ikParsed) {
    return {
      route: 'invoice-kwitansi',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: ikParsed.subRoute,
      redirectedFromLegacy: ikParsed.redirectedFromLegacy,
    };
  }

  if (clean === '/financial') {
    return {
      route: 'financial',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }

  if (clean === '/settings') {
    return {
      route: 'settings',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }

  if (clean === '/monthly-reports') {
    return {
      route: 'monthly-report',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: { mode: 'home' },
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean === '/monthly-reports/new') {
    return {
      route: 'monthly-report',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: { mode: 'new' },
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean === '/monthly-reports/activities') {
    return {
      route: 'monthly-report',
      workSubRoute: DEFAULT_WORK_SUB,
      monthlyReportSubRoute: { mode: 'activities' },
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean.startsWith('/monthly-reports/')) {
    const rest = clean.slice('/monthly-reports/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length === 2 && parts[1] === 'edit') {
      return {
        route: 'monthly-report',
        workSubRoute: DEFAULT_WORK_SUB,
        monthlyReportSubRoute: { mode: 'edit', reportId: decodeURIComponent(parts[0]) },
        invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
      };
    }
    if (parts.length >= 1) {
      return {
        route: 'monthly-report',
        workSubRoute: DEFAULT_WORK_SUB,
        monthlyReportSubRoute: { mode: 'detail', reportId: decodeURIComponent(parts[0]) },
        invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
      };
    }
  }

  if (clean === '/work-management') {
    return {
      route: 'work',
      workSubRoute: { mode: 'home' },
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean === '/work-management/new') {
    return {
      route: 'work',
      workSubRoute: { mode: 'new' },
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean === '/work-management/templates') {
    return {
      route: 'work',
      workSubRoute: { mode: 'templates' },
      monthlyReportSubRoute: DEFAULT_MR_SUB,
      invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
    };
  }
  if (clean.startsWith('/work-management/')) {
    const rest = clean.slice('/work-management/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length === 2 && parts[1] === 'edit') {
      return {
        route: 'work',
        workSubRoute: { mode: 'edit', workId: decodeURIComponent(parts[0]) },
        monthlyReportSubRoute: DEFAULT_MR_SUB,
        invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
      };
    }
    if (parts.length >= 1) {
      return {
        route: 'work',
        workSubRoute: { mode: 'detail', workId: decodeURIComponent(parts[0]) },
        monthlyReportSubRoute: DEFAULT_MR_SUB,
        invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
      };
    }
  }

  // Default landing page: Dasbor Keuangan (menu pertama sidebar baru)
  return {
    route: 'financial',
    workSubRoute: DEFAULT_WORK_SUB,
    monthlyReportSubRoute: DEFAULT_MR_SUB,
    invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
  };
}

function appStateToUrl(
  route: AppRoute,
  workSubRoute: WorkSubRoute,
  monthlyReportSubRoute: MonthlyReportSubRoute = DEFAULT_MR_SUB,
  invoiceKwitansiSubRoute: InvoiceKwitansiSubRoute = DEFAULT_IK_SUB,
): string {
  if (route === 'financial') return '/financial';
  if (route === 'settings') return '/settings';
  if (route === 'invoice-kwitansi') {
    return invoiceKwitansiSubRouteToPath(invoiceKwitansiSubRoute);
  }
  if (route === 'monthly-report') {
    if (monthlyReportSubRoute.mode === 'new') return '/monthly-reports/new';
    if (monthlyReportSubRoute.mode === 'activities') return '/monthly-reports/activities';
    if (monthlyReportSubRoute.mode === 'edit') {
      return `/monthly-reports/${encodeURIComponent(monthlyReportSubRoute.reportId)}/edit`;
    }
    if (monthlyReportSubRoute.mode === 'detail') {
      return `/monthly-reports/${encodeURIComponent(monthlyReportSubRoute.reportId)}`;
    }
    return '/monthly-reports';
  }
  if (workSubRoute.mode === 'new') return '/work-management/new';
  if (workSubRoute.mode === 'templates') return '/work-management/templates';
  if (workSubRoute.mode === 'edit') {
    return `/work-management/${encodeURIComponent(workSubRoute.workId)}/edit`;
  }
  if (workSubRoute.mode === 'detail') {
    return `/work-management/${encodeURIComponent(workSubRoute.workId)}`;
  }
  return '/work-management';
}

function InvoiceNotarisApp() {
  const initialParsed = parseLocationToAppState(
    typeof window !== 'undefined' ? window.location.pathname : '/financial',
    typeof window !== 'undefined' ? window.location.search : '',
  );

  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [profileFullName, setProfileFullName] = useState<string>('');
  const [route, setRoute] = useState<AppRoute>(initialParsed.route);
  const [workSubRoute, setWorkSubRoute] = useState<WorkSubRoute>(initialParsed.workSubRoute);
  const [monthlyReportSubRoute, setMonthlyReportSubRoute] = useState<MonthlyReportSubRoute>(
    initialParsed.monthlyReportSubRoute,
  );
  const [invoiceKwitansiSubRoute, setInvoiceKwitansiSubRoute] = useState<InvoiceKwitansiSubRoute>(
    initialParsed.invoiceKwitansiSubRoute,
  );
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [workPrefill, setWorkPrefill] = useState<WorkInvoicePrefillPayload | null>(null);
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  // Reminder Notifications
  const [notifications, setNotifications] = useState<WorkReminderNotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const linkedDocIdsInSessionRef = useRef<Set<string>>(new Set());

  const pushBrowserUrl = useCallback(
    (
      nextRoute: AppRoute,
      nextWorkSub: WorkSubRoute,
      nextMrSub: MonthlyReportSubRoute = DEFAULT_MR_SUB,
      nextIkSub: InvoiceKwitansiSubRoute = DEFAULT_IK_SUB,
      replace = false,
    ) => {
      if (typeof window === 'undefined') return;
      const targetUrl = appStateToUrl(nextRoute, nextWorkSub, nextMrSub, nextIkSub);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== targetUrl) {
        const stateObj = {
          route: nextRoute,
          workSubRoute: nextWorkSub,
          monthlyReportSubRoute: nextMrSub,
          invoiceKwitansiSubRoute: nextIkSub,
        };
        if (replace) {
          window.history.replaceState(stateObj, '', targetUrl);
        } else {
          window.history.pushState(stateObj, '', targetUrl);
        }
      }
    },
    [],
  );

  // Redirect legacy /dashboard cleanly on mount
  useEffect(() => {
    if (initialParsed.redirectedFromLegacy && typeof window !== 'undefined') {
      window.history.replaceState(
        {
          route: 'invoice-kwitansi',
          workSubRoute: DEFAULT_WORK_SUB,
          monthlyReportSubRoute: DEFAULT_MR_SUB,
          invoiceKwitansiSubRoute: DEFAULT_IK_SUB,
        },
        '',
        '/invoice-kwitansi?tab=overview',
      );
    }
  }, [initialParsed.redirectedFromLegacy]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocationToAppState(window.location.pathname, window.location.search);
      setRoute(parsed.route);
      setWorkSubRoute(parsed.workSubRoute);
      setMonthlyReportSubRoute(parsed.monthlyReportSubRoute);
      setInvoiceKwitansiSubRoute(parsed.invoiceKwitansiSubRoute);
      if (parsed.redirectedFromLegacy) {
        window.history.replaceState({}, '', '/invoice-kwitansi?tab=overview');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncNotificationsFromBundle = useCallback((bundle: WorkDataBundle) => {
    if (!bundle.settings.enableInAppNotifications) {
      setNotifications([]);
      return;
    }
    const enriched = enrichAllWorks({
      works: bundle.works,
      statuses: bundle.statuses,
      categories: bundle.categories,
      assignees: bundle.assignees,
      checklistsByWorkId: bundle.checklistsByWorkId,
      documentsByWorkId: bundle.documentsByWorkId,
      blockersByWorkId: bundle.blockersByWorkId,
      invoiceLinks: bundle.invoiceLinks,
      documents: bundle.documents,
      invoiceFinancials: bundle.invoiceFinancials,
      payments: bundle.payments,
      workActualCosts: bundle.workActualCosts,
      settings: bundle.settings,
    });
    const generated = generateWorkReminders({
      enrichedWorks: enriched,
      checklistsByWorkId: bundle.checklistsByWorkId,
      customEvents: bundle.calendarEvents,
      reminderStates: bundle.reminderStates,
      settings: bundle.settings,
    });
    setNotifications(generated);
  }, []);

  const notificationsInFlightRef = useRef<Promise<void> | null>(null);

  const refreshNotifications = useCallback(async () => {
    if (!auth.currentUser) {
      setNotifications([]);
      return;
    }
    if (notificationsInFlightRef.current) {
      return notificationsInFlightRef.current;
    }
    const task = (async () => {
      setLoadingNotifications(true);
      try {
        const bundle = await api.getWorkDataBundle();
        syncNotificationsFromBundle(bundle);
      } catch {
        // keep existing notifications if offline transient failure
      } finally {
        setLoadingNotifications(false);
        notificationsInFlightRef.current = null;
      }
    })();
    notificationsInFlightRef.current = task;
    return task;
  }, [syncNotificationsFromBundle]);

  useEffect(() => {
    let active = true;
    let notifTimerId: number | null = null;
    const scheduleBackgroundNotifications = () => {
      if (notifTimerId !== null) window.clearTimeout(notifTimerId);
      notifTimerId = window.setTimeout(() => {
        notifTimerId = null;
        if (active) void refreshNotifications();
      }, 1200);
    };

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;

      if (!firebaseUser) {
        if (notifTimerId !== null) {
          window.clearTimeout(notifTimerId);
          notifTimerId = null;
        }
        setAccount(null);
        setProfileFullName('');
        setNotifications([]);
        setBooting(false);
        return;
      }

      try {
        const ensured = await firestoreStore.ensureUserAccount(firebaseUser);
        if (!active) return;
        setAccount(ensured);
        try {
          const profile = await firestoreStore.getProfile(firebaseUser.uid);
          if (active) setProfileFullName(profile.fullName || '');
        } catch {
          if (active) setProfileFullName('');
        }
        const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
        if (currentPath === '/' || currentPath === '/login') {
          setRoute('financial');
          setWorkSubRoute(DEFAULT_WORK_SUB);
          window.history.replaceState({}, '', '/financial');
          scheduleBackgroundNotifications();
        } else if (currentPath === '/dashboard') {
          setRoute('invoice-kwitansi');
          setInvoiceKwitansiSubRoute(DEFAULT_IK_SUB);
          window.history.replaceState({}, '', '/invoice-kwitansi?tab=overview');
          scheduleBackgroundNotifications();
        } else if (!currentPath.startsWith('/work-management')) {
          scheduleBackgroundNotifications();
        }
      } catch (err) {
        console.error('[Notara] Gagal memuat akun Firebase:', err);
        if (active) {
          setAccount(null);
          setProfileFullName('');
        }
      } finally {
        if (active) setBooting(false);
      }
    });

    return () => {
      active = false;
      if (notifTimerId !== null) window.clearTimeout(notifTimerId);
      unsubscribe();
    };
  }, [refreshNotifications]);

  const handleAuthenticated = async (loggedInAccount: AuthAccount) => {
    setAccount(loggedInAccount);
    setRoute('financial');
    setWorkSubRoute(DEFAULT_WORK_SUB);
    setInvoiceKwitansiSubRoute(DEFAULT_IK_SUB);
    setWorkPrefill(null);
    pushBrowserUrl('financial', DEFAULT_WORK_SUB, DEFAULT_MR_SUB, DEFAULT_IK_SUB);
    try {
      const bundle = await api.getSettings();
      setProfileFullName(bundle.profile.fullName || '');
    } catch {
      setProfileFullName('');
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.logout();
    } finally {
      setAccount(null);
      setProfileFullName('');
      setWorkPrefill(null);
      setNotifications([]);
      setRoute('financial');
      setWorkSubRoute(DEFAULT_WORK_SUB);
      setInvoiceKwitansiSubRoute(DEFAULT_IK_SUB);
      setLoggingOut(false);
    }
  };

  const handleNavigate = (target: AppRoute) => {
    setWorkPrefill(null);
    if (target === 'settings') {
      setSettingsInitialTab('profile');
    }
    if (target === 'work') {
      setWorkSubRoute({ mode: 'home' });
      pushBrowserUrl('work', { mode: 'home' });
    } else if (target === 'monthly-report') {
      setMonthlyReportSubRoute({ mode: 'home' });
      pushBrowserUrl('monthly-report', workSubRoute, { mode: 'home' });
    } else if (target === 'invoice-kwitansi') {
      const hubSub: InvoiceKwitansiSubRoute = { mode: 'hub', tab: 'overview' };
      setInvoiceKwitansiSubRoute(hubSub);
      pushBrowserUrl('invoice-kwitansi', workSubRoute, monthlyReportSubRoute, hubSub);
    } else {
      pushBrowserUrl(target, workSubRoute, monthlyReportSubRoute, invoiceKwitansiSubRoute);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleWorkSubRouteChange = useCallback(
    (nextSub: WorkSubRoute) => {
      setWorkSubRoute(nextSub);
      setRoute('work');
      pushBrowserUrl('work', nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserUrl],
  );

  const handleMonthlyReportSubRouteChange = useCallback(
    (nextSub: MonthlyReportSubRoute) => {
      setMonthlyReportSubRoute(nextSub);
      setRoute('monthly-report');
      pushBrowserUrl('monthly-report', workSubRoute, nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserUrl, workSubRoute],
  );

  const handleInvoiceKwitansiTabChange = useCallback(
    (tab: InvoiceKwitansiTab, presetFilter?: InvoiceKwitansiPresetFilter) => {
      const nextSub: InvoiceKwitansiSubRoute = { mode: 'hub', tab, presetFilter };
      setInvoiceKwitansiSubRoute(nextSub);
      setRoute('invoice-kwitansi');
      pushBrowserUrl('invoice-kwitansi', workSubRoute, monthlyReportSubRoute, nextSub);
    },
    [pushBrowserUrl, workSubRoute, monthlyReportSubRoute],
  );

  const handleCreateDocument = useCallback(
    (docType: DocumentType = 'INVOICE') => {
      const nextSub: InvoiceKwitansiSubRoute = { mode: 'new', docType };
      setWorkPrefill(null);
      setEditorResetKey((k) => k + 1);
      setInvoiceKwitansiSubRoute(nextSub);
      setRoute('invoice-kwitansi');
      pushBrowserUrl('invoice-kwitansi', workSubRoute, monthlyReportSubRoute, nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserUrl, workSubRoute, monthlyReportSubRoute],
  );

  const handleOpenDocument = useCallback(
    (doc: NotaryDocument) => {
      const nextSub: InvoiceKwitansiSubRoute = { mode: 'document', documentId: doc.id };
      setWorkPrefill(null);
      setEditorResetKey((k) => k + 1);
      setInvoiceKwitansiSubRoute(nextSub);
      setRoute('invoice-kwitansi');
      pushBrowserUrl('invoice-kwitansi', workSubRoute, monthlyReportSubRoute, nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserUrl, workSubRoute, monthlyReportSubRoute],
  );

  const handleCreateDocumentFromWork = useCallback(
    (prefill: WorkInvoicePrefillPayload) => {
      const nextSub: InvoiceKwitansiSubRoute = { mode: 'new', docType: prefill.type };
      setWorkPrefill(prefill);
      setEditorResetKey((k) => k + 1);
      setInvoiceKwitansiSubRoute(nextSub);
      setRoute('invoice-kwitansi');
      pushBrowserUrl('invoice-kwitansi', workSubRoute, monthlyReportSubRoute, nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserUrl, workSubRoute, monthlyReportSubRoute],
  );

  const handleDocumentSavedForWork = async (workId: string, doc: NotaryDocument) => {
    try {
      if (!linkedDocIdsInSessionRef.current.has(doc.id)) {
        try {
          await api.linkInvoiceToWork(workId, doc.id);
        } catch {
          // If already linked cleanly or locked to same work, continue safely
        }
        linkedDocIdsInSessionRef.current.add(doc.id);
        await api.appendWorkActivity({
          workId,
          eventType: 'INVOICE_CREATED',
          newValue: `${doc.type} ${doc.letterNumber || doc.clientName}`,
          referenceId: doc.id,
          description: `${doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} dibuat dari pekerjaan (${doc.status}).`,
        });
      }
      void refreshNotifications();
    } catch {
      // Non-blocking activity sync
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    const existing = notifications.find((n) => n.id === notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
    );
    await api.saveReminderStates([
      {
        id: notificationId,
        isRead: true,
        snoozedUntil: existing?.snoozedUntil ?? null,
      },
    ]);
  };

  const handleMarkAllNotificationsRead = async () => {
    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await api.saveReminderStates(
      unread.map((n) => ({
        id: n.id,
        isRead: true,
        snoozedUntil: n.snoozedUntil ?? null,
      })),
    );
  };

  const handleSnoozeNotification = async (notificationId: string, snoozedUntilIso: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
    await api.saveReminderStates([
      {
        id: notificationId,
        isRead: true,
        snoozedUntil: snoozedUntilIso,
      },
    ]);
  };

  const handleSettingsChanged = (bundle: SettingsBundle) => {
    setProfileFullName(bundle.profile.fullName || '');
  };

  if (booting) {
    return (
      <AppearanceProvider authUid={null}>
        <div className="min-h-screen bg-[#F3F6F9] flex items-center justify-center p-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-11 h-11 rounded-2xl bg-[#172A3A] text-white flex items-center justify-center">
              <Scale className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-[#172A3A]">Memuat Notara...</p>
          </div>
        </div>
      </AppearanceProvider>
    );
  }

  if (!account) {
    return (
      <AppearanceProvider authUid={null}>
        <AuthPage onAuthenticated={handleAuthenticated} />
      </AppearanceProvider>
    );
  }

  const pageTitle =
    route === 'work'
      ? workSubRoute.mode === 'new'
        ? 'Pekerjaan Baru'
        : workSubRoute.mode === 'edit'
          ? 'Edit Pekerjaan'
          : workSubRoute.mode === 'detail'
            ? 'Detail Pekerjaan'
            : workSubRoute.mode === 'templates'
              ? 'Template Pekerjaan'
              : 'Work Management'
      : route === 'financial'
        ? 'Dasbor Keuangan'
        : route === 'monthly-report'
          ? monthlyReportSubRoute.mode === 'new'
            ? 'Buat Laporan Bulanan'
            : monthlyReportSubRoute.mode === 'detail'
              ? 'Detail Laporan Bulanan'
              : monthlyReportSubRoute.mode === 'edit'
                ? 'Edit Draft Laporan Bulanan'
                : 'Laporan Bulanan'
          : route === 'settings'
            ? 'Pengaturan'
            : invoiceKwitansiSubRoute.mode === 'new'
              ? invoiceKwitansiSubRoute.docType === 'KWITANSI'
                ? 'Buat Kwitansi Baru'
                : 'Buat Invoice Baru'
              : invoiceKwitansiSubRoute.mode === 'document'
                ? 'Detail Dokumen'
                : 'Invoice & Kwitansi';

  return (
    <AppearanceProvider authUid={account.id}>
      <Layout
        route={route}
        pageTitle={pageTitle}
        account={account}
        profileFullName={profileFullName}
        headerActions={
          <NotificationCenterBell
            notifications={notifications}
            loading={loadingNotifications}
            onRefresh={refreshNotifications}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onSnooze={handleSnoozeNotification}
            onOpenWork={(workId) => handleWorkSubRouteChange({ mode: 'detail', workId })}
          />
        }
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        isLoggingOut={loggingOut}
      >
        {route === 'financial' && <FinancialDashboardPage />}

        {route === 'work' && (
          <WorkManagementPage
            subRoute={workSubRoute}
            onChangeSubRoute={handleWorkSubRouteChange}
            onCreateDocumentFromWork={handleCreateDocumentFromWork}
            onOpenExistingDocument={handleOpenDocument}
            onOpenSettings={() => handleNavigate('settings')}
            onBundleLoaded={syncNotificationsFromBundle}
          />
        )}

        {route === 'invoice-kwitansi' && invoiceKwitansiSubRoute.mode === 'hub' && (
          <InvoiceKwitansiPage
            activeTab={invoiceKwitansiSubRoute.tab}
            presetFilter={invoiceKwitansiSubRoute.presetFilter}
            onChangeTab={handleInvoiceKwitansiTabChange}
            onCreateDocument={handleCreateDocument}
            onOpenDocument={handleOpenDocument}
            onOpenLinkedWork={(workId) =>
              handleWorkSubRouteChange({ mode: 'detail', workId })
            }
          />
        )}

        {route === 'invoice-kwitansi' && invoiceKwitansiSubRoute.mode !== 'hub' && (
          <DocumentEditorPage
            key={`${
              invoiceKwitansiSubRoute.mode === 'document'
                ? invoiceKwitansiSubRoute.documentId
                : `new-${invoiceKwitansiSubRoute.docType}`
            }-${workPrefill?.workId || 'standalone'}-${editorResetKey}`}
            documentId={
              invoiceKwitansiSubRoute.mode === 'document'
                ? invoiceKwitansiSubRoute.documentId
                : null
            }
            initialDocType={
              invoiceKwitansiSubRoute.mode === 'new'
                ? invoiceKwitansiSubRoute.docType
                : 'INVOICE'
            }
            defaultOpenMonthlySection={
              invoiceKwitansiSubRoute.mode === 'document'
                ? Boolean(invoiceKwitansiSubRoute.openMonthlySection)
                : false
            }
            workPrefill={workPrefill}
            onDocumentSavedForWork={handleDocumentSavedForWork}
            onBackToDashboard={(targetTab) => {
              if (workPrefill?.workId) {
                handleWorkSubRouteChange({
                  mode: 'detail',
                  workId: workPrefill.workId,
                  initialTab: 'keuangan',
                });
                setWorkPrefill(null);
              } else {
                const nextTab: InvoiceKwitansiTab = targetTab || 'overview';
                handleInvoiceKwitansiTabChange(nextTab);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }
            }}
            onGoToSettings={() => handleNavigate('settings')}
          />
        )}

        {route === 'monthly-report' && (
          <MonthlyReportPage
            subRoute={monthlyReportSubRoute}
            onChangeSubRoute={handleMonthlyReportSubRouteChange}
            onOpenSettings={() => {
              setSettingsInitialTab('monthly-report');
              setRoute('settings');
              pushBrowserUrl('settings', workSubRoute, monthlyReportSubRoute);
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
          />
        )}

        {route === 'settings' && (
          <SettingsPage
            initialTab={settingsInitialTab}
            onSettingsChanged={handleSettingsChanged}
          />
        )}
      </Layout>
    </AppearanceProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InvoiceNotarisApp />
    </ErrorBoundary>
  );
}
