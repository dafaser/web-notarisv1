import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  formatIndonesianLongDate,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
} from '../shared/domain';
import { formatIndonesianPercent, PAYMENT_STATUS_LABELS } from '../shared/financialDomain';
import type {
  EnrichedWorkItem,
  NotaryProfile,
  WorkActivity,
  WorkActualCost,
  WorkBlocker,
  WorkChecklistItem,
  WorkDocument,
  WorkNote,
  WorkPerformanceAnalytics,
} from '../shared/types';
import {
  CHECKLIST_STATUS_LABELS,
  DEADLINE_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
  WORK_ACTIVITY_LABELS,
  WORK_PRIORITY_LABELS,
  type WorkDashboardComputed,
} from '../shared/workDomain';
import { buildMultiSheetXlsxBytes } from './financialExport';

export type WorkExcelSheetKey =
  | 'executive_summary'
  | 'work_list'
  | 'progress_checklist'
  | 'document_completeness'
  | 'work_financial_recap'
  | 'actual_costs_budget'
  | 'performance_analytics'
  | 'blockers_activities';

export const ALL_WORK_EXCEL_SHEETS: Array<{ key: WorkExcelSheetKey; label: string }> = [
  { key: 'executive_summary', label: 'Ringkasan Eksekutif' },
  { key: 'work_list', label: 'Daftar Pekerjaan' },
  { key: 'progress_checklist', label: 'Progress & Checklist' },
  { key: 'document_completeness', label: 'Kelengkapan Dokumen' },
  { key: 'work_financial_recap', label: 'Rekap Finansial Pekerjaan' },
  { key: 'actual_costs_budget', label: 'Biaya Modal Aktual & Anggaran' },
  { key: 'performance_analytics', label: 'Analisis Performa Kerja' },
  { key: 'blockers_activities', label: 'Kendala & Aktivitas' },
];

export interface WorkExportOptions {
  selectedSheets: Set<WorkExcelSheetKey>;
  includeFinancial: boolean;
  includeClientContact: boolean;
}

type Cell = string | number;

function toSafePdfText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .trim();
}

function truncateText(raw: string, maxLen: number): string {
  const clean = toSafePdfText(raw);
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 3))}...`;
}

export function buildWorkExcelReportBytes(params: {
  profile: NotaryProfile;
  computed: WorkDashboardComputed;
  worksForReport: EnrichedWorkItem[];
  checklistsByWorkId: Record<string, WorkChecklistItem[]>;
  documentsByWorkId: Record<string, WorkDocument[]>;
  blockersByWorkId: Record<string, WorkBlocker[]>;
  activitiesByWorkId: Record<string, WorkActivity[]>;
  workActualCosts: WorkActualCost[];
  options: WorkExportOptions;
}): Uint8Array {
  const {
    profile,
    computed,
    worksForReport,
    checklistsByWorkId,
    documentsByWorkId,
    blockersByWorkId,
    activitiesByWorkId,
    workActualCosts,
    options,
  } = params;

  const sheets: Array<{ name: string; rows: Cell[][] }> = [];
  const notaryName = profile.fullName || 'Kantor Notaris';
  const workIdsSet = new Set(worksForReport.map((e) => e.work.id));

  if (options.selectedSheets.has('executive_summary')) {
    const rows: Cell[][] = [
      ['LAPORAN WORK MANAGEMENT — INTERNAL'],
      ['Kantor Notaris', notaryName],
      ['Periode Filter', computed.rangeLabel],
      ['Tanggal Ekspor (WIB)', formatIndonesianLongDate(getJakartaTodayIso())],
      [],
      ['Indikator Kinerja (KPI)', 'Nilai'],
      ['Total Pekerjaan (Periode)', computed.kpis.total_works.value ?? 0],
      ['Pekerjaan Aktif', computed.kpis.active_works.value ?? 0],
      ['Pekerjaan Baru', computed.kpis.new_works.value ?? 0],
      ['Dalam Proses', computed.kpis.in_progress_works.value ?? 0],
      ['Menunggu Berkas', computed.kpis.waiting_docs_works.value ?? 0],
      ['Menunggu Pihak Eksternal', computed.kpis.waiting_external_works.value ?? 0],
      ['Siap Diserahkan', computed.kpis.ready_handover_works.value ?? 0],
      ['Pekerjaan Selesai (Periode)', computed.kpis.completed_works.value ?? 0],
      ['Melewati Deadline', computed.kpis.overdue_works.value ?? 0],
      ['Pekerjaan Ditunda', computed.kpis.on_hold_works.value ?? 0],
      [
        'Rata-rata Durasi Penyelesaian (Hari)',
        computed.analytics.avgCompletionDays === null
          ? '—'
          : Number(computed.analytics.avgCompletionDays.toFixed(1)),
      ],
      [
        'Median Durasi Penyelesaian (Hari)',
        computed.analytics.medianCompletionDays === null
          ? '—'
          : Number(computed.analytics.medianCompletionDays.toFixed(1)),
      ],
      [
        'On-Time Completion Rate (%)',
        computed.analytics.onTimeRatePercent === null
          ? '—'
          : Number(computed.analytics.onTimeRatePercent.toFixed(1)),
      ],
    ];
    if (options.includeFinancial) {
      rows.push(
        ['Total Nilai Pekerjaan (Estimasi/Disepakati)', computed.kpis.total_service_value.value ?? 0],
        ['Total Estimasi Modal Pekerjaan', computed.analytics.totalEstimatedCost],
        ['Total Realisasi Modal Pekerjaan', computed.analytics.totalActualCost],
      );
    }
    sheets.push({ name: 'Ringkasan Eksekutif', rows });
  }

  if (options.selectedSheets.has('work_list')) {
    const header: Cell[] = [
      'Nomor Pekerjaan',
      'Nama Pekerjaan',
      'Nama Klien',
      ...(options.includeClientContact ? ['PIC Klien', 'Telepon Klien', 'Email Klien'] : []),
      'Jenis Layanan',
      'Tanggal Masuk',
      'Tanggal Mulai',
      'Target Selesai',
      'Tanggal Selesai',
      'Status',
      'Status Deadline',
      'Prioritas',
      'PIC Internal',
      'Progress (%)',
      'Dokumen Terverifikasi / Total',
      'Kendala Terbuka',
      ...(options.includeFinancial
        ? ['Nilai Jasa Efektif', 'Total Invoice Final', 'Total Dibayar', 'Sisa Piutang']
        : []),
    ];

    const rows: Cell[][] = [header];
    for (const item of worksForReport) {
      const w = item.work;
      const base: Cell[] = [
        w.workNumber,
        w.workName,
        w.clientSnapshot.name,
        ...(options.includeClientContact
          ? [w.clientSnapshot.contactPerson || '—', w.clientSnapshot.phone || '—', w.clientSnapshot.email || '—']
          : []),
        w.workCategoryNameSnapshot,
        w.receivedDate,
        w.startDate || '—',
        w.targetDate || '—',
        w.completedAt || '—',
        item.status.name,
        DEADLINE_STATUS_LABELS[item.deadlineStatus],
        WORK_PRIORITY_LABELS[w.priority],
        item.assignee?.name || 'Belum Ditentukan',
        item.progressPercent,
        `${item.docVerifiedCount}/${item.docTotalCount}`,
        item.openBlockerCount,
      ];
      if (options.includeFinancial) {
        base.push(
          item.financialSummary.effectiveServiceValue,
          item.financialSummary.totalInvoiceFinal,
          item.financialSummary.paymentsReceived,
          item.financialSummary.remainingReceivable,
        );
      }
      rows.push(base);
    }
    sheets.push({ name: 'Daftar Pekerjaan', rows });
  }

  if (options.selectedSheets.has('progress_checklist')) {
    const rows: Cell[][] = [
      [
        'Nomor Pekerjaan',
        'Nama Pekerjaan',
        'Tahap / Grup',
        'Judul Checklist',
        'Wajib',
        'Perlu Verifikasi',
        'Status Checklist',
        'Target',
        'Tanggal Selesai',
        'Jumlah Dokumen Tertaut',
        'Catatan',
      ],
    ];
    for (const item of worksForReport) {
      const list = checklistsByWorkId[item.work.id] || [];
      for (const c of list) {
        rows.push([
          item.work.workNumber,
          item.work.workName,
          c.groupName,
          c.title,
          c.isRequired ? 'Ya' : 'Tidak',
          c.requiresVerification ? 'Ya' : 'Tidak',
          CHECKLIST_STATUS_LABELS[c.status],
          c.dueDate || '—',
          c.completedAt || '—',
          c.documentRefs.length,
          c.notes || '',
        ]);
      }
    }
    sheets.push({ name: 'Progress & Checklist', rows });
  }

  if (options.selectedSheets.has('document_completeness')) {
    const rows: Cell[][] = [
      [
        'Nomor Pekerjaan',
        'Nama Pekerjaan',
        'Nama Dokumen',
        'Kategori Dokumen',
        'Folder',
        'Versi Aktif',
        'Ukuran (KB)',
        'Status Verifikasi',
        'Catatan Verifikasi',
        'Tanggal Diunggah',
      ],
    ];
    for (const item of worksForReport) {
      const docs = (documentsByWorkId[item.work.id] || []).filter((d) => !d.isArchived);
      const folderMap = new Map(item.work.folderStructure.map((f) => [f.id, f.name]));
      for (const d of docs) {
        rows.push([
          item.work.workNumber,
          item.work.workName,
          d.displayName,
          d.categoryNameSnapshot,
          folderMap.get(d.folderId) || d.folderId,
          `v${d.currentVersionNumber}`,
          Math.max(1, Math.round(d.fileSize / 1024)),
          VERIFICATION_STATUS_LABELS[d.verificationStatus],
          d.verificationNotes || '',
          d.createdAt.slice(0, 10),
        ]);
      }
    }
    sheets.push({ name: 'Kelengkapan Dokumen', rows });
  }

  if (options.selectedSheets.has('work_financial_recap') && options.includeFinancial) {
    const rows: Cell[][] = [
      [
        'Nomor Pekerjaan',
        'Nama Pekerjaan',
        'Klien',
        'Nilai Jasa Estimasi',
        'Nilai Jasa Disepakati',
        'Total Invoice Final',
        'Invoice Draft (Belum Omzet)',
        'Nilai Belum Ditagihkan',
        'Estimasi Biaya Modal',
        'Modal Aktual (Invoice + Langsung)',
        'Status Anggaran',
        'Pembayaran Diterima',
        'Sisa Piutang',
        'Keuntungan Pekerjaan (Invoice - Modal)',
        'Margin (%)',
      ],
    ];
    for (const item of worksForReport) {
      const fs = item.financialSummary;
      rows.push([
        item.work.workNumber,
        item.work.workName,
        item.work.clientSnapshot.name,
        fs.estimatedServiceValue,
        fs.agreedServiceValue ?? 0,
        fs.totalInvoiceFinal,
        fs.totalInvoiceDraft,
        fs.unbilledValue,
        fs.estimatedModalCost,
        fs.totalActualModalCost,
        fs.budgetStatus === 'OVER_BUDGET'
          ? 'Melebihi Anggaran'
          : fs.budgetStatus === 'NEAR_LIMIT'
            ? 'Mendekati Batas'
            : fs.budgetStatus === 'NORMAL'
              ? 'Sesuai Anggaran'
              : 'Belum Ada Anggaran',
        fs.paymentsReceived,
        fs.remainingReceivable,
        fs.invoiceBasedProfit,
        fs.profitMarginPercent === null ? '—' : Number(fs.profitMarginPercent.toFixed(1)),
      ]);
    }
    sheets.push({ name: 'Rekap Finansial Pekerjaan', rows });
  }

  if (options.selectedSheets.has('actual_costs_budget') && options.includeFinancial) {
    const rows: Cell[][] = [
      [
        'Nomor Pekerjaan',
        'Nama Pekerjaan',
        'Tanggal Pengeluaran',
        'Kategori Modal',
        'Nama Pengeluaran',
        'Nominal',
        'Teralokasi ke Invoice',
        'Status Alokasi',
        'Metode Pembayaran',
        'Catatan',
      ],
    ];
    const workMap = new Map(worksForReport.map((e) => [e.work.id, e.work]));
    for (const c of workActualCosts) {
      if (!workIdsSet.has(c.workId)) continue;
      const w = workMap.get(c.workId);
      const allocatedSum = c.allocations.reduce((s, a) => s + a.amount, 0);
      rows.push([
        w?.workNumber || c.workId,
        w?.workName || '—',
        c.expenseDate,
        c.categoryName,
        c.name,
        c.amount,
        allocatedSum,
        c.costStatus,
        c.paymentMethod,
        c.note || '',
      ]);
    }
    sheets.push({ name: 'Biaya Modal Aktual & Anggaran', rows });
  }

  if (options.selectedSheets.has('performance_analytics')) {
    const a: WorkPerformanceAnalytics = computed.analytics;
    const rows: Cell[][] = [
      ['ANALISIS PERFORMA KERJA & PRODUKTIVITAS'],
      ['Periode', computed.rangeLabel],
      [],
      ['Ringkasan Durasi & SLA'],
      ['Pekerjaan Aktif', a.activeCount],
      ['Backlog Belum Mulai', a.backlogCount],
      ['Rata-rata Durasi Selesai (Hari)', a.avgCompletionDays === null ? '—' : Number(a.avgCompletionDays.toFixed(1))],
      ['Median Durasi Selesai (Hari)', a.medianCompletionDays === null ? '—' : Number(a.medianCompletionDays.toFixed(1))],
      ['On-Time Completion Rate (%)', a.onTimeRatePercent === null ? '—' : Number(a.onTimeRatePercent.toFixed(1))],
      ['Pekerjaan Terlambat Aktif', a.overdueCount],
      ['Rata-rata Keterlambatan (Hari)', a.avgOverdueDays === null ? '—' : Number(a.avgOverdueDays.toFixed(1))],
      [],
      ['Distribusi Beban Kerja PIC', 'Aktif', 'Selesai', 'Terlambat', 'Rata-rata Selesai (Hari)'],
      ...a.picDistribution.map((p) => [
        p.assigneeName,
        p.activeCount,
        p.completedCount,
        p.overdueCount,
        p.avgCompletionDays === null ? '—' : Number(p.avgCompletionDays.toFixed(1)),
      ]),
      [],
      ['Rata-rata Durasi per Tahapan Status', 'Rata-rata Hari', 'Jumlah Sampel'],
      ...a.avgDurationPerStatus.map((s) => [s.statusName, Number(s.avgDays.toFixed(1)), s.sampleCount]),
    ];
    sheets.push({ name: 'Analisis Performa Kerja', rows });
  }

  if (options.selectedSheets.has('blockers_activities')) {
    const rows: Cell[][] = [
      ['Tipe', 'Nomor Pekerjaan', 'Nama Pekerjaan', 'Tanggal', 'Judul / Jenis Event', 'Detail / Deskripsi', 'Status'],
    ];
    for (const item of worksForReport) {
      const blockers = blockersByWorkId[item.work.id] || [];
      for (const b of blockers) {
        rows.push([
          'Kendala',
          item.work.workNumber,
          item.work.workName,
          b.occurredDate,
          b.title,
          `${b.cause} — ${b.description}`,
          b.status,
        ]);
      }
      const acts = activitiesByWorkId[item.work.id] || [];
      for (const act of acts) {
        rows.push([
          'Aktivitas',
          item.work.workNumber,
          item.work.workName,
          act.createdAt.slice(0, 10),
          WORK_ACTIVITY_LABELS[act.eventType] || act.eventType,
          act.description,
          'Tercatat',
        ]);
      }
    }
    sheets.push({ name: 'Kendala & Aktivitas', rows });
  }

  return buildMultiSheetXlsxBytes(sheets);
}

function escapeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildWorkCsvString(
  works: EnrichedWorkItem[],
  includeFinancial: boolean,
  includeClientContact: boolean,
): string {
  const headers: string[] = [
    'Nomor Pekerjaan',
    'Nama Pekerjaan',
    'Nama Klien',
    ...(includeClientContact ? ['PIC Klien', 'Telepon', 'Email'] : []),
    'Jenis Layanan',
    'Tanggal Masuk',
    'Target Selesai',
    'Tanggal Selesai',
    'Status',
    'Deadline Status',
    'Prioritas',
    'PIC',
    'Progress (%)',
    'Dokumen Terverifikasi',
    'Total Dokumen',
    ...(includeFinancial
      ? ['Nilai Jasa', 'Total Invoice Final', 'Total Dibayar', 'Sisa Piutang', 'Status Pembayaran']
      : []),
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const item of works) {
    const w = item.work;
    const payStatus =
      item.financialSummary.linkedInvoices.length === 0
        ? 'Belum Ditagihkan'
        : item.financialSummary.remainingReceivable === 0 && item.financialSummary.totalInvoiceFinal > 0
          ? PAYMENT_STATUS_LABELS.LUNAS
          : item.financialSummary.paymentsReceived > 0
            ? PAYMENT_STATUS_LABELS.DIBAYAR_SEBAGIAN
            : PAYMENT_STATUS_LABELS.BELUM_DIBAYAR;

    const row: Array<string | number> = [
      w.workNumber,
      w.workName,
      w.clientSnapshot.name,
      ...(includeClientContact
        ? [w.clientSnapshot.contactPerson || '', w.clientSnapshot.phone || '', w.clientSnapshot.email || '']
        : []),
      w.workCategoryNameSnapshot,
      w.receivedDate,
      w.targetDate || '',
      w.completedAt || '',
      item.status.name,
      DEADLINE_STATUS_LABELS[item.deadlineStatus],
      WORK_PRIORITY_LABELS[w.priority],
      item.assignee?.name || 'Belum Ditentukan',
      item.progressPercent,
      item.docVerifiedCount,
      item.docTotalCount,
      ...(includeFinancial
        ? [
            item.financialSummary.effectiveServiceValue,
            item.financialSummary.totalInvoiceFinal,
            item.financialSummary.paymentsReceived,
            item.financialSummary.remainingReceivable,
            payStatus,
          ]
        : []),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export async function buildWorkReportPdfBytes(params: {
  profile: NotaryProfile;
  computed: WorkDashboardComputed;
  worksForReport: EnrichedWorkItem[];
  includeFinancial: boolean;
}): Promise<Uint8Array> {
  const { profile, computed, worksForReport, includeFinancial } = params;
  const pdf = await PDFDocument.create();
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 841.89; // A4 Landscape
  const pageHeight = 595.28;
  const margin = 40;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  // Header
  page.drawText('LAPORAN WORK MANAGEMENT — INTERNAL', {
    x: margin,
    y,
    size: 14,
    font: fontBold,
    color: rgb(0.09, 0.16, 0.23),
  });
  y -= 18;
  page.drawText(
    toSafePdfText(`${profile.fullName || 'Kantor Notaris'}  |  Periode: ${computed.rangeLabel}  |  Dicetak: ${formatIndonesianLongDate(getJakartaTodayIso())}`),
    {
      x: margin,
      y,
      size: 9,
      font: fontRegular,
      color: rgb(0.3, 0.35, 0.4),
    },
  );
  y -= 12;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 1,
    color: rgb(0.2, 0.3, 0.4),
  });
  y -= 18;

  // KPI strip
  const kpiPairs: Array<[string, string]> = [
    ['Total Pekerjaan', computed.kpis.total_works.formatted],
    ['Aktif', computed.kpis.active_works.formatted],
    ['Selesai', computed.kpis.completed_works.formatted],
    ['Terlambat', computed.kpis.overdue_works.formatted],
    ['On-Time Rate', computed.kpis.on_time_rate.formatted],
    ['Avg Durasi', computed.kpis.avg_completion_days.formatted],
  ];
  if (includeFinancial) {
    kpiPairs.push(['Nilai Jasa', computed.kpis.total_service_value.formatted]);
  }
  const boxW = (pageWidth - margin * 2) / kpiPairs.length;
  kpiPairs.forEach(([lbl, val], i) => {
    const bx = margin + i * boxW;
    page.drawRectangle({
      x: bx + 2,
      y: y - 34,
      width: boxW - 4,
      height: 36,
      color: rgb(0.95, 0.97, 0.98),
      borderColor: rgb(0.82, 0.86, 0.9),
      borderWidth: 0.6,
    });
    page.drawText(truncateText(lbl, 20), {
      x: bx + 7,
      y: y - 12,
      size: 7.5,
      font: fontRegular,
      color: rgb(0.35, 0.4, 0.45),
    });
    page.drawText(truncateText(val, 22), {
      x: bx + 7,
      y: y - 27,
      size: 10,
      font: fontBold,
      color: rgb(0.07, 0.41, 0.37),
    });
  });
  y -= 52;

  // Table header
  const drawTableHeader = () => {
    page.drawRectangle({
      x: margin,
      y: y - 18,
      width: pageWidth - margin * 2,
      height: 20,
      color: rgb(0.84, 0.91, 0.98),
    });
    const cols = includeFinancial
      ? [
          { label: 'No. Pekerjaan', x: margin + 4 },
          { label: 'Pekerjaan', x: margin + 96 },
          { label: 'Klien', x: margin + 236 },
          { label: 'Layanan', x: margin + 350 },
          { label: 'Target', x: margin + 455 },
          { label: 'Status', x: margin + 520 },
          { label: 'Prog.', x: margin + 615 },
          { label: 'Invoice Final', x: margin + 662 },
        ]
      : [
          { label: 'No. Pekerjaan', x: margin + 4 },
          { label: 'Pekerjaan', x: margin + 104 },
          { label: 'Klien', x: margin + 275 },
          { label: 'Layanan', x: margin + 410 },
          { label: 'Target', x: margin + 535 },
          { label: 'Status', x: margin + 605 },
          { label: 'Progress', x: margin + 705 },
        ];
    cols.forEach((c) => {
      page.drawText(c.label, {
        x: c.x,
        y: y - 12,
        size: 8,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.16),
      });
    });
    y -= 20;
  };

  drawTableHeader();

  for (const item of worksForReport) {
    if (y - 18 < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawTableHeader();
    }
    const w = item.work;
    page.drawLine({
      start: { x: margin, y: y - 16 },
      end: { x: pageWidth - margin, y: y - 16 },
      thickness: 0.4,
      color: rgb(0.85, 0.88, 0.92),
    });

    if (includeFinancial) {
      page.drawText(truncateText(w.workNumber, 18), { x: margin + 4, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(w.workName, 28), { x: margin + 96, y: y - 11, size: 7.5, font: fontBold, color: rgb(0.09, 0.16, 0.23) });
      page.drawText(truncateText(w.clientSnapshot.name, 22), { x: margin + 236, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(w.workCategoryNameSnapshot, 20), { x: margin + 350, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(w.targetDate ? formatIndonesianShortDate(w.targetDate) : '—', { x: margin + 455, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(item.status.name, 18), { x: margin + 520, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(`${item.progressPercent}%`, { x: margin + 615, y: y - 11, size: 7.5, font: fontBold, color: rgb(0.07, 0.41, 0.37) });
      page.drawText(formatRupiah(item.financialSummary.totalInvoiceFinal), { x: margin + 662, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
    } else {
      page.drawText(truncateText(w.workNumber, 18), { x: margin + 4, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(w.workName, 34), { x: margin + 104, y: y - 11, size: 7.5, font: fontBold, color: rgb(0.09, 0.16, 0.23) });
      page.drawText(truncateText(w.clientSnapshot.name, 25), { x: margin + 275, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(w.workCategoryNameSnapshot, 24), { x: margin + 410, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(w.targetDate ? formatIndonesianShortDate(w.targetDate) : '—', { x: margin + 535, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(truncateText(item.status.name, 20), { x: margin + 605, y: y - 11, size: 7.5, font: fontRegular, color: rgb(0.1, 0.15, 0.2) });
      page.drawText(`${item.progressPercent}%`, { x: margin + 705, y: y - 11, size: 7.5, font: fontBold, color: rgb(0.07, 0.41, 0.37) });
    }
    y -= 16;
  }

  ensureSpace(24);
  y -= 8;
  page.drawText(`Total pekerjaan ditampilkan: ${worksForReport.length}`, {
    x: margin,
    y,
    size: 8.5,
    font: fontBold,
    color: rgb(0.2, 0.25, 0.3),
  });

  return pdf.save();
}

export async function buildSingleWorkSummaryPdfBytes(params: {
  profile: NotaryProfile;
  enriched: EnrichedWorkItem;
  checklists: WorkChecklistItem[];
  documents: WorkDocument[];
  blockers: WorkBlocker[];
  notes: WorkNote[];
  toggles: {
    includeFinancial: boolean;
    includeCapitalCosts: boolean;
    includeInternalNotes: boolean;
  };
}): Promise<Uint8Array> {
  const { profile, enriched, checklists, documents, blockers, notes, toggles } = params;
  const w = enriched.work;
  const pdf = await PDFDocument.create();
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4 Portrait
  const pageHeight = 841.89;
  const margin = 44;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const checkPage = (needed = 24) => {
    if (y - needed < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawSectionHeading = (title: string) => {
    checkPage(32);
    y -= 8;
    page.drawText(toSafePdfText(title), {
      x: margin,
      y,
      size: 11,
      font: fontBold,
      color: rgb(0.07, 0.41, 0.37),
    });
    y -= 5;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 0.75,
      color: rgb(0.75, 0.82, 0.88),
    });
    y -= 14;
  };

  const drawKeyVal = (k: string, v: string) => {
    checkPage(16);
    page.drawText(toSafePdfText(k), { x: margin, y, size: 9, font: fontRegular, color: rgb(0.35, 0.4, 0.48) });
    page.drawText(truncateText(v, 70), { x: margin + 150, y, size: 9, font: fontBold, color: rgb(0.09, 0.16, 0.23) });
    y -= 15;
  };

  page.drawText('RINGKASAN PEKERJAAN NOTARIS', {
    x: margin,
    y,
    size: 15,
    font: fontBold,
    color: rgb(0.09, 0.16, 0.23),
  });
  y -= 16;
  page.drawText(toSafePdfText(`${profile.fullName || 'Kantor Notaris'}  |  Nomor: ${w.workNumber}`), {
    x: margin,
    y,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.3, 0.35, 0.42),
  });
  y -= 16;

  drawSectionHeading('Informasi Pekerjaan');
  drawKeyVal('Nama Pekerjaan', w.workName);
  drawKeyVal('Jenis Layanan', w.workCategoryNameSnapshot);
  drawKeyVal('Klien', w.clientSnapshot.name);
  drawKeyVal('PIC Internal', enriched.assignee?.name || 'Belum Ditentukan');
  drawKeyVal('Status & Prioritas', `${enriched.status.name} (${WORK_PRIORITY_LABELS[w.priority]})`);
  drawKeyVal('Tanggal Masuk', formatIndonesianLongDate(w.receivedDate));
  drawKeyVal('Target Penyelesaian', w.targetDate ? formatIndonesianLongDate(w.targetDate) : 'Belum ditetapkan');
  drawKeyVal('Progress Checklist', `${enriched.progressPercent}% (${enriched.progressCompletedCount}/${enriched.progressApplicableCount} langkah)`);
  drawKeyVal('Kelengkapan Dokumen', `${enriched.docVerifiedCount}/${enriched.docTotalCount} terverifikasi`);

  if (toggles.includeFinancial) {
    const fs = enriched.financialSummary;
    drawSectionHeading('Rekapitulasi Keuangan Pekerjaan');
    drawKeyVal('Nilai Jasa Efektif', formatRupiah(fs.effectiveServiceValue));
    drawKeyVal('Total Invoice Final', formatRupiah(fs.totalInvoiceFinal));
    drawKeyVal('Pembayaran Diterima', formatRupiah(fs.paymentsReceived));
    drawKeyVal('Sisa Piutang', formatRupiah(fs.remainingReceivable));
    if (toggles.includeCapitalCosts) {
      drawKeyVal('Estimasi Biaya Modal', formatRupiah(fs.estimatedModalCost));
      drawKeyVal('Realisasi Modal Aktual', formatRupiah(fs.totalActualModalCost));
      drawKeyVal('Keuntungan Berbasis Invoice', formatRupiah(fs.invoiceBasedProfit));
      drawKeyVal(
        'Margin Keuntungan',
        fs.profitMarginPercent === null ? '—' : formatIndonesianPercent(fs.profitMarginPercent),
      );
    }
  }

  drawSectionHeading(`Checklist Tahapan (${checklists.length} item)`);
  for (const c of [...checklists].sort((a, b) => a.sortOrder - b.sortOrder)) {
    checkPage(15);
    page.drawText(truncateText(`[${CHECKLIST_STATUS_LABELS[c.status]}] ${c.groupName}: ${c.title}`, 92), {
      x: margin,
      y,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.12, 0.16, 0.22),
    });
    y -= 13;
  }

  drawSectionHeading(`Daftar Dokumen Pendukung (${documents.filter((d) => !d.isArchived).length} file)`);
  for (const d of documents.filter((x) => !x.isArchived)) {
    checkPage(15);
    page.drawText(
      truncateText(`${d.displayName} (v${d.currentVersionNumber}) — ${VERIFICATION_STATUS_LABELS[d.verificationStatus]}`, 92),
      {
        x: margin,
        y,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.12, 0.16, 0.22),
      },
    );
    y -= 13;
  }

  if (blockers.length > 0) {
    drawSectionHeading(`Kendala / Hambatan (${blockers.length})`);
    for (const b of blockers) {
      checkPage(15);
      page.drawText(truncateText(`[${b.status}] ${b.title} — ${b.cause}`, 92), {
        x: margin,
        y,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.6, 0.1, 0.1),
      });
      y -= 13;
    }
  }

  if (toggles.includeInternalNotes) {
    drawSectionHeading('Catatan Internal');
    if (w.internalNotes.trim()) {
      checkPage(16);
      page.drawText(truncateText(w.internalNotes, 95), { x: margin, y, size: 8.5, font: fontRegular, color: rgb(0.2, 0.25, 0.3) });
      y -= 14;
    }
    for (const n of notes.filter((x) => !x.isArchived)) {
      checkPage(15);
      page.drawText(truncateText(`[${n.noteDate}] ${n.title}: ${n.content}`, 95), {
        x: margin,
        y,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.2, 0.25, 0.3),
      });
      y -= 13;
    }
  }

  return pdf.save();
}
