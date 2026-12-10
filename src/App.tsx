import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Scale } from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { DashboardPage } from './components/DashboardPage';
import { DocumentEditorPage } from './components/DocumentEditorPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancialDashboardPage } from './components/FinancialDashboardPage';
import { Layout, type AppRoute } from './components/Layout';
import { MonthlyReportPage } from './components/monthly-report/MonthlyReportPage';
import { SettingsPage, type SettingsTab } from './components/SettingsPage';
import { NotificationCenterBell } from './components/work/NotificationCenterBell';
import { WorkManagementPage } from './components/work/WorkManagementPage';
import { AppearanceProvider } from './contexts/AppearanceContext';
import { api } from './lib/api';
import { auth } from './lib/firebase';
import { firestoreStore } from './lib/firestoreStore';
import type {
  AuthAccount,
  MonthlyReportSubRoute,
  NotaryDocument,
  SettingsBundle,
  WorkDataBundle,
  WorkInvoicePrefillPayload,
  WorkReminderNotification,
  WorkSubRoute,
} from './shared/types';
import { enrichAllWorks, generateWorkReminders } from './shared/workDomain';

function parseLocationToAppState(pathname: string): {
  route: AppRoute;
  workSubRoute: WorkSubRoute;
  monthlyReportSubRoute: MonthlyReportSubRoute;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const defaultMr: MonthlyReportSubRoute = { mode: 'home' };
  if (clean === '/dashboard') {
    return { route: 'dashboard', workSubRoute: { mode: 'home' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean === '/financial') {
    return { route: 'financial', workSubRoute: { mode: 'home' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean === '/editor') {
    return { route: 'editor', workSubRoute: { mode: 'home' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean === '/settings') {
    return { route: 'settings', workSubRoute: { mode: 'home' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean === '/monthly-reports') {
    return {
      route: 'monthly-report',
      workSubRoute: { mode: 'home' },
      monthlyReportSubRoute: { mode: 'home' },
    };
  }
  if (clean === '/monthly-reports/new') {
    return {
      route: 'monthly-report',
      workSubRoute: { mode: 'home' },
      monthlyReportSubRoute: { mode: 'new' },
    };
  }
  if (clean === '/monthly-reports/activities') {
    return {
      route: 'monthly-report',
      workSubRoute: { mode: 'home' },
      monthlyReportSubRoute: { mode: 'activities' },
    };
  }
  if (clean.startsWith('/monthly-reports/')) {
    const rest = clean.slice('/monthly-reports/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length === 2 && parts[1] === 'edit') {
      return {
        route: 'monthly-report',
        workSubRoute: { mode: 'home' },
        monthlyReportSubRoute: { mode: 'edit', reportId: decodeURIComponent(parts[0]) },
      };
    }
    if (parts.length >= 1) {
      return {
        route: 'monthly-report',
        workSubRoute: { mode: 'home' },
        monthlyReportSubRoute: { mode: 'detail', reportId: decodeURIComponent(parts[0]) },
      };
    }
  }
  if (clean === '/work-management/new') {
    return { route: 'work', workSubRoute: { mode: 'new' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean === '/work-management/templates') {
    return { route: 'work', workSubRoute: { mode: 'templates' }, monthlyReportSubRoute: defaultMr };
  }
  if (clean.startsWith('/work-management/')) {
    const rest = clean.slice('/work-management/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length === 2 && parts[1] === 'edit') {
      return {
        route: 'work',
        workSubRoute: { mode: 'edit', workId: decodeURIComponent(parts[0]) },
        monthlyReportSubRoute: defaultMr,
      };
    }
    if (parts.length >= 1) {
      return {
        route: 'work',
        workSubRoute: { mode: 'detail', workId: decodeURIComponent(parts[0]) },
        monthlyReportSubRoute: defaultMr,
      };
    }
  }
  return { route: 'work', workSubRoute: { mode: 'home' }, monthlyReportSubRoute: defaultMr };
}

function appStateToPath(
  route: AppRoute,
  workSubRoute: WorkSubRoute,
  monthlyReportSubRoute: MonthlyReportSubRoute = { mode: 'home' },
): string {
  if (route === 'dashboard') return '/dashboard';
  if (route === 'financial') return '/financial';
  if (route === 'editor') return '/editor';
  if (route === 'settings') return '/settings';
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
    typeof window !== 'undefined' ? window.location.pathname : '/work-management',
  );

  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [profileFullName, setProfileFullName] = useState<string>('');
  const [route, setRoute] = useState<AppRoute>(initialParsed.route);
  const [workSubRoute, setWorkSubRoute] = useState<WorkSubRoute>(initialParsed.workSubRoute);
  const [monthlyReportSubRoute, setMonthlyReportSubRoute] = useState<MonthlyReportSubRoute>(
    initialParsed.monthlyReportSubRoute,
  );
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [workPrefill, setWorkPrefill] = useState<WorkInvoicePrefillPayload | null>(null);
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  // Reminder Notifications
  const [notifications, setNotifications] = useState<WorkReminderNotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const linkedDocIdsInSessionRef = useRef<Set<string>>(new Set());

  const pushBrowserPath = useCallback(
    (
      nextRoute: AppRoute,
      nextWorkSub: WorkSubRoute,
      nextMrSub: MonthlyReportSubRoute = { mode: 'home' },
    ) => {
      if (typeof window === 'undefined') return;
      const targetPath = appStateToPath(nextRoute, nextWorkSub, nextMrSub);
      if (window.location.pathname !== targetPath) {
        window.history.pushState(
          { route: nextRoute, workSubRoute: nextWorkSub, monthlyReportSubRoute: nextMrSub },
          '',
          targetPath,
        );
      }
    },
    [],
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocationToAppState(window.location.pathname);
      setRoute(parsed.route);
      setWorkSubRoute(parsed.workSubRoute);
      setMonthlyReportSubRoute(parsed.monthlyReportSubRoute);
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
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;

      if (!firebaseUser) {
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
          setRoute('work');
          setWorkSubRoute({ mode: 'home' });
          window.history.replaceState({}, '', '/work-management');
        } else if (!currentPath.startsWith('/work-management')) {
          void refreshNotifications();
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
      unsubscribe();
    };
  }, [refreshNotifications]);

  const handleAuthenticated = async (loggedInAccount: AuthAccount) => {
    setAccount(loggedInAccount);
    setRoute('work');
    setWorkSubRoute({ mode: 'home' });
    setActiveDocId(null);
    setWorkPrefill(null);
    pushBrowserPath('work', { mode: 'home' });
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
      setActiveDocId(null);
      setWorkPrefill(null);
      setNotifications([]);
      setRoute('work');
      setWorkSubRoute({ mode: 'home' });
      setLoggingOut(false);
    }
  };

  const handleNavigate = (target: AppRoute) => {
    if (target === 'editor') {
      setActiveDocId(null);
      setWorkPrefill(null);
      setEditorResetKey((k) => k + 1);
    }
    if (target === 'settings') {
      setSettingsInitialTab('profile');
    }
    if (target === 'work') {
      setWorkSubRoute({ mode: 'home' });
      pushBrowserPath('work', { mode: 'home' });
    } else if (target === 'monthly-report') {
      setMonthlyReportSubRoute({ mode: 'home' });
      pushBrowserPath('monthly-report', workSubRoute, { mode: 'home' });
    } else {
      pushBrowserPath(target, workSubRoute, monthlyReportSubRoute);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleWorkSubRouteChange = useCallback(
    (nextSub: WorkSubRoute) => {
      setWorkSubRoute(nextSub);
      setRoute('work');
      pushBrowserPath('work', nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserPath],
  );

  const handleMonthlyReportSubRouteChange = useCallback(
    (nextSub: MonthlyReportSubRoute) => {
      setMonthlyReportSubRoute(nextSub);
      setRoute('monthly-report');
      pushBrowserPath('monthly-report', workSubRoute, nextSub);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushBrowserPath, workSubRoute],
  );

  const handleCreateDocument = () => {
    setActiveDocId(null);
    setWorkPrefill(null);
    setEditorResetKey((k) => k + 1);
    setRoute('editor');
    pushBrowserPath('editor', workSubRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenDocument = (doc: NotaryDocument) => {
    setActiveDocId(doc.id);
    setWorkPrefill(null);
    setEditorResetKey((k) => k + 1);
    setRoute('editor');
    pushBrowserPath('editor', workSubRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleCreateDocumentFromWork = (prefill: WorkInvoicePrefillPayload) => {
    setActiveDocId(null);
    setWorkPrefill(prefill);
    setEditorResetKey((k) => k + 1);
    setRoute('editor');
    pushBrowserPath('editor', workSubRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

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
      : route === 'dashboard'
        ? 'Dasbor Dokumen'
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
              : activeDocId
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

        {route === 'dashboard' && (
          <DashboardPage
            onCreateDocument={handleCreateDocument}
            onOpenDocument={handleOpenDocument}
          />
        )}

        {route === 'financial' && <FinancialDashboardPage />}

        {route === 'editor' && (
          <DocumentEditorPage
            key={`${activeDocId || 'new'}-${workPrefill?.workId || 'standalone'}-${editorResetKey}`}
            documentId={activeDocId}
            workPrefill={workPrefill}
            onDocumentSavedForWork={handleDocumentSavedForWork}
            onBackToDashboard={() => {
              if (workPrefill?.workId) {
                handleWorkSubRouteChange({
                  mode: 'detail',
                  workId: workPrefill.workId,
                  initialTab: 'keuangan',
                });
                setWorkPrefill(null);
              } else {
                handleNavigate('dashboard');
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
              pushBrowserPath('settings', workSubRoute, monthlyReportSubRoute);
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
