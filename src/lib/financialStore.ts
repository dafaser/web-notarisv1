import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  getJakartaTodayIso,
  isValidIsoDate,
  normalizeWhitespaceAndCase,
} from '../shared/domain';
import {
  calculateCostItemsTotal,
  DEFAULT_COST_TEMPLATES,
  DEFAULT_FINANCIAL_SETTINGS,
  DEFAULT_MODAL_CATEGORIES,
  DEFAULT_UMUM_CATEGORIES,
  getDefaultDashboardSettings,
} from '../shared/financialDomain';
import type {
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  CostTemplateItem,
  DashboardSettings,
  ExpenseCategory,
  ExpenseScope,
  FinancialAuditLog,
  FinancialDataBundle,
  FinancialSettings,
  GeneralExpense,
  InvoiceFinancial,
  InvoicePayment,
} from '../shared/types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { firestoreStore, StoreError } from './firestoreStore';

function createId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function isFirestorePermOrQuota(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  return (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'resource-exhausted' ||
    code === 'failed-precondition' ||
    code === 'unavailable'
  );
}

function mapFailure(err: unknown, op: OperationType, path: string): never {
  if (err instanceof StoreError) throw err;
  if (isFirestorePermOrQuota(err)) {
    handleFirestoreError(err, op, path);
  }
  throw err;
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi autentikasi belum aktif. Silakan masuk kembali.');
  }
  return uid;
}

export function sanitizeCostItems(rawItems: CapitalCostItem[]): CapitalCostItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.slice(0, 100).map((item) => {
    const amt =
      typeof item?.amount === 'number' && Number.isSafeInteger(item.amount) && item.amount >= 0
        ? item.amount
        : 0;
    return {
      id: String(item?.id || createId()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || createId(),
      categoryId: String(item?.categoryId || 'cat_modal_operasional').slice(0, 128),
      categoryName: String(item?.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
      amount: amt,
      note: String(item?.note || '').trim().slice(0, 500),
    };
  });
}

function sanitizeCostStatus(raw: unknown, costItems: CapitalCostItem[]): CostStatus {
  if (
    raw === 'BELUM_DICATAT' ||
    raw === 'SEBAGIAN_DICATAT' ||
    raw === 'LENGKAP' ||
    raw === 'TANPA_BIAYA_MODAL'
  ) {
    return raw;
  }
  return costItems.length > 0 ? 'LENGKAP' : 'BELUM_DICATAT';
}

function mapInvoiceFinancial(id: string, data: Record<string, unknown>): InvoiceFinancial {
  const items = Array.isArray(data.costItems)
    ? (data.costItems as Array<Record<string, unknown>>).map((it) => ({
        id: String(it.id || createId()),
        categoryId: String(it.categoryId || 'cat_modal_operasional'),
        categoryName: String(it.categoryName || 'Operasional'),
        amount: typeof it.amount === 'number' && Number.isFinite(it.amount) ? Math.max(0, Math.round(it.amount)) : 0,
        note: String(it.note || ''),
      }))
    : [];
  return {
    invoiceId: id,
    letterNumber: String(data.letterNumber ?? ''),
    clientName: String(data.clientName ?? ''),
    subject: String(data.subject ?? ''),
    documentDate: String(data.documentDate ?? getJakartaTodayIso()),
    documentStatus: data.documentStatus === 'FINAL' ? 'FINAL' : 'DRAFT',
    revenueAmount: typeof data.revenueAmount === 'number' ? data.revenueAmount : 0,
    costItems: items,
    totalCostAmount: typeof data.totalCostAmount === 'number' ? data.totalCostAmount : calculateCostItemsTotal(items),
    costStatus: sanitizeCostStatus(data.costStatus, items),
    internalNote: String(data.internalNote ?? ''),
    version: typeof data.version === 'number' ? data.version : 1,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapCategory(id: string, data: Record<string, unknown>): ExpenseCategory {
  return {
    id,
    scope: data.scope === 'UMUM' ? 'UMUM' : 'MODAL',
    name: String(data.name ?? ''),
    normalizedName: String(data.normalizedName ?? ''),
    isDefault: Boolean(data.isDefault),
    isActive: data.isActive !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapGeneralExpense(id: string, data: Record<string, unknown>): GeneralExpense {
  return {
    id,
    expenseDate: String(data.expenseDate ?? getJakartaTodayIso()),
    categoryId: String(data.categoryId ?? ''),
    categoryName: String(data.categoryName ?? ''),
    name: String(data.name ?? ''),
    amount: typeof data.amount === 'number' ? Math.max(0, Math.round(data.amount)) : 0,
    paymentMethod: String(data.paymentMethod ?? ''),
    note: String(data.note ?? ''),
    status: data.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'AKTIF',
    version: typeof data.version === 'number' ? data.version : 1,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapCostTemplate(id: string, data: Record<string, unknown>): CostTemplate {
  return {
    id,
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    items: Array.isArray(data.items)
      ? (data.items as Array<Record<string, unknown>>).map((it) => ({
          categoryId: String(it.categoryId ?? ''),
          categoryName: String(it.categoryName ?? ''),
          defaultAmount: typeof it.defaultAmount === 'number' ? Math.max(0, Math.round(it.defaultAmount)) : 0,
          note: String(it.note ?? ''),
        }))
      : [],
    isActive: data.isActive !== false,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapPayment(id: string, data: Record<string, unknown>): InvoicePayment {
  return {
    id,
    invoiceId: String(data.invoiceId ?? ''),
    paymentDate: String(data.paymentDate ?? getJakartaTodayIso()),
    amount: typeof data.amount === 'number' ? Math.max(0, Math.round(data.amount)) : 0,
    paymentMethod: String(data.paymentMethod ?? 'Transfer Bank'),
    bankAccountId: String(data.bankAccountId ?? ''),
    bankAccountLabel: String(data.bankAccountLabel ?? ''),
    referenceNumber: String(data.referenceNumber ?? ''),
    note: String(data.note ?? ''),
    status: data.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'AKTIF',
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapAuditLog(id: string, data: Record<string, unknown>): FinancialAuditLog {
  return {
    id,
    entityType:
      data.entityType === 'GENERAL_EXPENSE' || data.entityType === 'PAYMENT'
        ? data.entityType
        : 'INVOICE_COST',
    entityId: String(data.entityId ?? ''),
    invoiceId: String(data.invoiceId ?? ''),
    letterNumber: String(data.letterNumber ?? ''),
    previousAmount: typeof data.previousAmount === 'number' ? data.previousAmount : 0,
    newAmount: typeof data.newAmount === 'number' ? data.newAmount : 0,
    previousItemsCount: typeof data.previousItemsCount === 'number' ? data.previousItemsCount : 0,
    newItemsCount: typeof data.newItemsCount === 'number' ? data.newItemsCount : 0,
    summary: String(data.summary ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorName: String(data.actorName ?? ''),
    changedAt: tsToIso(data.changedAt),
  };
}

const pendingFinancialDefaultsByUid = new Map<
  string,
  Promise<{
    categories: ExpenseCategory[];
    costTemplates: CostTemplate[];
  }>
>();

const pendingFinancialBundleByUid = new Map<string, Promise<FinancialDataBundle>>();

export const financialStore = {
  // =========================================================================
  // INITIAL SEEDING (IDEMPOTENT)
  // =========================================================================

  async ensureFinancialDefaults(uid: string): Promise<{
    categories: ExpenseCategory[];
    costTemplates: CostTemplate[];
  }> {
    const existing = pendingFinancialDefaultsByUid.get(uid);
    if (existing) return existing;

    const task = (async () => {
    const catPath = `users/${uid}/expenseCategories`;
    const tplPath = `users/${uid}/costTemplates`;
    try {
      const [catSnap, tplSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'expenseCategories'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'users', uid, 'costTemplates'), where('ownerId', '==', uid))),
      ]);

      const existingCatIds = new Set(catSnap.docs.map((d) => d.id));
      const missingCategories: Array<{
        id: string;
        scope: ExpenseScope;
        name: string;
        sortOrder: number;
      }> = [];

      for (const c of DEFAULT_MODAL_CATEGORIES) {
        if (!existingCatIds.has(c.id)) {
          missingCategories.push({ ...c, scope: 'MODAL' });
        }
      }
      for (const c of DEFAULT_UMUM_CATEGORIES) {
        if (!existingCatIds.has(c.id)) {
          missingCategories.push({ ...c, scope: 'UMUM' });
        }
      }

      const shouldSeedTemplates = tplSnap.empty;

      if (missingCategories.length > 0 || shouldSeedTemplates) {
        const batch = writeBatch(db);
        for (const cat of missingCategories) {
          batch.set(doc(db, 'users', uid, 'expenseCategories', cat.id), {
            ownerId: uid,
            id: cat.id,
            scope: cat.scope,
            name: cat.name,
            normalizedName: normalizeWhitespaceAndCase(cat.name),
            isDefault: true,
            isActive: true,
            sortOrder: cat.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (shouldSeedTemplates) {
          for (const tpl of DEFAULT_COST_TEMPLATES) {
            batch.set(doc(db, 'users', uid, 'costTemplates', tpl.id), {
              ownerId: uid,
              id: tpl.id,
              name: tpl.name,
              description: tpl.description,
              items: tpl.items,
              isActive: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }

      const now = new Date().toISOString();
      const categories: ExpenseCategory[] = [
        ...catSnap.docs.map((d) => mapCategory(d.id, d.data())),
        ...missingCategories.map((c) => ({
          id: c.id,
          scope: c.scope,
          name: c.name,
          normalizedName: normalizeWhitespaceAndCase(c.name),
          isDefault: true,
          isActive: true,
          sortOrder: c.sortOrder,
          createdAt: now,
          updatedAt: now,
        })),
      ].sort((a, b) => a.sortOrder - b.sortOrder);

      const costTemplates: CostTemplate[] = shouldSeedTemplates
        ? DEFAULT_COST_TEMPLATES.map((t) => ({
            ...t,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          }))
        : tplSnap.docs
            .map((d) => mapCostTemplate(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));

      return { categories, costTemplates };
    } catch (err) {
      mapFailure(err, OperationType.LIST, `${catPath} / ${tplPath}`);
    }
    })();

    pendingFinancialDefaultsByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingFinancialDefaultsByUid.delete(uid);
    }
  },

  // =========================================================================
  // FULL BUNDLE FOR FINANCIAL DASHBOARD & EDITOR
  // =========================================================================

  async getFinancialSettings(uid: string): Promise<FinancialSettings> {
    const path = `users/${uid}/financialSettings/default`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'financialSettings', 'default'));
      if (!snap.exists()) return { ...DEFAULT_FINANCIAL_SETTINGS };
      const d = snap.data();
      return {
        targetsEnabled: Boolean(d.targetsEnabled),
        monthlyRevenueTarget: typeof d.monthlyRevenueTarget === 'number' ? d.monthlyRevenueTarget : 0,
        monthlyProfitTarget: typeof d.monthlyProfitTarget === 'number' ? d.monthlyProfitTarget : 0,
        profitMarginTargetPercent: typeof d.profitMarginTargetPercent === 'number' ? d.profitMarginTargetPercent : 0,
        updatedAt: tsToIso(d.updatedAt),
      };
    } catch (err) {
      mapFailure(err, OperationType.GET, path);
    }
  },

  async saveFinancialSettings(input: Omit<FinancialSettings, 'updatedAt'>): Promise<FinancialSettings> {
    const uid = requireUid();
    const path = `users/${uid}/financialSettings/default`;
    const revTarget = Math.max(0, Math.round(Number(input.monthlyRevenueTarget || 0)));
    const profitTarget = Math.max(0, Math.round(Number(input.monthlyProfitTarget || 0)));
    const marginTarget = Math.min(100, Math.max(0, Number(input.profitMarginTargetPercent || 0)));

    try {
      await setDoc(doc(db, 'users', uid, 'financialSettings', 'default'), {
        ownerId: uid,
        targetsEnabled: Boolean(input.targetsEnabled),
        monthlyRevenueTarget: revTarget,
        monthlyProfitTarget: profitTarget,
        profitMarginTargetPercent: Number(marginTarget.toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      return {
        targetsEnabled: Boolean(input.targetsEnabled),
        monthlyRevenueTarget: revTarget,
        monthlyProfitTarget: profitTarget,
        profitMarginTargetPercent: Number(marginTarget.toFixed(2)),
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  async getDashboardSettings(uid: string): Promise<DashboardSettings> {
    const path = `users/${uid}/dashboardSettings/default`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'dashboardSettings', 'default'));
      if (!snap.exists()) return getDefaultDashboardSettings();
      const d = snap.data();
      const defaults = getDefaultDashboardSettings();
      return {
        preset:
          d.preset === 'RINGKASAN' || d.preset === 'PENGELUARAN' || d.preset === 'PROFITABILITAS' || d.preset === 'CUSTOM'
            ? d.preset
            : 'RINGKASAN',
        defaultPeriod: (d.defaultPeriod as DashboardSettings['defaultPeriod']) || 'THIS_MONTH',
        visibleKpis: Array.isArray(d.visibleKpis)
          ? (d.visibleKpis as DashboardSettings['visibleKpis'])
          : defaults.visibleKpis,
        widgets: Array.isArray(d.widgets) && d.widgets.length > 0
          ? (d.widgets as DashboardSettings['widgets']).sort((a, b) => a.order - b.order)
          : defaults.widgets,
        updatedAt: tsToIso(d.updatedAt),
      };
    } catch (err) {
      mapFailure(err, OperationType.GET, path);
    }
  },

  async saveDashboardSettings(settings: Omit<DashboardSettings, 'updatedAt'>): Promise<DashboardSettings> {
    const uid = requireUid();
    const path = `users/${uid}/dashboardSettings/default`;
    const cleanWidgets = settings.widgets.slice(0, 30).map((w, idx) => ({
      id: String(w.id).slice(0, 80),
      kind: w.kind,
      title: String(w.title).slice(0, 120),
      visible: Boolean(w.visible),
      size: w.size,
      chartType: w.chartType,
      order: typeof w.order === 'number' ? w.order : idx + 1,
    }));

    try {
      await setDoc(doc(db, 'users', uid, 'dashboardSettings', 'default'), {
        ownerId: uid,
        preset: settings.preset,
        defaultPeriod: settings.defaultPeriod,
        visibleKpis: settings.visibleKpis.slice(0, 30),
        widgets: cleanWidgets,
        updatedAt: serverTimestamp(),
      });
      return {
        ...settings,
        widgets: cleanWidgets,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  async getFinancialDataBundle(): Promise<FinancialDataBundle> {
    const uid = requireUid();
    const existing = pendingFinancialBundleByUid.get(uid);
    if (existing) return existing;

    const task = (async (): Promise<FinancialDataBundle> => {
      try {
        const [
          documents,
          defaults,
          finSnap,
          expSnap,
          paySnap,
          auditSnap,
          financialSettings,
          dashboardSettings,
          bankAccounts,
          profile,
        ] = await Promise.all([
          firestoreStore.listDocuments(),
          this.ensureFinancialDefaults(uid),
          getDocs(query(collection(db, 'users', uid, 'invoiceFinancials'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'generalExpenses'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'payments'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'financialAuditLogs'), where('ownerId', '==', uid))),
          this.getFinancialSettings(uid),
          this.getDashboardSettings(uid),
          firestoreStore.listBankAccounts(uid),
          firestoreStore.getProfile(uid),
        ]);

        const invoiceFinancials = finSnap.docs.map((d) => mapInvoiceFinancial(d.id, d.data()));
        const generalExpenses = expSnap.docs
          .map((d) => mapGeneralExpense(d.id, d.data()))
          .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.updatedAt.localeCompare(a.updatedAt));
        const payments = paySnap.docs
          .map((d) => mapPayment(d.id, d.data()))
          .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.updatedAt.localeCompare(a.updatedAt));
        const auditLogs = auditSnap.docs
          .map((d) => mapAuditLog(d.id, d.data()))
          .sort((a, b) => b.changedAt.localeCompare(a.changedAt));

        return {
          documents,
          invoiceFinancials,
          categories: defaults.categories,
          generalExpenses,
          costTemplates: defaults.costTemplates,
          financialSettings,
          dashboardSettings,
          payments,
          auditLogs,
          bankAccounts,
          profile,
        };
      } catch (err) {
        mapFailure(err, OperationType.LIST, `users/${uid}/invoiceFinancials`);
      }
    })();

    pendingFinancialBundleByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingFinancialBundleByUid.delete(uid);
    }
  },

  async getInvoiceFinancial(invoiceId: string): Promise<InvoiceFinancial | null> {
    const uid = requireUid();
    const path = `users/${uid}/invoiceFinancials/${invoiceId}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'invoiceFinancials', invoiceId));
      if (!snap.exists()) return null;
      return mapInvoiceFinancial(snap.id, snap.data());
    } catch (err) {
      mapFailure(err, OperationType.GET, path);
    }
  },

  // =========================================================================
  // INVOICE CAPITAL COSTS (SUPPORTS DRAFT & POST-FINALIZATION + AUDIT LOG)
  // =========================================================================

  async saveInvoiceCosts(input: {
    invoiceId: string;
    costItems: CapitalCostItem[];
    costStatus: CostStatus;
    internalNote: string;
    expectedVersion?: number;
  }): Promise<{ financial: InvoiceFinancial; auditLog: FinancialAuditLog }> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const docRef = doc(db, 'users', uid, 'documents', input.invoiceId);
    const finRef = doc(db, 'users', uid, 'invoiceFinancials', input.invoiceId);
    const logId = createId();
    const logRef = doc(db, 'users', uid, 'financialAuditLogs', logId);
    const path = `users/${uid}/invoiceFinancials/${input.invoiceId}`;

    const cleanItems = sanitizeCostItems(input.costItems);
    const totalCostAmount = calculateCostItemsTotal(cleanItems);
    const costStatus = sanitizeCostStatus(input.costStatus, cleanItems);
    const internalNote = String(input.internalNote ?? '').trim().slice(0, 2000);

    try {
      let savedFin: InvoiceFinancial | null = null;
      let savedLog: FinancialAuditLog | null = null;

      await runTransaction(db, async (tx) => {
        const [docSnap, finSnap] = await Promise.all([tx.get(docRef), tx.get(finRef)]);
        if (!docSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Dokumen Invoice tidak ditemukan.');
        }
        const docData = docSnap.data();
        if (docData.type !== 'INVOICE') {
          throw new StoreError(400, 'INVALID_DOCUMENT_TYPE', 'Biaya modal hanya dapat dicatat pada dokumen Invoice.');
        }

        const revenueAmount = typeof docData.totalAmount === 'number' ? docData.totalAmount : 0;
        const letterNumber = String(docData.letterNumber ?? '');
        const clientName = String(docData.clientName ?? '');
        const subject = String(docData.subject ?? '');
        const documentDate = String(docData.documentDate ?? getJakartaTodayIso());
        const documentStatus = docData.status === 'FINAL' ? 'FINAL' : 'DRAFT';

        let nextVersion = 1;
        let previousAmount = 0;
        let previousItemsCount = 0;
        let createdAtVal: unknown = serverTimestamp();
        let createdAtIso = new Date().toISOString();

        if (finSnap.exists()) {
          const existing = finSnap.data();
          const currentVer = typeof existing.version === 'number' ? existing.version : 1;
          if (typeof input.expectedVersion === 'number' && input.expectedVersion > 0 && input.expectedVersion !== currentVer) {
            throw new StoreError(
              409,
              'VERSION_CONFLICT',
              'Data biaya modal Invoice ini telah berubah di tab lain. Muat ulang terlebih dahulu.',
            );
          }
          nextVersion = currentVer + 1;
          previousAmount = typeof existing.totalCostAmount === 'number' ? existing.totalCostAmount : 0;
          previousItemsCount = Array.isArray(existing.costItems) ? existing.costItems.length : 0;
          createdAtVal = existing.createdAt;
          createdAtIso = tsToIso(existing.createdAt);

          // If document is already FINAL, security rules require official fields match existing immutable fields
          tx.set(finRef, {
            ownerId: uid,
            invoiceId: input.invoiceId,
            letterNumber: documentStatus === 'FINAL' ? String(existing.letterNumber ?? letterNumber) : letterNumber,
            clientName: documentStatus === 'FINAL' ? String(existing.clientName ?? clientName) : clientName,
            subject: documentStatus === 'FINAL' ? String(existing.subject ?? subject) : subject,
            documentDate: documentStatus === 'FINAL' ? String(existing.documentDate ?? documentDate) : documentDate,
            documentStatus,
            revenueAmount: documentStatus === 'FINAL' ? Number(existing.revenueAmount ?? revenueAmount) : revenueAmount,
            costItems: cleanItems,
            totalCostAmount,
            costStatus,
            internalNote,
            version: nextVersion,
            createdAt: createdAtVal,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(finRef, {
            ownerId: uid,
            invoiceId: input.invoiceId,
            letterNumber,
            clientName,
            subject,
            documentDate,
            documentStatus,
            revenueAmount,
            costItems: cleanItems,
            totalCostAmount,
            costStatus,
            internalNote,
            version: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const summaryText = finSnap.exists()
          ? `Perubahan biaya modal ${letterNumber || input.invoiceId}: ${previousItemsCount} -> ${cleanItems.length} pos (${totalCostAmount})`
          : `Pencatatan awal biaya modal ${letterNumber || input.invoiceId}: ${cleanItems.length} pos (${totalCostAmount})`;

        tx.set(logRef, {
          ownerId: uid,
          id: logId,
          entityType: 'INVOICE_COST',
          entityId: input.invoiceId,
          invoiceId: input.invoiceId,
          letterNumber,
          previousAmount,
          newAmount: totalCostAmount,
          previousItemsCount,
          newItemsCount: cleanItems.length,
          summary: summaryText.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: serverTimestamp(),
        });

        const nowIso = new Date().toISOString();
        savedFin = {
          invoiceId: input.invoiceId,
          letterNumber,
          clientName,
          subject,
          documentDate,
          documentStatus,
          revenueAmount,
          costItems: cleanItems,
          totalCostAmount,
          costStatus,
          internalNote,
          version: nextVersion,
          createdAt: createdAtIso,
          updatedAt: nowIso,
          isLegacyMissing: false,
        };
        savedLog = {
          id: logId,
          entityType: 'INVOICE_COST',
          entityId: input.invoiceId,
          invoiceId: input.invoiceId,
          letterNumber,
          previousAmount,
          newAmount: totalCostAmount,
          previousItemsCount,
          newItemsCount: cleanItems.length,
          summary: summaryText.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: nowIso,
        };
      });

      return { financial: savedFin!, auditLog: savedLog! };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  // =========================================================================
  // EXPENSE CATEGORIES (NO HARD DELETE — PRESERVE HISTORICAL REPORTS)
  // =========================================================================

  async createExpenseCategory(input: { scope: ExpenseScope; name: string }): Promise<ExpenseCategory> {
    const uid = requireUid();
    const cleanName = input.name.trim().replace(/\s+/g, ' ').slice(0, 100);
    if (!cleanName) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama kategori wajib diisi.');
    }
    const normalized = normalizeWhitespaceAndCase(cleanName);
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'expenseCategories'), where('ownerId', '==', uid)),
    );
    const existingCats = existingSnap.docs.map((d) => mapCategory(d.id, d.data()));
    const duplicate = existingCats.find(
      (c) => c.scope === input.scope && c.normalizedName === normalized,
    );
    if (duplicate) {
      if (!duplicate.isActive) {
        return this.updateExpenseCategory(duplicate.id, { isActive: true, name: cleanName });
      }
      return duplicate;
    }

    const maxSort = existingCats
      .filter((c) => c.scope === input.scope)
      .reduce((m, c) => Math.max(m, c.sortOrder), 0);
    const id = `cat_${input.scope.toLowerCase()}_${createId().slice(0, 12)}`;
    const path = `users/${uid}/expenseCategories/${id}`;

    try {
      await setDoc(doc(db, 'users', uid, 'expenseCategories', id), {
        ownerId: uid,
        id,
        scope: input.scope,
        name: cleanName,
        normalizedName: normalized,
        isDefault: false,
        isActive: true,
        sortOrder: maxSort + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const now = new Date().toISOString();
      return {
        id,
        scope: input.scope,
        name: cleanName,
        normalizedName: normalized,
        isDefault: false,
        isActive: true,
        sortOrder: maxSort + 1,
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      mapFailure(err, OperationType.CREATE, path);
    }
  },

  async updateExpenseCategory(
    id: string,
    patch: Partial<{ name: string; isActive: boolean; sortOrder: number }>,
  ): Promise<ExpenseCategory> {
    const uid = requireUid();
    const path = `users/${uid}/expenseCategories/${id}`;
    const ref = doc(db, 'users', uid, 'expenseCategories', id);

    try {
      let updated: ExpenseCategory | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Kategori tidak ditemukan.');
        }
        const ex = snap.data();
        const nextName =
          patch.name !== undefined
            ? patch.name.trim().replace(/\s+/g, ' ').slice(0, 100)
            : String(ex.name ?? '');
        if (!nextName) {
          throw new StoreError(400, 'VALIDATION_ERROR', 'Nama kategori tidak boleh kosong.');
        }
        const nextNorm = normalizeWhitespaceAndCase(nextName);
        const nextActive = patch.isActive !== undefined ? Boolean(patch.isActive) : Boolean(ex.isActive);
        const nextOrder = typeof patch.sortOrder === 'number' ? Math.max(0, Math.round(patch.sortOrder)) : Number(ex.sortOrder ?? 0);

        tx.set(ref, {
          ownerId: uid,
          id,
          scope: ex.scope,
          name: nextName,
          normalizedName: nextNorm,
          isDefault: Boolean(ex.isDefault),
          isActive: nextActive,
          sortOrder: nextOrder,
          createdAt: ex.createdAt,
          updatedAt: serverTimestamp(),
        });

        updated = {
          id,
          scope: ex.scope === 'UMUM' ? 'UMUM' : 'MODAL',
          name: nextName,
          normalizedName: nextNorm,
          isDefault: Boolean(ex.isDefault),
          isActive: nextActive,
          sortOrder: nextOrder,
          createdAt: tsToIso(ex.createdAt),
          updatedAt: new Date().toISOString(),
        };
      });
      return updated!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },

  async reorderExpenseCategories(orderedIds: string[]): Promise<void> {
    const uid = requireUid();
    const path = `users/${uid}/expenseCategories`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', uid, 'expenseCategories'), where('ownerId', '==', uid)),
      );
      const byId = new Map(snap.docs.map((d) => [d.id, d]));
      const batch = writeBatch(db);
      orderedIds.forEach((id, idx) => {
        const docSnap = byId.get(id);
        if (!docSnap) return;
        const ex = docSnap.data();
        batch.set(docSnap.ref, {
          ownerId: uid,
          id,
          scope: ex.scope,
          name: ex.name,
          normalizedName: ex.normalizedName,
          isDefault: Boolean(ex.isDefault),
          isActive: Boolean(ex.isActive),
          sortOrder: idx + 1,
          createdAt: ex.createdAt,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  // =========================================================================
  // GENERAL OFFICE EXPENSES (PENGELUARAN UMUM)
  // =========================================================================

  async createGeneralExpense(input: {
    expenseDate: string;
    categoryId: string;
    categoryName: string;
    name: string;
    amount: number;
    paymentMethod: string;
    note: string;
  }): Promise<GeneralExpense> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const expenseDate = isValidIsoDate(input.expenseDate) ? input.expenseDate : getJakartaTodayIso();
    const name = input.name.trim().slice(0, 180);
    const amount = Math.round(Number(input.amount));

    if (!name) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama pengeluaran wajib diisi.');
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nominal pengeluaran harus lebih dari Rp0.');
    }

    const id = `exp_${createId()}`;
    const logId = createId();
    const path = `users/${uid}/generalExpenses/${id}`;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'generalExpenses', id), {
        ownerId: uid,
        id,
        expenseDate,
        categoryId: String(input.categoryId || 'cat_umum_operasional').slice(0, 128),
        categoryName: String(input.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
        name,
        amount,
        paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80),
        note: String(input.note || '').trim().slice(0, 1000),
        status: 'AKTIF',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'financialAuditLogs', logId), {
        ownerId: uid,
        id: logId,
        entityType: 'GENERAL_EXPENSE',
        entityId: id,
        invoiceId: '',
        letterNumber: '',
        previousAmount: 0,
        newAmount: amount,
        previousItemsCount: 0,
        newItemsCount: 1,
        summary: `Catat pengeluaran umum: ${name}`.slice(0, 500),
        actorUid: uid,
        actorName: String(actorName).slice(0, 160),
        changedAt: serverTimestamp(),
      });
      await batch.commit();

      const now = new Date().toISOString();
      return {
        id,
        expenseDate,
        categoryId: String(input.categoryId || 'cat_umum_operasional').slice(0, 128),
        categoryName: String(input.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
        name,
        amount,
        paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80),
        note: String(input.note || '').trim().slice(0, 1000),
        status: 'AKTIF',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      mapFailure(err, OperationType.CREATE, path);
    }
  },

  async updateGeneralExpense(
    id: string,
    input: {
      expenseDate: string;
      categoryId: string;
      categoryName: string;
      name: string;
      amount: number;
      paymentMethod: string;
      note: string;
    },
  ): Promise<GeneralExpense> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const ref = doc(db, 'users', uid, 'generalExpenses', id);
    const logId = createId();
    const logRef = doc(db, 'users', uid, 'financialAuditLogs', logId);
    const path = `users/${uid}/generalExpenses/${id}`;

    const expenseDate = isValidIsoDate(input.expenseDate) ? input.expenseDate : getJakartaTodayIso();
    const name = input.name.trim().slice(0, 180);
    const amount = Math.round(Number(input.amount));

    if (!name || !Number.isSafeInteger(amount) || amount <= 0) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama dan nominal pengeluaran (> Rp0) wajib valid.');
    }

    try {
      let updated: GeneralExpense | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Data pengeluaran tidak ditemukan.');
        }
        const ex = snap.data();
        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;

        tx.set(ref, {
          ownerId: uid,
          id,
          expenseDate,
          categoryId: String(input.categoryId).slice(0, 128),
          categoryName: String(input.categoryName).trim().slice(0, 100),
          name,
          amount,
          paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80),
          note: String(input.note || '').trim().slice(0, 1000),
          status: ex.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'AKTIF',
          version: nextVer,
          createdAt: ex.createdAt,
          updatedAt: serverTimestamp(),
        });

        tx.set(logRef, {
          ownerId: uid,
          id: logId,
          entityType: 'GENERAL_EXPENSE',
          entityId: id,
          invoiceId: '',
          letterNumber: '',
          previousAmount: Number(ex.amount ?? 0),
          newAmount: amount,
          previousItemsCount: 1,
          newItemsCount: 1,
          summary: `Edit pengeluaran umum: ${name}`.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: serverTimestamp(),
        });

        updated = {
          id,
          expenseDate,
          categoryId: String(input.categoryId).slice(0, 128),
          categoryName: String(input.categoryName).trim().slice(0, 100),
          name,
          amount,
          paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80),
          note: String(input.note || '').trim().slice(0, 1000),
          status: ex.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'AKTIF',
          version: nextVer,
          createdAt: tsToIso(ex.createdAt),
          updatedAt: new Date().toISOString(),
        };
      });
      return updated!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },

  async cancelGeneralExpense(id: string): Promise<GeneralExpense> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const ref = doc(db, 'users', uid, 'generalExpenses', id);
    const logId = createId();
    const logRef = doc(db, 'users', uid, 'financialAuditLogs', logId);
    const path = `users/${uid}/generalExpenses/${id}`;

    try {
      let cancelled: GeneralExpense | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Pengeluaran tidak ditemukan.');
        }
        const ex = snap.data();
        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;

        tx.set(ref, {
          ownerId: uid,
          id,
          expenseDate: ex.expenseDate,
          categoryId: ex.categoryId,
          categoryName: ex.categoryName,
          name: ex.name,
          amount: ex.amount,
          paymentMethod: ex.paymentMethod,
          note: ex.note,
          status: 'DIBATALKAN',
          version: nextVer,
          createdAt: ex.createdAt,
          updatedAt: serverTimestamp(),
        });

        tx.set(logRef, {
          ownerId: uid,
          id: logId,
          entityType: 'GENERAL_EXPENSE',
          entityId: id,
          invoiceId: '',
          letterNumber: '',
          previousAmount: Number(ex.amount ?? 0),
          newAmount: 0,
          previousItemsCount: 1,
          newItemsCount: 0,
          summary: `Batalkan pengeluaran umum: ${String(ex.name ?? '')}`.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: serverTimestamp(),
        });

        cancelled = mapGeneralExpense(id, { ...ex, status: 'DIBATALKAN', version: nextVer });
      });
      return cancelled!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },

  async deleteGeneralExpense(id: string): Promise<void> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const ref = doc(db, 'users', uid, 'generalExpenses', id);
    const logId = createId();
    const logRef = doc(db, 'users', uid, 'financialAuditLogs', logId);
    const path = `users/${uid}/generalExpenses/${id}`;

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Pengeluaran tidak ditemukan.');
        }
        const ex = snap.data();

        tx.delete(ref);
        tx.set(logRef, {
          ownerId: uid,
          id: logId,
          entityType: 'GENERAL_EXPENSE',
          entityId: id,
          invoiceId: '',
          letterNumber: '',
          previousAmount: ex.status === 'AKTIF' ? Number(ex.amount ?? 0) : 0,
          newAmount: 0,
          previousItemsCount: ex.status === 'AKTIF' ? 1 : 0,
          newItemsCount: 0,
          summary: `Hapus pengeluaran umum: ${String(ex.name ?? '')}`.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      mapFailure(err, OperationType.DELETE, path);
    }
  },

  // =========================================================================
  // COST BREAKDOWN TEMPLATES
  // =========================================================================

  async saveCostTemplate(input: {
    id?: string;
    name: string;
    description: string;
    items: CostTemplateItem[];
    isActive?: boolean;
  }): Promise<CostTemplate> {
    const uid = requireUid();
    const name = input.name.trim().slice(0, 120);
    if (!name) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama template biaya wajib diisi.');
    }
    const cleanItems: CostTemplateItem[] = (input.items || []).slice(0, 50).map((it) => ({
      categoryId: String(it.categoryId || 'cat_modal_operasional').slice(0, 128),
      categoryName: String(it.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
      defaultAmount: Math.max(0, Math.round(Number(it.defaultAmount || 0))),
      note: String(it.note || '').trim().slice(0, 500),
    }));

    const id = input.id?.trim() || `tpl_${createId().slice(0, 12)}`;
    const ref = doc(db, 'users', uid, 'costTemplates', id);
    const path = `users/${uid}/costTemplates/${id}`;

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      await setDoc(ref, {
        ownerId: uid,
        id,
        name,
        description: String(input.description || '').trim().slice(0, 300),
        items: cleanItems,
        isActive: input.isActive !== false,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const now = new Date().toISOString();
      return {
        id,
        name,
        description: String(input.description || '').trim().slice(0, 300),
        items: cleanItems,
        isActive: input.isActive !== false,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : now,
        updatedAt: now,
      };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  async deleteCostTemplate(id: string): Promise<void> {
    const uid = requireUid();
    const path = `users/${uid}/costTemplates/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'costTemplates', id));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, path);
    }
  },

  // =========================================================================
  // INVOICE PAYMENTS (INSTALLMENTS / MONITORING — NEVER COUNTED AS EXTRA REVENUE)
  // =========================================================================

  async createInvoicePayment(input: {
    invoiceId: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    bankAccountId?: string;
    bankAccountLabel?: string;
    referenceNumber?: string;
    note?: string;
  }): Promise<InvoicePayment> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const paymentDate = isValidIsoDate(input.paymentDate) ? input.paymentDate : getJakartaTodayIso();
    const amount = Math.round(Number(input.amount));

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nominal pembayaran harus lebih dari Rp0.');
    }

    const docSnap = await getDoc(doc(db, 'users', uid, 'documents', input.invoiceId));
    if (!docSnap.exists() || docSnap.data().type !== 'INVOICE') {
      throw new StoreError(404, 'NOT_FOUND', 'Dokumen Invoice tidak ditemukan.');
    }

    const id = `pay_${createId()}`;
    const logId = createId();
    const path = `users/${uid}/payments/${id}`;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'payments', id), {
        ownerId: uid,
        id,
        invoiceId: input.invoiceId,
        paymentDate,
        amount,
        paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80) || 'Transfer Bank',
        bankAccountId: String(input.bankAccountId || '').slice(0, 128),
        bankAccountLabel: String(input.bankAccountLabel || '').trim().slice(0, 160),
        referenceNumber: String(input.referenceNumber || '').trim().slice(0, 120),
        note: String(input.note || '').trim().slice(0, 1000),
        status: 'AKTIF',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'financialAuditLogs', logId), {
        ownerId: uid,
        id: logId,
        entityType: 'PAYMENT',
        entityId: id,
        invoiceId: input.invoiceId,
        letterNumber: String(docSnap.data().letterNumber ?? ''),
        previousAmount: 0,
        newAmount: amount,
        previousItemsCount: 0,
        newItemsCount: 1,
        summary: `Catat pembayaran ${String(docSnap.data().letterNumber ?? input.invoiceId)}`.slice(0, 500),
        actorUid: uid,
        actorName: String(actorName).slice(0, 160),
        changedAt: serverTimestamp(),
      });
      await batch.commit();

      const now = new Date().toISOString();
      return {
        id,
        invoiceId: input.invoiceId,
        paymentDate,
        amount,
        paymentMethod: String(input.paymentMethod || 'Transfer Bank').trim().slice(0, 80) || 'Transfer Bank',
        bankAccountId: String(input.bankAccountId || '').slice(0, 128),
        bankAccountLabel: String(input.bankAccountLabel || '').trim().slice(0, 160),
        referenceNumber: String(input.referenceNumber || '').trim().slice(0, 120),
        note: String(input.note || '').trim().slice(0, 1000),
        status: 'AKTIF',
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      mapFailure(err, OperationType.CREATE, path);
    }
  },

  async cancelInvoicePayment(id: string): Promise<InvoicePayment> {
    const uid = requireUid();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Notaris';
    const ref = doc(db, 'users', uid, 'payments', id);
    const logId = createId();
    const logRef = doc(db, 'users', uid, 'financialAuditLogs', logId);
    const path = `users/${uid}/payments/${id}`;

    try {
      let cancelled: InvoicePayment | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Data pembayaran tidak ditemukan.');
        }
        const ex = snap.data();
        tx.set(ref, {
          ownerId: uid,
          id,
          invoiceId: ex.invoiceId,
          paymentDate: ex.paymentDate,
          amount: ex.amount,
          paymentMethod: ex.paymentMethod,
          bankAccountId: ex.bankAccountId,
          bankAccountLabel: ex.bankAccountLabel,
          referenceNumber: ex.referenceNumber,
          note: ex.note,
          status: 'DIBATALKAN',
          createdAt: ex.createdAt,
          updatedAt: serverTimestamp(),
        });
        tx.set(logRef, {
          ownerId: uid,
          id: logId,
          entityType: 'PAYMENT',
          entityId: id,
          invoiceId: String(ex.invoiceId ?? ''),
          letterNumber: '',
          previousAmount: Number(ex.amount ?? 0),
          newAmount: 0,
          previousItemsCount: 1,
          newItemsCount: 0,
          summary: `Batalkan catatan pembayaran Invoice`.slice(0, 500),
          actorUid: uid,
          actorName: String(actorName).slice(0, 160),
          changedAt: serverTimestamp(),
        });
        cancelled = mapPayment(id, { ...ex, status: 'DIBATALKAN' });
      });
      return cancelled!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },
};
