import {
  ShpbBackupPayload,
  ShpbMonthDataset,
  ShpbQuestionnaire,
  ShpbRawRow,
  ShpbRowAdjustment,
} from '../types/shpb';
import { ensureUniqueRowKeys, makeShpbPeriodId } from '../utils/shpbParser';
import {
  buildAffectedShpbSummaryRows,
  buildShpbSummaryRows,
  ShpbMonthlySummaryDbRow,
} from '../utils/shpbAnalytics';
import {
  ChunkProgressCallback,
  fetchAllPaged,
  formatSupabaseError,
  getActiveSupabaseUrl,
  isSupabaseConfigured,
  supabase,
  upsertInChunks,
} from '../lib/supabaseClient';

const DB_NAME = 'analisis-rh-shpb-kalbar-6100';
const DB_VERSION = 2;
const STORE_MONTHS = 'shpb_months';
const STORE_ADJUSTMENTS = 'shpb_adjustments';
const STORE_META = 'meta';

const META_ACTIVE_URL = 'activeProjectUrl';
const META_LAST_SYNC = 'lastSyncAt';
const META_CLOUD_UPDATED_MAP = 'cloudUpdatedAtMap';
const META_NOTES = 'shpb_notes_v1';

export function makeShpbNoteKey(
  periodId: string,
  kodeKom: string,
  kodeKab = '6100'
): string {
  return `${periodId}::${kodeKom}::${kodeKab || '6100'}`;
}

const memMonths = new Map<string, ShpbMonthDataset>();
const memAdjustments = new Map<string, ShpbRowAdjustment>();
const memMeta = new Map<string, string>();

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
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB SHPB'));
  });
}

async function getMeta(key: string): Promise<string | null> {
  if (!canUseIndexedDB()) return memMeta.get(key) ?? null;
  try {
    const db = await openShpbDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => {
        const res = req.result as { key: string; value: string } | undefined;
        resolve(res?.value ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return memMeta.get(key) ?? null;
  }
}

async function setMeta(key: string, value: string): Promise<void> {
  memMeta.set(key, value);
  if (!canUseIndexedDB()) return;
  try {
    const db = await openShpbDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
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

// ===== Supabase Row Types (Exact 4 SHPB tables) =====
export interface ShpbPeriodDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  nama_file: string;
  total_rows: number;
  valid_rows: number;
  zero_rows: number;
  v1_rows: number;
  v2_rows: number;
  unique_komoditas: number;
  unique_responden: number;
  uploaded_at: string;
  updated_at: string;
}

export interface ShpbObservationDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  row_key: string;
  kode_prov: string;
  provinsi: string;
  kode_kab: string;
  kab_kota: string;
  kode_resp: string;
  responden: string;
  kode_kom: string;
  komoditas: string;
  kode_kualitas: string;
  kualitas: string;
  satuan_standar: string;
  kuesioner: string;
  harga_prev_m1: number | null;
  harga_prev_m2: number | null;
  harga_curr_m1: number | null;
  harga_curr_m2: number | null;
  catatan_m1: string;
  catatan_m2: string;
  updated_at: string;
}

export interface ShpbAdjustmentDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  row_key: string;
  orig_prev_m1: number | null;
  orig_prev_m2: number | null;
  orig_curr_m1: number | null;
  orig_curr_m2: number | null;
  adj_prev_m1: number | null;
  adj_prev_m2: number | null;
  adj_curr_m1: number | null;
  adj_curr_m2: number | null;
  is_excluded: boolean;
  reason: string;
  updated_by: string;
  updated_at: string;
}

function toNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function obsDbToRawRow(r: ShpbObservationDbRow): ShpbRawRow {
  const kues: ShpbQuestionnaire =
    String(r.kuesioner).toUpperCase().includes('2') ? 'V-HPBS.2' : 'V-HPBS.1';
  return {
    rowKey: String(r.row_key),
    kodeProv: String(r.kode_prov ?? '61'),
    provinsi: String(r.provinsi ?? 'Kalimantan Barat'),
    kodeKab: String(r.kode_kab ?? ''),
    kabupaten: String(r.kab_kota ?? ''),
    kodeResp: String(r.kode_resp ?? ''),
    responden: String(r.responden ?? ''),
    kodeKom: String(r.kode_kom ?? ''),
    komoditas: String(r.komoditas ?? ''),
    kodeKualitas: String(r.kode_kualitas ?? ''),
    kualitas: String(r.kualitas ?? ''),
    satuanStandar: String(r.satuan_standar ?? ''),
    kuesioner: kues,
    prevM1: toNullableNumber(r.harga_prev_m1),
    prevM2: toNullableNumber(r.harga_prev_m2),
    currM1: toNullableNumber(r.harga_curr_m1),
    currM2: toNullableNumber(r.harga_curr_m2),
    catatanM1: String(r.catatan_m1 ?? ''),
    catatanM2: String(r.catatan_m2 ?? ''),
  };
}

function rawRowToObsDb(
  tahun: number,
  bulan: number,
  row: ShpbRawRow,
  updatedAt: string
): ShpbObservationDbRow {
  // PENTING: seluruh kolom kode disimpan sebagai text (menjaga leading zero),
  // dan kolom rh_m1 / rh_m2 bawaan file DIABAIKAN SEPENUHNYA.
  return {
    tahun,
    bulan,
    row_key: String(row.rowKey),
    kode_prov: String(row.kodeProv || '61'),
    provinsi: String(row.provinsi || 'Kalimantan Barat'),
    kode_kab: String(row.kodeKab ?? ''),
    kab_kota: String(row.kabupaten ?? ''),
    kode_resp: String(row.kodeResp ?? ''),
    responden: String(row.responden ?? ''),
    kode_kom: String(row.kodeKom ?? ''),
    komoditas: String(row.komoditas ?? ''),
    kode_kualitas: String(row.kodeKualitas ?? ''),
    kualitas: String(row.kualitas ?? ''),
    satuan_standar: String(row.satuanStandar ?? ''),
    kuesioner: String(row.kuesioner || 'V-HPBS.1'),
    harga_prev_m1: row.prevM1,
    harga_prev_m2: row.prevM2,
    harga_curr_m1: row.currM1,
    harga_curr_m2: row.currM2,
    catatan_m1: String(row.catatanM1 ?? ''),
    catatan_m2: String(row.catatanM2 ?? ''),
    updated_at: updatedAt,
  };
}

function adjDbToLocal(r: ShpbAdjustmentDbRow): ShpbRowAdjustment {
  const tahun = Number(r.tahun);
  const bulan = Number(r.bulan);
  const periodId = makeShpbPeriodId(tahun, bulan);
  const rowKey = String(r.row_key);
  return {
    id: `${periodId}::${rowKey}`,
    periodId,
    rowKey,
    excluded: Boolean(r.is_excluded),
    prevM1: toNullableNumber(r.adj_prev_m1),
    prevM2: toNullableNumber(r.adj_prev_m2),
    currM1: toNullableNumber(r.adj_curr_m1),
    currM2: toNullableNumber(r.adj_curr_m2),
    reason: String(r.reason ?? ''),
    updatedAt: r.updated_at || new Date().toISOString(),
  };
}

function localAdjToDb(
  tahun: number,
  bulan: number,
  adj: ShpbRowAdjustment,
  rawRow?: ShpbRawRow
): ShpbAdjustmentDbRow {
  return {
    tahun,
    bulan,
    row_key: String(adj.rowKey),
    orig_prev_m1: rawRow ? rawRow.prevM1 : null,
    orig_prev_m2: rawRow ? rawRow.prevM2 : null,
    orig_curr_m1: rawRow ? rawRow.currM1 : null,
    orig_curr_m2: rawRow ? rawRow.currM2 : null,
    adj_prev_m1: adj.prevM1 !== undefined ? adj.prevM1 : rawRow?.prevM1 ?? null,
    adj_prev_m2: adj.prevM2 !== undefined ? adj.prevM2 : rawRow?.prevM2 ?? null,
    adj_curr_m1: adj.currM1 !== undefined ? adj.currM1 : rawRow?.currM1 ?? null,
    adj_curr_m2: adj.currM2 !== undefined ? adj.currM2 : rawRow?.currM2 ?? null,
    is_excluded: Boolean(adj.excluded),
    reason: String(adj.reason ?? ''),
    updated_by: 'operator',
    updated_at: adj.updatedAt || new Date().toISOString(),
  };
}

function computeStatsFromRows(rows: ShpbRawRow[]) {
  const respSet = new Set<string>();
  const komSet = new Set<string>();
  let v1 = 0;
  let v2 = 0;
  let zero = 0;
  let valid = 0;

  for (const r of rows) {
    respSet.add(`${r.kodeKab}|${r.kodeResp}`);
    komSet.add(r.kodeKom);
    if (r.kuesioner === 'V-HPBS.2') v2 += 1;
    else v1 += 1;

    const hasM1Pair =
      r.prevM1 !== null && r.prevM1 > 0 && r.currM1 !== null && r.currM1 > 0;
    const hasM2Pair =
      r.kuesioner === 'V-HPBS.2' &&
      r.prevM2 !== null &&
      r.prevM2 > 0 &&
      r.currM2 !== null &&
      r.currM2 > 0;
    if (hasM1Pair || hasM2Pair) valid += 1;
    else zero += 1;
  }

  return {
    rowCount: rows.length,
    validRows: valid,
    zeroPriceCount: zero,
    vhpbs1Count: v1,
    vhpbs2Count: v2,
    komoditasCount: komSet.size,
    respondenCount: respSet.size,
  };
}

async function deleteObsoleteByIds(
  table: string,
  ids: Array<string | number>,
  chunkSize = 200
): Promise<void> {
  if (!supabase || ids.length === 0) return;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).delete().in('id', chunk);
    if (error) {
      throw new Error(formatSupabaseError(error, table));
    }
  }
}

export interface ShpbSyncResult {
  months: ShpbMonthDataset[];
  adjustments: ShpbRowAdjustment[];
  cloudPeriodIds: string[];
  updatedCount: number;
  cacheClearedForProjectSwitch: boolean;
  lastSyncAt: string;
}

export const shpbRepository = {
  // ===== Local IndexedDB Cache =====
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

  async deleteMonthLocal(periodId: string, deleteAdjustments = true): Promise<void> {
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

  async deleteMonth(
    periodId: string,
    deleteAdjustments = true,
    cloudTarget?: { tahun: number; bulan: number; isSimulated?: boolean }
  ): Promise<void> {
    if (supabase && cloudTarget && !cloudTarget.isSimulated) {
      const { tahun, bulan } = cloudTarget;
      const tables = [
        'shpb_observations',
        'shpb_adjustments',
        'shpb_monthly_summary',
        'shpb_periods',
      ];
      for (const table of tables) {
        const { error } = await supabase
          .from(table)
          .delete()
          .eq('tahun', tahun)
          .eq('bulan', bulan);
        if (error) {
          throw new Error(formatSupabaseError(error, table));
        }
      }

      const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
      if (mapRaw) {
        const updatedMap = JSON.parse(mapRaw) as Record<string, string>;
        delete updatedMap[periodId];
        await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(updatedMap));
      }
    }

    await this.deleteMonthLocal(periodId, deleteAdjustments);
    await this.deleteNotesByPeriod(periodId);
  },

  async clearAll(): Promise<void> {
    memMonths.clear();
    memAdjustments.clear();
    await setMeta(META_NOTES, '{}');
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

  async listNotes(): Promise<Record<string, string>> {
    try {
      const raw = await getMeta(META_NOTES);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) clean[k] = v;
      }
      return clean;
    } catch {
      return {};
    }
  },

  async saveNote(
    periodId: string,
    kodeKom: string,
    kodeKab: string,
    note: string
  ): Promise<Record<string, string>> {
    const current = await this.listNotes();
    const key = makeShpbNoteKey(periodId, kodeKom, kodeKab);
    const trimmed = note.trim();
    if (trimmed) {
      current[key] = trimmed;
    } else {
      delete current[key];
    }
    await setMeta(META_NOTES, JSON.stringify(current));
    return current;
  },

  async deleteNotesByPeriod(periodId: string): Promise<Record<string, string>> {
    const current = await this.listNotes();
    const prefix = `${periodId}::`;
    let changed = false;
    for (const k of Object.keys(current)) {
      if (k.startsWith(prefix)) {
        delete current[k];
        changed = true;
      }
    }
    if (changed) {
      await setMeta(META_NOTES, JSON.stringify(current));
    }
    return current;
  },

  async getLastSyncAt(): Promise<string | null> {
    return getMeta(META_LAST_SYNC);
  },

  async ensureProjectCacheNamespace(): Promise<boolean> {
    const activeUrl = getActiveSupabaseUrl();
    if (!activeUrl) return false;
    const storedUrl = await getMeta(META_ACTIVE_URL);
    if (storedUrl && storedUrl !== activeUrl) {
      await this.clearAll();
      await setMeta(META_CLOUD_UPDATED_MAP, '{}');
      await setMeta(META_ACTIVE_URL, activeUrl);
      return true;
    }
    if (!storedUrl) {
      await setMeta(META_ACTIVE_URL, activeUrl);
    }
    return false;
  },

  // ===== Supabase Cloud Lean Query Methods =====
  async listCloudPeriods(): Promise<ShpbPeriodDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<ShpbPeriodDbRow>(
      () => supabase!.from('shpb_periods').select('*'),
      1000,
      'shpb_periods'
    );
  },

  async fetchMonthlySummaryCloud(
    tahun: number,
    bulan: number
  ): Promise<ShpbMonthlySummaryDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<ShpbMonthlySummaryDbRow>(
      () =>
        supabase!
          .from('shpb_monthly_summary')
          .select('*')
          .eq('tahun', tahun)
          .eq('bulan', bulan),
      1000,
      'shpb_monthly_summary'
    );
  },

  async fetchYearSummaryCloud(
    tahun: number,
    kodeWilayah?: string
  ): Promise<ShpbMonthlySummaryDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<ShpbMonthlySummaryDbRow>(
      () => {
        let q = supabase!.from('shpb_monthly_summary').select('*').eq('tahun', tahun);
        if (kodeWilayah) q = q.eq('kode_wilayah', kodeWilayah);
        return q;
      },
      1000,
      'shpb_monthly_summary'
    );
  },

  async fetchCommoditySummaryCloud(
    tahun: number,
    kodeKom: string
  ): Promise<ShpbMonthlySummaryDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<ShpbMonthlySummaryDbRow>(
      () =>
        supabase!
          .from('shpb_monthly_summary')
          .select('*')
          .eq('tahun', tahun)
          .eq('kode_kom', kodeKom),
      1000,
      'shpb_monthly_summary'
    );
  },

  /**
   * Ambil baris observasi mikro + adjustment untuk 1 bulan (opsional filter kode_kom/kode_kab).
   * Gunakan HANYA di halaman Detail Responden & Adjust RH, rebuild ringkasan, atau sync.
   */
  async fetchObservationsAndAdjustmentsCloud(
    tahun: number,
    bulan: number,
    filter?: { kodeKom?: string; kodeKab?: string }
  ): Promise<{ rows: ShpbRawRow[]; adjustments: ShpbRowAdjustment[] }> {
    if (!supabase) return { rows: [], adjustments: [] };

    const [obsRows, adjRows] = await Promise.all([
      fetchAllPaged<ShpbObservationDbRow>(
        () => {
          let q = supabase!
            .from('shpb_observations')
            .select('*')
            .eq('tahun', tahun)
            .eq('bulan', bulan);
          if (filter?.kodeKom) q = q.eq('kode_kom', filter.kodeKom);
          if (filter?.kodeKab) q = q.eq('kode_kab', filter.kodeKab);
          return q;
        },
        1000,
        'shpb_observations'
      ),
      fetchAllPaged<ShpbAdjustmentDbRow>(
        () =>
          supabase!
            .from('shpb_adjustments')
            .select('*')
            .eq('tahun', tahun)
            .eq('bulan', bulan),
        1000,
        'shpb_adjustments'
      ),
    ]);

    return {
      rows: ensureUniqueRowKeys(obsRows.map(obsDbToRawRow)),
      adjustments: adjRows.map(adjDbToLocal),
    };
  },

  /**
   * Upload 1 bulan SHPB ke Supabase:
   * 1) Batch upsert shpb_observations (500/chunk) dengan kode text & tanpa rh_m1/rh_m2
   * 2) Terapkan strategi KEEP / RESET adjustment
   * 3) Hapus row_key usang HANYA setelah semua batch baru sukses
   * 4) Hitung & batch upsert shpb_monthly_summary ('6100' + 14 kab/kota)
   * 5) Upsert shpb_periods
   */
  async saveMonthToCloud(
    dataset: ShpbMonthDataset,
    keepAdjustments: boolean,
    existingAdjustments: ShpbRowAdjustment[],
    onProgress?: ChunkProgressCallback,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<void> {
    if (dataset.isSimulated) return;
    if (!supabase) return;

    const tahun = Number(dataset.tahun);
    const bulan = Number(dataset.bulan);
    const nowIso = new Date().toISOString();

    const obsDbRows = dataset.rows.map((r) => rawRowToObsDb(tahun, bulan, r, nowIso));

    // 1. Batch upsert shpb_observations
    await upsertInChunks(
      'shpb_observations',
      obsDbRows as unknown as Array<Record<string, unknown>>,
      'tahun,bulan,row_key',
      500,
      (p) =>
        onProgress?.({
          ...p,
          message: `Mengunggah observasi SHPB ${p.done} / ${p.total} baris...`,
        })
    );

    // 2. KEEP vs RESET adjustments
    const adjMap: Record<string, ShpbRowAdjustment> = {};
    if (!keepAdjustments) {
      const { error: delAdjErr } = await supabase
        .from('shpb_adjustments')
        .delete()
        .eq('tahun', tahun)
        .eq('bulan', bulan);
      if (delAdjErr) {
        throw new Error(formatSupabaseError(delAdjErr, 'shpb_adjustments'));
      }
    } else {
      for (const a of existingAdjustments) {
        if (a.periodId === dataset.id) {
          adjMap[a.rowKey] = a;
        }
      }
    }

    // 3. Hapus row_key usang di shpb_observations (aman setelah semua batch sukses)
    const newRowKeys = new Set(dataset.rows.map((r) => String(r.rowKey)));
    const existingObsIds = await fetchAllPaged<{
      id: string | number;
      row_key: string;
    }>(
      () =>
        supabase!
          .from('shpb_observations')
          .select('id, row_key')
          .eq('tahun', tahun)
          .eq('bulan', bulan),
      1000,
      'shpb_observations'
    );
    const obsoleteObsIds = existingObsIds
      .filter((r) => !newRowKeys.has(String(r.row_key)))
      .map((r) => r.id);
    if (obsoleteObsIds.length > 0) {
      await deleteObsoleteByIds('shpb_observations', obsoleteObsIds);
    }

    // 4. Rebuild & upsert shpb_monthly_summary
    const summaryRows = buildShpbSummaryRows(tahun, bulan, dataset.rows, adjMap, options);
    await upsertInChunks(
      'shpb_monthly_summary',
      summaryRows as unknown as Array<Record<string, unknown>>,
      'tahun,bulan,kode_wilayah,kode_kom',
      500,
      (p) =>
        onProgress?.({
          ...p,
          message: `Menyimpan ringkasan bulanan SHPB ${p.done} / ${p.total} baris...`,
        })
    );

    const newSumKeys = new Set(
      summaryRows.map((s) => `${s.kode_wilayah}|${s.kode_kom}`)
    );
    const existingSums = await fetchAllPaged<{
      id: string | number;
      kode_wilayah: string;
      kode_kom: string;
    }>(
      () =>
        supabase!
          .from('shpb_monthly_summary')
          .select('id, kode_wilayah, kode_kom')
          .eq('tahun', tahun)
          .eq('bulan', bulan),
      1000,
      'shpb_monthly_summary'
    );
    const obsoleteSumIds = existingSums
      .filter((s) => !newSumKeys.has(`${String(s.kode_wilayah)}|${String(s.kode_kom)}`))
      .map((s) => s.id);
    if (obsoleteSumIds.length > 0) {
      await deleteObsoleteByIds('shpb_monthly_summary', obsoleteSumIds);
    }

    // 5. Upsert shpb_periods
    const computedStats = computeStatsFromRows(dataset.rows);
    const periodRow: ShpbPeriodDbRow = {
      tahun,
      bulan,
      nama_file: dataset.sourceFileName || `${dataset.id}.xlsx`,
      total_rows: computedStats.rowCount,
      valid_rows: computedStats.validRows,
      zero_rows: computedStats.zeroPriceCount,
      v1_rows: computedStats.vhpbs1Count,
      v2_rows: computedStats.vhpbs2Count,
      unique_komoditas: computedStats.komoditasCount,
      unique_responden: computedStats.respondenCount,
      uploaded_at: dataset.uploadedAt || nowIso,
      updated_at: nowIso,
    };

    const { error: periodErr } = await supabase
      .from('shpb_periods')
      .upsert(periodRow, { onConflict: 'tahun,bulan' });
    if (periodErr) {
      throw new Error(formatSupabaseError(periodErr, 'shpb_periods'));
    }

    const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
    const updatedMap: Record<string, string> = mapRaw
      ? (JSON.parse(mapRaw) as Record<string, string>)
      : {};
    updatedMap[dataset.id] = nowIso;
    await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(updatedMap));
  },

  /**
   * Simpan 1 adjustment ke Supabase dan hitung ulang HANYA 2 baris ringkasan
   * ('6100' dan kode_kab untuk kode_kom terkait).
   */
  async upsertAdjustmentAndRecomputeSummary(
    tahun: number,
    bulan: number,
    adj: ShpbRowAdjustment,
    monthDataset: ShpbMonthDataset,
    monthAdjMap: Record<string, ShpbRowAdjustment>,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<void> {
    if (monthDataset.isSimulated || !supabase) return;

    const rawRow = monthDataset.rows.find((r) => r.rowKey === adj.rowKey);
    const dbAdj = localAdjToDb(tahun, bulan, adj, rawRow);

    const { error: adjErr } = await supabase
      .from('shpb_adjustments')
      .upsert(dbAdj, { onConflict: 'tahun,bulan,row_key' });
    if (adjErr) {
      throw new Error(formatSupabaseError(adjErr, 'shpb_adjustments'));
    }

    if (rawRow) {
      const affected = buildAffectedShpbSummaryRows(
        tahun,
        bulan,
        rawRow.kodeKom,
        rawRow.kodeKab,
        monthDataset.rows,
        monthAdjMap,
        options
      );
      if (affected.length > 0) {
        const { error: sumErr } = await supabase
          .from('shpb_monthly_summary')
          .upsert(affected, { onConflict: 'tahun,bulan,kode_wilayah,kode_kom' });
        if (sumErr) {
          throw new Error(formatSupabaseError(sumErr, 'shpb_monthly_summary'));
        }
      }
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from('shpb_periods')
      .update({ updated_at: nowIso })
      .eq('tahun', tahun)
      .eq('bulan', bulan);
  },

  async deleteAdjustmentAndRecomputeSummary(
    tahun: number,
    bulan: number,
    rowKey: string,
    monthDataset: ShpbMonthDataset,
    nextMonthAdjMap: Record<string, ShpbRowAdjustment>,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<void> {
    if (monthDataset.isSimulated || !supabase) return;

    const { error: delErr } = await supabase
      .from('shpb_adjustments')
      .delete()
      .eq('tahun', tahun)
      .eq('bulan', bulan)
      .eq('row_key', rowKey);
    if (delErr) {
      throw new Error(formatSupabaseError(delErr, 'shpb_adjustments'));
    }

    const rawRow = monthDataset.rows.find((r) => r.rowKey === rowKey);
    if (rawRow) {
      const affected = buildAffectedShpbSummaryRows(
        tahun,
        bulan,
        rawRow.kodeKom,
        rawRow.kodeKab,
        monthDataset.rows,
        nextMonthAdjMap,
        options
      );
      if (affected.length > 0) {
        const { error: sumErr } = await supabase
          .from('shpb_monthly_summary')
          .upsert(affected, { onConflict: 'tahun,bulan,kode_wilayah,kode_kom' });
        if (sumErr) {
          throw new Error(formatSupabaseError(sumErr, 'shpb_monthly_summary'));
        }
      }
    }

    await supabase
      .from('shpb_periods')
      .update({ updated_at: new Date().toISOString() })
      .eq('tahun', tahun)
      .eq('bulan', bulan);
  },

  async resetAllAdjustmentsAndRebuildMonth(
    tahun: number,
    bulan: number,
    monthDataset: ShpbMonthDataset | null,
    onProgress?: ChunkProgressCallback,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<void> {
    if (monthDataset?.isSimulated || !supabase) return;

    const { error: delErr } = await supabase
      .from('shpb_adjustments')
      .delete()
      .eq('tahun', tahun)
      .eq('bulan', bulan);
    if (delErr) {
      throw new Error(formatSupabaseError(delErr, 'shpb_adjustments'));
    }

    await this.rebuildMonthlySummaryCloud(
      tahun,
      bulan,
      monthDataset ?? undefined,
      {},
      onProgress,
      options
    );
  },

  async rebuildMonthlySummaryCloud(
    tahun: number,
    bulan: number,
    localDataset?: ShpbMonthDataset,
    localAdjMap?: Record<string, ShpbRowAdjustment>,
    onProgress?: ChunkProgressCallback,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<number> {
    if (!supabase) {
      throw new Error('Supabase belum dikonfigurasi.');
    }

    let rows: ShpbRawRow[] = [];
    let adjMap: Record<string, ShpbRowAdjustment> = {};

    const cloudData = await this.fetchObservationsAndAdjustmentsCloud(tahun, bulan);
    if (cloudData.rows.length > 0) {
      rows = cloudData.rows;
      for (const a of cloudData.adjustments) {
        adjMap[a.rowKey] = a;
      }
    } else if (localDataset && !localDataset.isSimulated) {
      rows = localDataset.rows;
      adjMap = localAdjMap ?? {};
    } else {
      throw new Error(
        `Tidak ditemukan observasi SHPB di Supabase untuk ${tahun}-${String(bulan).padStart(2, '0')}.`
      );
    }

    const summaryRows = buildShpbSummaryRows(tahun, bulan, rows, adjMap, options);
    await upsertInChunks(
      'shpb_monthly_summary',
      summaryRows as unknown as Array<Record<string, unknown>>,
      'tahun,bulan,kode_wilayah,kode_kom',
      500,
      (p) =>
        onProgress?.({
          ...p,
          message: `Membangun ulang ringkasan SHPB ${p.done} / ${p.total} baris...`,
        })
    );

    const newSumKeys = new Set(
      summaryRows.map((s) => `${s.kode_wilayah}|${s.kode_kom}`)
    );
    const existingSums = await fetchAllPaged<{
      id: string | number;
      kode_wilayah: string;
      kode_kom: string;
    }>(
      () =>
        supabase!
          .from('shpb_monthly_summary')
          .select('id, kode_wilayah, kode_kom')
          .eq('tahun', tahun)
          .eq('bulan', bulan),
      1000,
      'shpb_monthly_summary'
    );
    const obsoleteSumIds = existingSums
      .filter((s) => !newSumKeys.has(`${String(s.kode_wilayah)}|${String(s.kode_kom)}`))
      .map((s) => s.id);
    if (obsoleteSumIds.length > 0) {
      await deleteObsoleteByIds('shpb_monthly_summary', obsoleteSumIds);
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from('shpb_periods')
      .update({ updated_at: nowIso })
      .eq('tahun', tahun)
      .eq('bulan', bulan);

    return summaryRows.length;
  },

  /**
   * Stale-While-Revalidate Sync untuk SHPB:
   * Cek `updated_at` pada `shpb_periods` dan hanya tarik bulan yang baru/berubah.
   */
  async syncFromCloud(
    forceFull = false,
    onProgress?: ChunkProgressCallback
  ): Promise<ShpbSyncResult> {
    const cacheClearedForProjectSwitch = await this.ensureProjectCacheNamespace();
    const [localMonths, localAdjustments] = await Promise.all([
      this.listMonths(),
      this.listAdjustments(),
    ]);
    if (!isSupabaseConfigured() || !supabase) {
      return {
        months: localMonths,
        adjustments: localAdjustments,
        cloudPeriodIds: [],
        updatedCount: 0,
        cacheClearedForProjectSwitch,
        lastSyncAt: new Date().toISOString(),
      };
    }

    const cloudPeriods = await this.listCloudPeriods();
    const localById = new Map(localMonths.map((m) => [m.id, m]));
    const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
    const prevUpdatedMap: Record<string, string> = mapRaw
      ? (JSON.parse(mapRaw) as Record<string, string>)
      : {};
    const nextUpdatedMap: Record<string, string> = {};
    const cloudPeriodIds: string[] = [];
    const monthsToUpsert: ShpbMonthDataset[] = [];
    let updatedCount = 0;

    for (let i = 0; i < cloudPeriods.length; i++) {
      const p = cloudPeriods[i];
      const tahun = Number(p.tahun);
      const bulan = Number(p.bulan);
      const pid = makeShpbPeriodId(tahun, bulan);
      cloudPeriodIds.push(pid);
      nextUpdatedMap[pid] = p.updated_at || p.uploaded_at || '';

      const existing = localById.get(pid);
      const needsFetch =
        forceFull ||
        !existing ||
        existing.isSimulated ||
        prevUpdatedMap[pid] !== nextUpdatedMap[pid];

      if (needsFetch) {
        onProgress?.({
          table: 'shpb_observations',
          done: i + 1,
          total: cloudPeriods.length,
          message: `Menyinkronkan SHPB ${tahun}-${String(bulan).padStart(2, '0')}...`,
        });

        const { rows, adjustments } = await this.fetchObservationsAndAdjustmentsCloud(
          tahun,
          bulan
        );
        const computed = computeStatsFromRows(rows);
        monthsToUpsert.push({
          id: pid,
          tahun,
          bulan,
          sourceFileName: p.nama_file || `Supabase (${pid})`,
          uploadedAt: p.uploaded_at || p.updated_at || new Date().toISOString(),
          isSimulated: false,
          rows,
          stats: {
            rowCount: computed.rowCount,
            respondenCount: computed.respondenCount,
            komoditasCount: computed.komoditasCount,
            vhpbs1Count: computed.vhpbs1Count,
            vhpbs2Count: computed.vhpbs2Count,
            zeroPriceCount: computed.zeroPriceCount,
          },
        });

        await this.deleteAdjustmentsByPeriod(pid);
        if (adjustments.length > 0) {
          await this.upsertAdjustments(adjustments);
        }
        updatedCount += 1;
      }
    }

    const cloudSet = new Set(cloudPeriodIds);
    for (const oldPid of Object.keys(prevUpdatedMap)) {
      if (!cloudSet.has(oldPid)) {
        const localItem = localById.get(oldPid);
        if (localItem && !localItem.isSimulated) {
          await this.deleteMonthLocal(oldPid, true);
        }
      }
    }

    if (monthsToUpsert.length > 0) {
      await this.upsertMonths(monthsToUpsert);
    }

    const lastSyncAt = new Date().toISOString();
    await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(nextUpdatedMap));
    await setMeta(META_LAST_SYNC, lastSyncAt);

    const [nextMonths, nextAdjustments] = await Promise.all([
      this.listMonths(),
      this.listAdjustments(),
    ]);

    return {
      months: nextMonths,
      adjustments: nextAdjustments,
      cloudPeriodIds,
      updatedCount,
      cacheClearedForProjectSwitch,
      lastSyncAt,
    };
  },

  /**
   * Migrasi data SHPB non-demo lokal ke Supabase (beserta adjustment-nya).
   */
  async migrateLocalToCloud(
    months: ShpbMonthDataset[],
    adjustments: ShpbRowAdjustment[],
    onProgress?: ChunkProgressCallback,
    options?: { tolerance?: number; extremePct?: number }
  ): Promise<number> {
    if (!supabase) {
      throw new Error('Supabase belum dikonfigurasi.');
    }
    const candidates = months.filter((m) => !m.isSimulated);
    let count = 0;

    for (const m of candidates) {
      const monthAdjs = adjustments.filter((a) => a.periodId === m.id);
      if (monthAdjs.length > 0) {
        const dbAdjs = monthAdjs.map((a) =>
          localAdjToDb(
            m.tahun,
            m.bulan,
            a,
            m.rows.find((r) => r.rowKey === a.rowKey)
          )
        );
        await upsertInChunks(
          'shpb_adjustments',
          dbAdjs as unknown as Array<Record<string, unknown>>,
          'tahun,bulan,row_key',
          500,
          (p) =>
            onProgress?.({
              ...p,
              message: `Memigrasikan adjustment SHPB ${p.done} / ${p.total}...`,
            })
        );
      }

      await this.saveMonthToCloud(m, true, monthAdjs, onProgress, options);
      count += 1;
    }

    return count;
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
