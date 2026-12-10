import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  title: string;
  message: string;
}

function parseErrorMessage(error: unknown): { title: string; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? '');

  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('quota') || lower.includes('resource-exhausted')) {
        return {
          title: 'Batas Kuota Harian Cloud Firestore Tercapai',
          message:
            'Kapasitas kuota operasi Cloud Firestore untuk proyek ini sementara penuh. Silakan coba lagi setelah reset harian atau tingkatkan paket Firebase.',
        };
      }
      if (lower.includes('permission') || lower.includes('missing or insufficient permissions')) {
        return {
          title: 'Akses Data Cloud Firestore Ditolak',
          message:
            'Sesi Anda mungkin perlu dimuat ulang atau aturan keamanan menolak operasi ini. Muat ulang halaman lalu masuk kembali.',
        };
      }
      return {
        title: 'Terjadi Gangguan Koneksi Data',
        message: parsed.error,
      };
    }
  } catch {
    // Non-JSON error message
  }

  const lowerRaw = raw.toLowerCase();
  if (
    lowerRaw.includes('internal assertion failed') ||
    lowerRaw.includes('unexpected state (id: b815)') ||
    lowerRaw.includes('unexpected state (id: ca9)')
  ) {
    return {
      title: 'Koneksi Sinkronisasi Data Terganggu',
      message:
        'Sinkronisasi Cloud Firestore mengalami gangguan sementara pada tab ini. Klik Muat Ulang Halaman untuk memulihkan sesi kerja Anda.',
    };
  }

  return {
    title: 'Terjadi Kesalahan Aplikasi',
    message: raw || 'Aplikasi mengalami kendala tak terduga. Silakan muat ulang halaman.',
  };
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, title: '', message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const { title, message } = parseErrorMessage(error);
    return { hasError: true, title, message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Invoice Notaris ErrorBoundary]', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F3F6F9] text-[#172A3A] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#991B1B] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-[#172A3A]">{this.state.title}</h1>
                <p className="text-sm text-[#172A3A]/75 leading-relaxed">{this.state.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#172A3A] hover:bg-[#233D52] text-white text-sm font-medium transition-colors"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang Halaman</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
