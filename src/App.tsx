import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Scale } from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { DashboardPage } from './components/DashboardPage';
import { DocumentEditorPage } from './components/DocumentEditorPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancialDashboardPage } from './components/FinancialDashboardPage';
import { Layout, type AppRoute } from './components/Layout';
import { SettingsPage } from './components/SettingsPage';
import { api } from './lib/api';
import { auth } from './lib/firebase';
import { firestoreStore } from './lib/firestoreStore';
import type { AuthAccount, NotaryDocument, SettingsBundle } from './shared/types';

function InvoiceNotarisApp() {
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [profileFullName, setProfileFullName] = useState<string>('');
  const [route, setRoute] = useState<AppRoute>('financial');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;

      if (!firebaseUser) {
        setAccount(null);
        setProfileFullName('');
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
  }, []);

  const handleAuthenticated = async (loggedInAccount: AuthAccount) => {
    setAccount(loggedInAccount);
    setRoute('financial');
    setActiveDocId(null);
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
      setRoute('financial');
      setLoggingOut(false);
    }
  };

  const handleNavigate = (target: AppRoute) => {
    if (target === 'editor') {
      setActiveDocId(null);
      setEditorResetKey((k) => k + 1);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleCreateDocument = () => {
    setActiveDocId(null);
    setEditorResetKey((k) => k + 1);
    setRoute('editor');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenDocument = (doc: NotaryDocument) => {
    setActiveDocId(doc.id);
    setEditorResetKey((k) => k + 1);
    setRoute('editor');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSettingsChanged = (bundle: SettingsBundle) => {
    setProfileFullName(bundle.profile.fullName || '');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F3F6F9] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-2xl bg-[#172A3A] text-white flex items-center justify-center">
            <Scale className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-[#172A3A]">Memuat Notara...</p>
        </div>
      </div>
    );
  }

  if (!account) {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  const pageTitle =
    route === 'dashboard'
      ? 'Dasbor Dokumen'
      : route === 'financial'
        ? 'Dasbor Keuangan'
        : route === 'settings'
          ? 'Pengaturan'
          : activeDocId
            ? 'Detail Dokumen'
            : 'Buat Dokumen';

  return (
    <Layout
      route={route}
      pageTitle={pageTitle}
      account={account}
      profileFullName={profileFullName}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
      isLoggingOut={loggingOut}
    >
      {route === 'dashboard' && (
        <DashboardPage
          onCreateDocument={handleCreateDocument}
          onOpenDocument={handleOpenDocument}
        />
      )}

      {route === 'financial' && <FinancialDashboardPage />}

      {route === 'editor' && (
        <DocumentEditorPage
          key={`${activeDocId || 'new'}-${editorResetKey}`}
          documentId={activeDocId}
          onBackToDashboard={() => handleNavigate('dashboard')}
          onGoToSettings={() => handleNavigate('settings')}
        />
      )}

      {route === 'settings' && <SettingsPage onSettingsChanged={handleSettingsChanged} />}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InvoiceNotarisApp />
    </ErrorBoundary>
  );
}
