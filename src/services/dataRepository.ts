import { BackupPayload, PeriodDataset } from '../types/price';

const DB_NAME = 'harmonisasi-harga-kalbar-6100';
const DB_VERSION = 1;
const STORE_NAME = 'period_datasets';

let memoryFallback: Map<string, PeriodDataset> = new Map();

function canUseIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB'));
  });
}

function sortDatasets(list: PeriodDataset[]): PeriodDataset[] {
  return [...list].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (b.month !== a.month) return b.month - a.month;
    return b.weekLabel.localeCompare(a.weekLabel);
  });
}

/**
 * Repositori data terpisah agar aplikasi berjalan 100% di browser tanpa env vars,
 * dan siap dipindahkan ke database cloud (mis. Supabase) kapan saja.
 */
export const dataRepository = {
  async listAll(): Promise<PeriodDataset[]> {
    if (!canUseIndexedDB()) {
      return sortDatasets(Array.from(memoryFallback.values()));
    }
    try {
      const db = await openDatabase();
      return await new Promise<PeriodDataset[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(sortDatasets(req.result as PeriodDataset[]));
        req.onerror = () => reject(req.error);
      });
    } catch {
      return sortDatasets(Array.from(memoryFallback.values()));
    }
  },

  async upsertMany(datasets: PeriodDataset[]): Promise<void> {
    for (const ds of datasets) {
      memoryFallback.set(ds.id, ds);
    }
    if (!canUseIndexedDB()) return;

    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const ds of datasets) {
          store.put(ds);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // fallback already populated
    }
  },

  async upsert(dataset: PeriodDataset): Promise<void> {
    return this.upsertMany([dataset]);
  },

  async deleteById(id: string): Promise<void> {
    memoryFallback.delete(id);
    if (!canUseIndexedDB()) return;

    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore fallback error
    }
  },

  async clearAll(): Promise<void> {
    memoryFallback.clear();
    if (!canUseIndexedDB()) return;

    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  createBackupPayload(datasets: PeriodDataset[]): BackupPayload {
    return {
      schemaVersion: 1,
      appName: 'Harmonisasi Harga Kalbar (6100)',
      exportedAt: new Date().toISOString(),
      datasets,
    };
  },

  parseBackupJson(rawJson: string): PeriodDataset[] {
    const parsed = JSON.parse(rawJson) as Partial<BackupPayload>;
    if (!parsed || !Array.isArray(parsed.datasets)) {
      throw new Error('Format file backup JSON tidak valid.');
    }
    const valid = parsed.datasets.filter(
      (item): item is PeriodDataset =>
        Boolean(item && typeof item.id === 'string' && typeof item.year === 'number' && typeof item.month === 'number' && item.records)
    );
    if (valid.length === 0) {
      throw new Error('File backup tidak berisi data periode yang valid.');
    }
    return valid;
  },
};
