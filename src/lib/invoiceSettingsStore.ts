import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_INVOICE_ADJUSTMENT_SETTINGS,
  DEFAULT_PPH21_RATE_PERCENT,
  sanitizePdfAdjustmentDisplay,
} from '../shared/invoiceAdjustmentDomain';
import type {
  InvoiceAdditionalChargeEffect,
  InvoiceAdjustmentSettings,
  InvoiceChargeTemplate,
  InvoiceDiscountType,
} from '../shared/types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { StoreError } from './firestoreStore';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi autentikasi belum aktif.');
  }
  return uid;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function createId(): string {
  const randomBytes = new Uint8Array(10);
  crypto.getRandomValues(randomBytes);
  return `chg_${Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
}

function mapSettingsDoc(data: Record<string, unknown>): InvoiceAdjustmentSettings {
  const rawRate = Number(data.defaultPph21RatePercent);
  const rate =
    Number.isFinite(rawRate) && rawRate >= 0 && rawRate < 100
      ? rawRate
      : DEFAULT_PPH21_RATE_PERCENT;
  const discType: InvoiceDiscountType =
    data.defaultDiscountType === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
  const rawPct = Number(data.defaultDiscountPercentage);
  const pct = Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 100 ? rawPct : 0;
  const rawFixed = Number(data.defaultDiscountFixedAmount);
  const fixed = Number.isFinite(rawFixed) && rawFixed >= 0 ? Math.round(rawFixed) : 0;

  return {
    defaultPph21Enabled: Boolean(data.defaultPph21Enabled),
    defaultPph21RatePercent: rate,
    defaultPph21IncludeAdditionalCharges: Boolean(data.defaultPph21IncludeAdditionalCharges),
    defaultDiscountEnabled: Boolean(data.defaultDiscountEnabled),
    defaultDiscountType: discType,
    defaultDiscountPercentage: pct,
    defaultDiscountFixedAmount: fixed,
    pdfDisplay: sanitizePdfAdjustmentDisplay(
      data.pdfDisplay as Partial<InvoiceAdjustmentSettings['pdfDisplay']> | undefined,
    ),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapTemplateDoc(id: string, data: Record<string, unknown>): InvoiceChargeTemplate {
  const rawAmount = Number(data.defaultAmount);
  const defaultEffect: InvoiceAdditionalChargeEffect =
    data.defaultEffect === 'SUBTRACT' ? 'SUBTRACT' : 'ADD';
  return {
    id,
    name: String(data.name ?? '').trim(),
    defaultEffect,
    defaultAmount: Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount) : 0,
    defaultIncludeInGrossUp: Boolean(data.defaultIncludeInGrossUp),
    defaultNotes: String(data.defaultNotes ?? '').trim(),
    isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export const invoiceSettingsStore = {
  async getSettings(explicitUid?: string): Promise<InvoiceAdjustmentSettings> {
    const uid = explicitUid || requireUid();
    const path = `users/${uid}/invoiceSettings/adjustments`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'invoiceSettings', 'adjustments'));
      if (!snap.exists()) {
        return {
          ...DEFAULT_INVOICE_ADJUSTMENT_SETTINGS,
          pdfDisplay: sanitizePdfAdjustmentDisplay(DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.pdfDisplay),
        };
      }
      return mapSettingsDoc(snap.data());
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  },

  async saveSettings(
    input: Omit<InvoiceAdjustmentSettings, 'updatedAt'>,
  ): Promise<InvoiceAdjustmentSettings> {
    const uid = requireUid();
    const rate = Number(input.defaultPph21RatePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate >= 100) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Tarif default PPh 21 Gross Up harus berada di antara 0% dan kurang dari 100%.',
      );
    }
    const discPct = Number(input.defaultDiscountPercentage);
    if (!Number.isFinite(discPct) || discPct < 0 || discPct > 100) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Persentase default diskon harus berada di antara 0% dan 100%.',
      );
    }
    const discFixed = Math.round(Number(input.defaultDiscountFixedAmount) || 0);
    if (!Number.isSafeInteger(discFixed) || discFixed < 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Nominal default diskon tidak boleh negatif.',
      );
    }

    const pdfDisplay = sanitizePdfAdjustmentDisplay(input.pdfDisplay);
    const discType: InvoiceDiscountType =
      input.defaultDiscountType === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE';

    const path = `users/${uid}/invoiceSettings/adjustments`;
    try {
      await setDoc(doc(db, 'users', uid, 'invoiceSettings', 'adjustments'), {
        ownerId: uid,
        defaultPph21Enabled: Boolean(input.defaultPph21Enabled),
        defaultPph21RatePercent: Math.round(rate * 10000) / 10000,
        defaultPph21IncludeAdditionalCharges: Boolean(input.defaultPph21IncludeAdditionalCharges),
        defaultDiscountEnabled: Boolean(input.defaultDiscountEnabled),
        defaultDiscountType: discType,
        defaultDiscountPercentage: Math.round(discPct * 10000) / 10000,
        defaultDiscountFixedAmount: discFixed,
        pdfDisplay,
        updatedAt: serverTimestamp(),
      });

      return {
        defaultPph21Enabled: Boolean(input.defaultPph21Enabled),
        defaultPph21RatePercent: Math.round(rate * 10000) / 10000,
        defaultPph21IncludeAdditionalCharges: Boolean(input.defaultPph21IncludeAdditionalCharges),
        defaultDiscountEnabled: Boolean(input.defaultDiscountEnabled),
        defaultDiscountType: discType,
        defaultDiscountPercentage: Math.round(discPct * 10000) / 10000,
        defaultDiscountFixedAmount: discFixed,
        pdfDisplay,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  },

  async listChargeTemplates(explicitUid?: string): Promise<InvoiceChargeTemplate[]> {
    const uid = explicitUid || requireUid();
    const path = `users/${uid}/invoiceChargeTemplates`;
    try {
      const q = query(
        collection(db, 'users', uid, 'invoiceChargeTemplates'),
        where('ownerId', '==', uid),
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => mapTemplateDoc(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  },

  async saveChargeTemplate(input: {
    id?: string;
    name: string;
    defaultEffect?: InvoiceAdditionalChargeEffect;
    defaultAmount: number;
    defaultIncludeInGrossUp: boolean;
    defaultNotes?: string;
    isActive?: boolean;
  }): Promise<InvoiceChargeTemplate> {
    const uid = requireUid();
    const name = String(input.name ?? '').trim().slice(0, 160);
    if (!name) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama template biaya tambahan wajib diisi.');
    }
    const defaultAmount = Math.round(Number(input.defaultAmount) || 0);
    if (!Number.isSafeInteger(defaultAmount) || defaultAmount < 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Nominal default biaya tambahan tidak boleh negatif.',
      );
    }

    const id = input.id?.trim() || createId();
    const ref = doc(db, 'users', uid, 'invoiceChargeTemplates', id);
    const path = `users/${uid}/invoiceChargeTemplates/${id}`;
    const defaultEffect: InvoiceAdditionalChargeEffect =
      input.defaultEffect === 'SUBTRACT' ? 'SUBTRACT' : 'ADD';
    const defaultNotes = String(input.defaultNotes ?? '').trim().slice(0, 300);
    const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true;

    try {
      const existingSnap = input.id ? await getDoc(ref) : null;
      const createdAtVal = existingSnap?.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();
      const createdAtIso = existingSnap?.exists()
        ? timestampToIso(existingSnap.data().createdAt)
        : new Date().toISOString();

      await setDoc(ref, {
        ownerId: uid,
        id,
        name,
        defaultEffect,
        defaultAmount,
        defaultIncludeInGrossUp: Boolean(input.defaultIncludeInGrossUp),
        defaultNotes,
        isActive,
        createdAt: createdAtVal,
        updatedAt: serverTimestamp(),
      });

      return {
        id,
        name,
        defaultEffect,
        defaultAmount,
        defaultIncludeInGrossUp: Boolean(input.defaultIncludeInGrossUp),
        defaultNotes,
        isActive,
        createdAt: createdAtIso,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  },

  async deleteChargeTemplate(id: string): Promise<void> {
    const uid = requireUid();
    const path = `users/${uid}/invoiceChargeTemplates/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'invoiceChargeTemplates', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  },

  async getBundle(): Promise<{
    settings: InvoiceAdjustmentSettings;
    templates: InvoiceChargeTemplate[];
  }> {
    const uid = requireUid();
    const [settings, templates] = await Promise.all([
      this.getSettings(uid),
      this.listChargeTemplates(uid),
    ]);
    return { settings, templates };
  },
};
