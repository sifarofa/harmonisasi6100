import {
  BackupPayload,
  CommodityRegionRecord,
  PeriodDataset,
  PriceDirection,
  SheetSummary,
  SURVEY_LEVELS,
  SurveyLevel,
  WeekLabel,
} from '../types/price';
import {
  ChunkProgressCallback,
  fetchAllPaged,
  formatSupabaseError,
  getActiveSupabaseUrl,
  isSupabaseConfigured,
  supabase,
  upsertInChunks,
} from '../lib/supabaseClient';
import { buildHarmonizationRows, getPeriodKPIs } from '../utils/analytics';
import { makePeriodId } from '../utils/excelParser';
import { REGIONS_BY_CODE } from '../constants/regions';
import { COMMODITIES_BY_ID } from '../constants/commodityMap';

const DB_NAME = 'harmonisasi-harga-kalbar-6100';
const DB_VERSION = 2;
const STORE_NAME = 'period_datasets';
const STORE_META = 'meta';

const META_ACTIVE_URL = 'activeProjectUrl';
const META_LAST_SYNC = 'lastSyncAt';
const META_CLOUD_UPDATED_MAP = 'cloudUpdatedAtMap';

let memoryFallback: Map<string, PeriodDataset> = new Map();
let memoryMeta: Map<string, string> = new Map();

export function normalizeWeekLabel(raw?: string | null): WeekLabel {
  const norm = (raw ?? 'FINAL').trim().toUpperCase();
  if (norm === 'M1' || norm === 'M2' || norm === 'M3' || norm === 'M4') {
    return norm;
  }
  return 'FINAL';
}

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
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB'));
  });
}

async function getMeta(key: string): Promise<string | null> {
  if (!canUseIndexedDB()) return memoryMeta.get(key) ?? null;
  try {
    const db = await openDatabase();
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
    return memoryMeta.get(key) ?? null;
  }
}

async function setMeta(key: string, value: string): Promise<void> {
  memoryMeta.set(key, value);
  if (!canUseIndexedDB()) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // memory fallback already populated
  }
}

function sortDatasets(list: PeriodDataset[]): PeriodDataset[] {
  return [...list].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (b.month !== a.month) return b.month - a.month;
    return b.weekLabel.localeCompare(a.weekLabel);
  });
}

// ===== Supabase Row Types (Exact 3 Harmonisasi tables) =====
export interface HarmonisasiPeriodDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  minggu: string;
  judul_periode: string;
  nama_file: string;
  active_hk: number;
  active_hpb: number;
  active_shp: number;
  active_hd: number;
  active_hkd: number;
  total_entries: number;
  skor_harmonisasi: number;
  total_konflik: number;
  uploaded_at: string;
  updated_at: string;
}

export interface HarmonisasiEntryDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  minggu: string;
  level: string;
  commodity_no: number;
  kode_wilayah: string;
  nama_wilayah: string;
  canonical_name: string;
  original_label: string;
  status: string;
}

export interface HarmonisasiNoteDbRow {
  id?: string | number;
  tahun: number;
  bulan: number;
  minggu: string;
  level: string;
  commodity_no: number;
  keterangan: string;
}

function makeEntryKey(
  level: string,
  commodityNo: number,
  kodeWilayah: string
): string {
  return `${level}|${commodityNo}|${kodeWilayah}`;
}

function makeNoteKey(level: string, commodityNo: number): string {
  return `${level}|${commodityNo}`;
}

function buildEmptySheetSummaries(): Record<SurveyLevel, SheetSummary> {
  const summaries = {} as Record<SurveyLevel, SheetSummary>;
  for (const level of SURVEY_LEVELS) {
    summaries[level] = {
      level,
      found: false,
      rowCount: 0,
      naik: 0,
      turun: 0,
      stabil: 0,
      matchedAliases: 0,
      unmappedColumns: [],
    };
  }
  return summaries;
}

function reconstructPeriodDataset(
  periodRow: HarmonisasiPeriodDbRow,
  entries: HarmonisasiEntryDbRow[],
  notes: HarmonisasiNoteDbRow[],
  existingLocal?: PeriodDataset
): PeriodDataset {
  const year = Number(periodRow.tahun);
  const month = Number(periodRow.bulan);
  const weekLabel = normalizeWeekLabel(periodRow.minggu);
  const id = makePeriodId(year, month, weekLabel);

  const records: Record<string, CommodityRegionRecord> = {};
  const commodityNames: Record<number, string> = {};
  const originalLabelsByCommodity: Record<number, Partial<Record<SurveyLevel, string>>> = {};
  const sheetSummaries = buildEmptySheetSummaries();
  const seenCommodityByLevel: Record<SurveyLevel, Set<number>> = {
    HK: new Set(),
    HPB: new Set(),
    SHP: new Set(),
    HD: new Set(),
    HKD: new Set(),
  };

  for (const e of entries) {
    const level = e.level as SurveyLevel;
    if (!SURVEY_LEVELS.includes(level)) continue;
    const direction = e.status as PriceDirection;
    if (direction !== 'NAIK' && direction !== 'TURUN' && direction !== 'STABIL') continue;

    const commodityId = Number(e.commodity_no);
    const regionCode = String(e.kode_wilayah);
    const recKey = `${commodityId}:${regionCode}`;

    const canonicalName =
      e.canonical_name ||
      COMMODITIES_BY_ID[commodityId]?.canonicalName ||
      `Komoditas #${commodityId}`;
    const originalLabel = e.original_label || canonicalName;

    commodityNames[commodityId] = canonicalName;
    if (!originalLabelsByCommodity[commodityId]) {
      originalLabelsByCommodity[commodityId] = {};
    }
    originalLabelsByCommodity[commodityId][level] = originalLabel;

    if (!records[recKey]) {
      records[recKey] = {
        commodityId,
        commodityName: canonicalName,
        regionCode,
        levels: {},
        notes: {},
        customNote: existingLocal?.records[recKey]?.customNote ?? '',
      };
    }

    records[recKey].levels[level] = {
      direction,
      originalLabel,
    };

    const s = sheetSummaries[level];
    s.found = true;
    seenCommodityByLevel[level].add(commodityId);
    if (direction === 'NAIK') s.naik += 1;
    else if (direction === 'TURUN') s.turun += 1;
    else if (direction === 'STABIL') s.stabil += 1;
  }

  for (const n of notes) {
    const level = n.level as SurveyLevel;
    if (!SURVEY_LEVELS.includes(level)) continue;
    const commodityId = Number(n.commodity_no);
    const noteText = (n.keterangan ?? '').trim();
    if (!noteText) continue;

    sheetSummaries[level].found = true;
    seenCommodityByLevel[level].add(commodityId);

    // Pasangkan keterangan ke seluruh record komoditas terkait (prioritas 6100 bila belum ada)
    let matchedAny = false;
    for (const rec of Object.values(records)) {
      if (rec.commodityId === commodityId) {
        rec.notes[level] = noteText;
        if (rec.levels[level]) {
          rec.levels[level]!.note = noteText;
        }
        matchedAny = true;
      }
    }
    if (!matchedAny) {
      const recKey = `${commodityId}:6100`;
      const name =
        commodityNames[commodityId] ||
        COMMODITIES_BY_ID[commodityId]?.canonicalName ||
        `Komoditas #${commodityId}`;
      commodityNames[commodityId] = name;
      records[recKey] = {
        commodityId,
        commodityName: name,
        regionCode: '6100',
        levels: {},
        notes: { [level]: noteText },
        customNote: existingLocal?.records[recKey]?.customNote ?? '',
      };
    }
  }

  // Pertahankan customNote lokal jika ada pada record yang tidak ter-emit dari cloud
  if (existingLocal) {
    for (const [k, localRec] of Object.entries(existingLocal.records)) {
      if (localRec.customNote && !records[k]) {
        records[k] = localRec;
      }
    }
  }

  const activeCounts: Record<SurveyLevel, number> = {
    HK: Number(periodRow.active_hk ?? 0),
    HPB: Number(periodRow.active_hpb ?? 0),
    SHP: Number(periodRow.active_shp ?? 0),
    HD: Number(periodRow.active_hd ?? 0),
    HKD: Number(periodRow.active_hkd ?? 0),
  };

  for (const level of SURVEY_LEVELS) {
    sheetSummaries[level].rowCount = seenCommodityByLevel[level].size;
    if (activeCounts[level] > 0) {
      sheetSummaries[level].found = true;
    }
  }

  return {
    id,
    year,
    month,
    weekLabel,
    titleText: periodRow.judul_periode || `ARAH PERUBAHAN HARGA ${year}`,
    sourceFileName: periodRow.nama_file || `Supabase (${id})`,
    uploadedAt: periodRow.uploaded_at || periodRow.updated_at || new Date().toISOString(),
    isSimulated: false,
    records,
    commodityNames,
    originalLabelsByCommodity,
    sheetSummaries,
    aliasMatchCount: existingLocal?.aliasMatchCount ?? 0,
  };
}

function serializePeriodForCloud(dataset: PeriodDataset): {
  periodRow: HarmonisasiPeriodDbRow;
  entryRows: HarmonisasiEntryDbRow[];
  noteRows: HarmonisasiNoteDbRow[];
} {
  const tahun = Number(dataset.year);
  const bulan = Number(dataset.month);
  const minggu = normalizeWeekLabel(dataset.weekLabel);

  const entryMap = new Map<string, HarmonisasiEntryDbRow>();
  const noteMap = new Map<string, HarmonisasiNoteDbRow>();
  const activeByLevel: Record<SurveyLevel, number> = {
    HK: 0,
    HPB: 0,
    SHP: 0,
    HD: 0,
    HKD: 0,
  };

  for (const rec of Object.values(dataset.records)) {
    const commodityNo = Number(rec.commodityId);
    const kodeWilayah = String(rec.regionCode);
    const namaWilayah = REGIONS_BY_CODE[kodeWilayah]?.name ?? kodeWilayah;
    const canonicalName =
      dataset.commodityNames[commodityNo] ||
      rec.commodityName ||
      COMMODITIES_BY_ID[commodityNo]?.canonicalName ||
      `Komoditas #${commodityNo}`;

    for (const level of SURVEY_LEVELS) {
      const obs = rec.levels[level];
      if (
        obs &&
        (obs.direction === 'NAIK' || obs.direction === 'TURUN' || obs.direction === 'STABIL')
      ) {
        const key = makeEntryKey(level, commodityNo, kodeWilayah);
        if (!entryMap.has(key)) {
          entryMap.set(key, {
            tahun,
            bulan,
            minggu,
            level,
            commodity_no: commodityNo,
            kode_wilayah: kodeWilayah,
            nama_wilayah: namaWilayah,
            canonical_name: canonicalName,
            original_label:
              obs.originalLabel ||
              dataset.originalLabelsByCommodity[commodityNo]?.[level] ||
              canonicalName,
            status: obs.direction,
          });
          activeByLevel[level] += 1;
        }
      }

      const noteText = (rec.notes?.[level] || obs?.note || '').trim();
      if (noteText) {
        const nKey = makeNoteKey(level, commodityNo);
        if (!noteMap.has(nKey)) {
          noteMap.set(nKey, {
            tahun,
            bulan,
            minggu,
            level,
            commodity_no: commodityNo,
            keterangan: noteText,
          });
        }
      }
    }
  }

  const allRows = buildHarmonizationRows(dataset);
  const kpis = getPeriodKPIs(dataset, { [bulan]: dataset }, dataset.commodityNames);
  const nowIso = new Date().toISOString();

  const periodRow: HarmonisasiPeriodDbRow = {
    tahun,
    bulan,
    minggu,
    judul_periode: dataset.titleText || `ARAH PERUBAHAN HARGA ${tahun}`,
    nama_file: dataset.sourceFileName || `${makePeriodId(tahun, bulan, minggu)}.xlsx`,
    active_hk: activeByLevel.HK,
    active_hpb: activeByLevel.HPB,
    active_shp: activeByLevel.SHP,
    active_hd: activeByLevel.HD,
    active_hkd: activeByLevel.HKD,
    total_entries: entryMap.size,
    skor_harmonisasi: Number(kpis.harmonizationScore.toFixed(2)),
    total_konflik: allRows.filter((r) => r.status === 'TIDAK_SELARAS').length,
    uploaded_at: dataset.uploadedAt || nowIso,
    updated_at: nowIso,
  };

  return {
    periodRow,
    entryRows: Array.from(entryMap.values()),
    noteRows: Array.from(noteMap.values()),
  };
}

async function deleteObsoleteRowsByIds(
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

export interface HarmonisasiSyncResult {
  datasets: PeriodDataset[];
  cloudPeriodIds: string[];
  updatedCount: number;
  cacheClearedForProjectSwitch: boolean;
  lastSyncAt: string;
}

/**
 * Repositori data Harmonisasi Harga Kalbar (6100)
 * Arsitektur: Cloud-First Supabase + Cache IndexedDB (Stale-While-Revalidate).
 * Otomatis fallback ke IndexedDB lokal bila ENV Supabase belum diset.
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
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  },

  async getLastSyncAt(): Promise<string | null> {
    return getMeta(META_LAST_SYNC);
  },

  /**
   * Pastikan cache IndexedDB tidak mencampur data dari project Supabase lama.
   */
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

  // ===== Supabase Cloud Methods =====
  async listCloudPeriods(): Promise<HarmonisasiPeriodDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<HarmonisasiPeriodDbRow>(
      () => supabase!.from('harmonisasi_periods').select('*'),
      1000,
      'harmonisasi_periods'
    );
  },

  async fetchPeriodFromCloud(
    tahun: number,
    bulan: number,
    weekLabel: WeekLabel | string,
    periodRow?: HarmonisasiPeriodDbRow,
    existingLocal?: PeriodDataset
  ): Promise<PeriodDataset | null> {
    if (!supabase) return null;
    const minggu = normalizeWeekLabel(weekLabel);

    let meta = periodRow;
    if (!meta) {
      const { data, error } = await supabase
        .from('harmonisasi_periods')
        .select('*')
        .eq('tahun', tahun)
        .eq('bulan', bulan)
        .eq('minggu', minggu)
        .maybeSingle();
      if (error) {
        throw new Error(formatSupabaseError(error, 'harmonisasi_periods'));
      }
      if (!data) return null;
      meta = data as HarmonisasiPeriodDbRow;
    }

    const [entries, notes] = await Promise.all([
      fetchAllPaged<HarmonisasiEntryDbRow>(
        () =>
          supabase!
            .from('harmonisasi_entries')
            .select('*')
            .eq('tahun', tahun)
            .eq('bulan', bulan)
            .eq('minggu', minggu),
        1000,
        'harmonisasi_entries'
      ),
      fetchAllPaged<HarmonisasiNoteDbRow>(
        () =>
          supabase!
            .from('harmonisasi_notes')
            .select('*')
            .eq('tahun', tahun)
            .eq('bulan', bulan)
            .eq('minggu', minggu),
        1000,
        'harmonisasi_notes'
      ),
    ]);

    return reconstructPeriodDataset(meta, entries, notes, existingLocal);
  },

  /**
   * Query ramping khusus halaman Time-Series Jan-Des (tanpa download semua kolom/bulan lain).
   */
  async fetchTimeSeriesEntriesCloud(
    tahun: number,
    level: SurveyLevel,
    kodeWilayah: string,
    weekLabel?: WeekLabel
  ): Promise<HarmonisasiEntryDbRow[]> {
    if (!supabase) return [];
    const minggu = weekLabel ? normalizeWeekLabel(weekLabel) : null;
    return fetchAllPaged<HarmonisasiEntryDbRow>(
      () => {
        let q = supabase!
          .from('harmonisasi_entries')
          .select('*')
          .eq('tahun', tahun)
          .eq('level', level)
          .eq('kode_wilayah', kodeWilayah);
        if (minggu) {
          q = q.eq('minggu', minggu);
        }
        return q;
      },
      1000,
      'harmonisasi_entries'
    );
  },

  /**
   * Query ramping untuk mini-heatmap se-Kalbar 1 komoditas.
   */
  async fetchCommodityRegionEntriesCloud(
    tahun: number,
    level: SurveyLevel,
    commodityNo: number
  ): Promise<HarmonisasiEntryDbRow[]> {
    if (!supabase) return [];
    return fetchAllPaged<HarmonisasiEntryDbRow>(
      () =>
        supabase!
          .from('harmonisasi_entries')
          .select('*')
          .eq('tahun', tahun)
          .eq('level', level)
          .eq('commodity_no', commodityNo),
      1000,
      'harmonisasi_entries'
    );
  },

  /**
   * Upload 1 periode Harmonisasi ke Supabase:
   * 1) upsert harmonisasi_entries (500/chunk)
   * 2) upsert harmonisasi_notes (500/chunk)
   * 3) hapus baris usang (hanya SETELAH semua batch baru sukses)
   * 4) upsert harmonisasi_periods
   */
  async savePeriodToCloud(
    dataset: PeriodDataset,
    onProgress?: ChunkProgressCallback
  ): Promise<void> {
    if (dataset.isSimulated) return;
    if (!supabase) return;

    const { periodRow, entryRows, noteRows } = serializePeriodForCloud(dataset);
    const { tahun, bulan, minggu } = periodRow;

    // 1. Batch upsert harmonisasi_entries
    await upsertInChunks(
      'harmonisasi_entries',
      entryRows as unknown as Array<Record<string, unknown>>,
      'tahun,bulan,minggu,level,commodity_no,kode_wilayah',
      500,
      (p) =>
        onProgress?.({
          ...p,
          message: `Mengunggah entri harmonisasi ${p.done} / ${p.total} baris...`,
        })
    );

    // 2. Upsert harmonisasi_notes
    if (noteRows.length > 0) {
      await upsertInChunks(
        'harmonisasi_notes',
        noteRows as unknown as Array<Record<string, unknown>>,
        'tahun,bulan,minggu,level,commodity_no',
        500,
        (p) =>
          onProgress?.({
            ...p,
            message: `Menyimpan catatan Excel ${p.done} / ${p.total} baris...`,
          })
      );
    }

    // 3. Hapus baris lama yang tidak ada di upload terbaru (aman setelah semua batch berhasil)
    const newEntryKeys = new Set(
      entryRows.map((r) => makeEntryKey(r.level, r.commodity_no, r.kode_wilayah))
    );
    const existingEntries = await fetchAllPaged<{
      id: string | number;
      level: string;
      commodity_no: number;
      kode_wilayah: string;
    }>(
      () =>
        supabase!
          .from('harmonisasi_entries')
          .select('id, level, commodity_no, kode_wilayah')
          .eq('tahun', tahun)
          .eq('bulan', bulan)
          .eq('minggu', minggu),
      1000,
      'harmonisasi_entries'
    );
    const obsoleteEntryIds = existingEntries
      .filter(
        (r) =>
          !newEntryKeys.has(
            makeEntryKey(String(r.level), Number(r.commodity_no), String(r.kode_wilayah))
          )
      )
      .map((r) => r.id);
    if (obsoleteEntryIds.length > 0) {
      await deleteObsoleteRowsByIds('harmonisasi_entries', obsoleteEntryIds);
    }

    const newNoteKeys = new Set(
      noteRows.map((r) => makeNoteKey(r.level, r.commodity_no))
    );
    const existingNotes = await fetchAllPaged<{
      id: string | number;
      level: string;
      commodity_no: number;
    }>(
      () =>
        supabase!
          .from('harmonisasi_notes')
          .select('id, level, commodity_no')
          .eq('tahun', tahun)
          .eq('bulan', bulan)
          .eq('minggu', minggu),
      1000,
      'harmonisasi_notes'
    );
    const obsoleteNoteIds = existingNotes
      .filter((r) => !newNoteKeys.has(makeNoteKey(String(r.level), Number(r.commodity_no))))
      .map((r) => r.id);
    if (obsoleteNoteIds.length > 0) {
      await deleteObsoleteRowsByIds('harmonisasi_notes', obsoleteNoteIds);
    }

    // 4. Upsert metadata harmonisasi_periods
    onProgress?.({
      table: 'harmonisasi_periods',
      done: 0,
      total: 1,
      message: `Menyimpan ringkasan periode ${tahun}-${String(bulan).padStart(2, '0')} (${minggu})...`,
    });
    const { error: periodErr } = await supabase
      .from('harmonisasi_periods')
      .upsert(periodRow, { onConflict: 'tahun,bulan,minggu' });
    if (periodErr) {
      throw new Error(formatSupabaseError(periodErr, 'harmonisasi_periods'));
    }
    onProgress?.({
      table: 'harmonisasi_periods',
      done: 1,
      total: 1,
      message: `Periode ${tahun}-${String(bulan).padStart(2, '0')} (${minggu}) tersimpan di Supabase.`,
    });

    // Update local updated_at cache map
    const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
    const updatedMap: Record<string, string> = mapRaw ? (JSON.parse(mapRaw) as Record<string, string>) : {};
    updatedMap[makePeriodId(tahun, bulan, normalizeWeekLabel(minggu))] = periodRow.updated_at;
    await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(updatedMap));
  },

  /**
   * Hapus periode dari Supabase (entries, notes, periods) DAN cache IndexedDB lokal.
   */
  async deletePeriod(
    id: string,
    year: number,
    month: number,
    weekLabel: WeekLabel | string,
    isSimulated?: boolean
  ): Promise<void> {
    if (supabase && !isSimulated) {
      const minggu = normalizeWeekLabel(weekLabel);

      const { error: errEntries } = await supabase
        .from('harmonisasi_entries')
        .delete()
        .eq('tahun', year)
        .eq('bulan', month)
        .eq('minggu', minggu);
      if (errEntries) {
        throw new Error(formatSupabaseError(errEntries, 'harmonisasi_entries'));
      }

      const { error: errNotes } = await supabase
        .from('harmonisasi_notes')
        .delete()
        .eq('tahun', year)
        .eq('bulan', month)
        .eq('minggu', minggu);
      if (errNotes) {
        throw new Error(formatSupabaseError(errNotes, 'harmonisasi_notes'));
      }

      const { error: errPeriods } = await supabase
        .from('harmonisasi_periods')
        .delete()
        .eq('tahun', year)
        .eq('bulan', month)
        .eq('minggu', minggu);
      if (errPeriods) {
        throw new Error(formatSupabaseError(errPeriods, 'harmonisasi_periods'));
      }
    }

    await this.deleteById(id);

    const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
    if (mapRaw) {
      const updatedMap = JSON.parse(mapRaw) as Record<string, string>;
      delete updatedMap[id];
      await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(updatedMap));
    }
  },

  /**
   * Stale-While-Revalidate Sync:
   * Bandingkan `updated_at` dari `harmonisasi_periods` dengan cache lokal,
   * hanya unduh periode yang baru/berubah. Data simulasi lokal tetap aman.
   */
  async syncFromCloud(
    forceFull = false,
    onProgress?: ChunkProgressCallback
  ): Promise<HarmonisasiSyncResult> {
    const cacheClearedForProjectSwitch = await this.ensureProjectCacheNamespace();
    const localList = await this.listAll();
    if (!isSupabaseConfigured() || !supabase) {
      return {
        datasets: localList,
        cloudPeriodIds: [],
        updatedCount: 0,
        cacheClearedForProjectSwitch,
        lastSyncAt: new Date().toISOString(),
      };
    }

    const cloudPeriods = await this.listCloudPeriods();
    const localById = new Map(localList.map((d) => [d.id, d]));

    const mapRaw = await getMeta(META_CLOUD_UPDATED_MAP);
    const prevUpdatedMap: Record<string, string> = mapRaw
      ? (JSON.parse(mapRaw) as Record<string, string>)
      : {};
    const nextUpdatedMap: Record<string, string> = {};
    const cloudPeriodIds: string[] = [];
    const toUpsertLocal: PeriodDataset[] = [];

    let updatedCount = 0;

    for (let i = 0; i < cloudPeriods.length; i++) {
      const p = cloudPeriods[i];
      const minggu = normalizeWeekLabel(p.minggu);
      const pid = makePeriodId(Number(p.tahun), Number(p.bulan), minggu);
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
          table: 'harmonisasi_periods',
          done: i + 1,
          total: cloudPeriods.length,
          message: `Menyinkronkan Harmonisasi ${p.tahun}-${String(p.bulan).padStart(2, '0')} (${minggu})...`,
        });
        const ds = await this.fetchPeriodFromCloud(
          Number(p.tahun),
          Number(p.bulan),
          minggu,
          p,
          existing && !existing.isSimulated ? existing : undefined
        );
        if (ds) {
          toUpsertLocal.push(ds);
          updatedCount += 1;
        }
      }
    }

    // Hapus dari cache lokal hanya periode yang DULU berasal dari cloud (ada di prevUpdatedMap) namun sudah dihapus di server
    const cloudSet = new Set(cloudPeriodIds);
    for (const oldPid of Object.keys(prevUpdatedMap)) {
      if (!cloudSet.has(oldPid)) {
        const localItem = localById.get(oldPid);
        if (localItem && !localItem.isSimulated) {
          await this.deleteById(oldPid);
        }
      }
    }

    if (toUpsertLocal.length > 0) {
      await this.upsertMany(toUpsertLocal);
    }

    const lastSyncAt = new Date().toISOString();
    await setMeta(META_CLOUD_UPDATED_MAP, JSON.stringify(nextUpdatedMap));
    await setMeta(META_LAST_SYNC, lastSyncAt);

    const refreshed = await this.listAll();
    return {
      datasets: refreshed,
      cloudPeriodIds,
      updatedCount,
      cacheClearedForProjectSwitch,
      lastSyncAt,
    };
  },

  /**
   * Migrasi data non-demo yang hanya ada di IndexedDB lokal ke Supabase.
   */
  async migrateLocalToCloud(
    datasets: PeriodDataset[],
    onProgress?: ChunkProgressCallback
  ): Promise<number> {
    if (!supabase) {
      throw new Error('Supabase belum dikonfigurasi.');
    }
    const candidates = datasets.filter((d) => !d.isSimulated);
    let count = 0;
    for (const ds of candidates) {
      await this.savePeriodToCloud(ds, onProgress);
      count += 1;
    }
    return count;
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
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.year === 'number' &&
            typeof item.month === 'number' &&
            item.records
        )
    );
    if (valid.length === 0) {
      throw new Error('File backup tidak berisi data periode yang valid.');
    }
    return valid;
  },
};
