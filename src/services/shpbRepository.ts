import {
  ShpbBackupPayload,
  ShpbMonthDataset,
  ShpbRowAdjustment,
} from '../types/shpb';
import { ensureUniqueRowKeys } from '../utils/shpbParser';

const DB_NAME = 'analisis-rh-shpb-kalbar-6100';
const DB_VERSION = 1;
const STORE_MONTHS = 'shpb_months';
const STORE_ADJUSTMENTS = 'shpb_adjustments';

const memMonths = new Map<string, ShpbMonthDataset>();
const memAdjustments = new Map<string, ShpbRowAdjustment>();

function canUseIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openShpbDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MONTHS)) {
        db.createObjectStore(STORE_MONTHS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ADJUSTMENTS)) {
        const adjStore = db.createObjectStore(STORE_ADJUSTMENTS, { keyPath: 'id' });
        adjStore.createIndex('periodId', 'periodId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB SHPB'));
  });
}

function normalizeMonths(list: ShpbMonthDataset[]): ShpbMonthDataset[] {
  return [...list]
    .map((m) => {
      const uniqueRows = ensureUniqueRowKeys(m.rows);
      return uniqueRows === m.rows ? m : { ...m, rows: uniqueRows };
    })
    .sort((a, b) => {
      if (b.tahun !== a.tahun) return b.tahun - a.tahun;
      return b.bulan - a.bulan;
    });
}

export const shpbRepository = {
  async listMonths(): Promise<ShpbMonthDataset[]> {
    if (!canUseIndexedDB()) {
      return normalizeMonths(Array.from(memMonths.values()));
    }
    try {
      const db = await openShpbDb();
      return await new Promise<ShpbMonthDataset[]>((resolve, reject) => {
        const tx = db.transaction(STORE_MONTHS, 'readonly');
        const req = tx.objectStore(STORE_MONTHS).getAll();
        req.onsuccess = () => resolve(normalizeMonths(req.result as ShpbMonthDataset[]));
        req.onerror = () => reject(req.error);
      });
    } catch {
      return normalizeMonths(Array.from(memMonths.values()));
    }
  },

  async listAdjustments(): Promise<ShpbRowAdjustment[]> {
    if (!canUseIndexedDB()) {
      return Array.from(memAdjustments.values());
    }
    try {
      const db = await openShpbDb();
      return await new Promise<ShpbRowAdjustment[]>((resolve, reject) => {
        const tx = db.transaction(STORE_ADJUSTMENTS, 'readonly');
        const req = tx.objectStore(STORE_ADJUSTMENTS).getAll();
        req.onsuccess = () => resolve(req.result as ShpbRowAdjustment[]);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return Array.from(memAdjustments.values());
    }
  },

  async upsertMonths(months: ShpbMonthDataset[]): Promise<void> {
    for (const m of months) {
      memMonths.set(m.id, m);
    }
    if (!canUseIndexedDB()) return;

    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_MONTHS, 'readwrite');
        const store = tx.objectStore(STORE_MONTHS);
        for (const m of months) {
          store.put(m);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // memory fallback already updated
    }
  },

  async upsertAdjustments(items: ShpbRowAdjustment[]): Promise<void> {
    for (const adj of items) {
      memAdjustments.set(adj.id, adj);
    }
    if (!canUseIndexedDB()) return;

    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ADJUSTMENTS, 'readwrite');
        const store = tx.objectStore(STORE_ADJUSTMENTS);
        for (const adj of items) {
          store.put(adj);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  async upsertAdjustment(item: ShpbRowAdjustment): Promise<void> {
    return this.upsertAdjustments([item]);
  },

  async deleteAdjustment(id: string): Promise<void> {
    memAdjustments.delete(id);
    if (!canUseIndexedDB()) return;
    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ADJUSTMENTS, 'readwrite');
        tx.objectStore(STORE_ADJUSTMENTS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  async deleteAdjustmentsByPeriod(periodId: string): Promise<void> {
    for (const [k, v] of memAdjustments.entries()) {
      if (v.periodId === periodId) memAdjustments.delete(k);
    }
    if (!canUseIndexedDB()) return;
    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ADJUSTMENTS, 'readwrite');
        const store = tx.objectStore(STORE_ADJUSTMENTS);
        const index = store.index('periodId');
        const req = index.openCursor(IDBKeyRange.only(periodId));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  async deleteMonth(periodId: string, deleteAdjustments = true): Promise<void> {
    memMonths.delete(periodId);
    if (!canUseIndexedDB()) {
      if (deleteAdjustments) await this.deleteAdjustmentsByPeriod(periodId);
      return;
    }
    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_MONTHS, 'readwrite');
        tx.objectStore(STORE_MONTHS).delete(periodId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (deleteAdjustments) {
        await this.deleteAdjustmentsByPeriod(periodId);
      }
    } catch {
      // ignore
    }
  },

  async clearAll(): Promise<void> {
    memMonths.clear();
    memAdjustments.clear();
    if (!canUseIndexedDB()) return;
    try {
      const db = await openShpbDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_MONTHS, STORE_ADJUSTMENTS], 'readwrite');
        tx.objectStore(STORE_MONTHS).clear();
        tx.objectStore(STORE_ADJUSTMENTS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  createBackupPayload(
    months: ShpbMonthDataset[],
    adjustments: ShpbRowAdjustment[]
  ): ShpbBackupPayload {
    return {
      schemaVersion: 1,
      appName: 'Analisis RH SHPB Kalbar (6100)',
      exportedAt: new Date().toISOString(),
      months,
      adjustments,
    };
  },

  parseBackupJson(rawJson: string): {
    months: ShpbMonthDataset[];
    adjustments: ShpbRowAdjustment[];
  } {
    const parsed = JSON.parse(rawJson) as Partial<ShpbBackupPayload>;
    if (!parsed || !Array.isArray(parsed.months)) {
      throw new Error('Format file backup JSON SHPB tidak valid.');
    }
    const validMonths = parsed.months.filter(
      (m): m is ShpbMonthDataset =>
        Boolean(m && typeof m.id === 'string' && Array.isArray(m.rows))
    );
    const validAdjustments = Array.isArray(parsed.adjustments)
      ? parsed.adjustments.filter(
          (a): a is ShpbRowAdjustment =>
            Boolean(a && typeof a.id === 'string' && typeof a.periodId === 'string')
        )
      : [];
    if (validMonths.length === 0) {
      throw new Error('File backup tidak berisi data bulan SHPB yang valid.');
    }
    return { months: validMonths, adjustments: validAdjustments };
  },
};
