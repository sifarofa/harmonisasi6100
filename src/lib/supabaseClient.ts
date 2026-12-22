import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type SyncStatus = 'connected' | 'syncing' | 'local' | 'error';

export interface CloudHealthResult {
  configured: boolean;
  ok: boolean;
  harmonisasiOk: boolean;
  shpbOk: boolean;
  harmonisasiCount: number | null;
  shpbCount: number | null;
  checkedAt: string;
  error: string | null;
}

export interface ChunkProgressInfo {
  table: string;
  done: number;
  total: number;
  message?: string;
}

export type ChunkProgressCallback = (info: ChunkProgressInfo) => void;

function normalizeSupabaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Strip accidental /rest/v1 or /rest/v1/ suffix and trailing slashes
  cleaned = cleaned.replace(/\/+$/, '');
  cleaned = cleaned.replace(/\/rest\/v1$/i, '');
  cleaned = cleaned.replace(/\/+$/, '');

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (!/^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname)) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

const rawEnvUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const rawEnvKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim();

// Guard against accidentally placing a secret/service_role key in client env
const isForbiddenSecretKey = Boolean(
  rawEnvKey &&
    (rawEnvKey.startsWith('sb_secret_') || /service_role/i.test(rawEnvKey))
);

const resolvedSupabaseUrl = normalizeSupabaseUrl(rawEnvUrl);
const resolvedSupabaseKey =
  rawEnvKey && !isForbiddenSecretKey ? rawEnvKey : null;

export const supabase: SupabaseClient | null =
  resolvedSupabaseUrl && resolvedSupabaseKey
    ? createClient(resolvedSupabaseUrl, resolvedSupabaseKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      })
    : null;

export function isSupabaseConfigured(): boolean {
  return supabase !== null;
}

export function getActiveSupabaseUrl(): string | null {
  return resolvedSupabaseUrl;
}

export function getSupabaseConfigWarning(): string | null {
  if (isForbiddenSecretKey) {
    return 'Key yang dimasukkan tampak seperti secret/service_role key. Gunakan Publishable Key (anon) di frontend.';
  }
  if (rawEnvUrl && !resolvedSupabaseUrl) {
    return 'VITE_SUPABASE_URL tidak valid. Harus berupa URL dasar https://<project>.supabase.co.';
  }
  if (!rawEnvUrl || !rawEnvKey) {
    return 'ENV Supabase belum diset (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY). Aplikasi berjalan dalam Mode Lokal (IndexedDB).';
  }
  return null;
}

interface PostgrestLikeError {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
  status?: number;
}

export function formatSupabaseError(error: unknown, tableName?: string): string {
  const target = tableName ? ` (tabel ${tableName})` : '';
  if (!error) return `Terjadi kesalahan yang tidak diketahui pada Supabase${target}.`;

  if (typeof error === 'string') {
    return `${error}${target}`;
  }

  const err = error as PostgrestLikeError;
  const code = String(err.code ?? '');
  const status = Number(err.status ?? 0);
  const rawMsg = String(err.message ?? err.details ?? '');
  const lowerMsg = rawMsg.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    code === '42501' ||
    lowerMsg.includes('permission denied') ||
    lowerMsg.includes('row-level security') ||
    lowerMsg.includes('jwt')
  ) {
    return `Akses ditolak / izin RLS kurang${target} (kode ${status || code || '403'}). Periksa kebijakan RLS & publishable key Supabase.`;
  }

  if (
    status === 404 ||
    code === 'PGRST205' ||
    code === '42P01' ||
    lowerMsg.includes('does not exist') ||
    lowerMsg.includes('could not find the table')
  ) {
    return `Tabel tidak ditemukan di Supabase${target} (404). Pastikan skema 7 tabel public sudah dibuat.`;
  }

  if (code === '23505' || lowerMsg.includes('duplicate key')) {
    return `Terjadi duplikasi data / konflik constraint unik${target}.`;
  }

  if (
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('network request failed') ||
    lowerMsg.includes('aborted') ||
    lowerMsg.includes('timeout')
  ) {
    return `Koneksi ke Supabase terputus atau timeout${target}. Periksa jaringan internet Anda.`;
  }

  if (rawMsg) {
    return `Gagal mengakses Supabase${target}: ${rawMsg}`;
  }

  return `Gagal mengakses Supabase${target}.`;
}

/**
 * Cek koneksi ringan ke tabel harmonisasi_periods dan shpb_periods.
 * Tidak memanggil GET /rest/v1/ root agar publishable key tidak mendapat HTTP 401.
 */
export async function checkSupabaseHealth(): Promise<CloudHealthResult> {
  const checkedAt = new Date().toISOString();
  if (!supabase) {
    return {
      configured: false,
      ok: false,
      harmonisasiOk: false,
      shpbOk: false,
      harmonisasiCount: null,
      shpbCount: null,
      checkedAt,
      error: getSupabaseConfigWarning(),
    };
  }

  try {
    const [harmRes, shpbRes] = await Promise.all([
      supabase
        .from('harmonisasi_periods')
        .select('id', { count: 'exact', head: true }),
      supabase
        .from('shpb_periods')
        .select('id', { count: 'exact', head: true }),
    ]);

    const harmonisasiOk = !harmRes.error;
    const shpbOk = !shpbRes.error;
    const errors: string[] = [];
    if (harmRes.error) {
      errors.push(formatSupabaseError(harmRes.error, 'harmonisasi_periods'));
    }
    if (shpbRes.error) {
      errors.push(formatSupabaseError(shpbRes.error, 'shpb_periods'));
    }

    return {
      configured: true,
      ok: harmonisasiOk && shpbOk,
      harmonisasiOk,
      shpbOk,
      harmonisasiCount: harmonisasiOk ? harmRes.count ?? 0 : null,
      shpbCount: shpbOk ? shpbRes.count ?? 0 : null,
      checkedAt,
      error: errors.length > 0 ? errors.join(' | ') : null,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      harmonisasiOk: false,
      shpbOk: false,
      harmonisasiCount: null,
      shpbCount: null,
      checkedAt,
      error: formatSupabaseError(err),
    };
  }
}

interface PageableQueryBuilder<T> {
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => {
    range: (
      from: number,
      to: number
    ) => PromiseLike<{ data: T[] | null; error: PostgrestLikeError | null }>;
  };
}

/**
 * Ambil seluruh baris PostgREST menggunakan pagination .range() (anti-limit 1.000 baris).
 * Wajib memakai .order('id', { ascending: true }) agar urutan antar halaman deterministik.
 */
export async function fetchAllPaged<T>(
  buildQuery: () => PageableQueryBuilder<T>,
  pageSize = 1000,
  tableName?: string
): Promise<T[]> {
  const results: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await buildQuery()
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(formatSupabaseError(error, tableName));
    }

    const batch = data ?? [];
    results.push(...batch);

    if (batch.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return results;
}

/**
 * Batch upsert per chunk (default 500 baris) dengan callback progres nyata.
 * Jika satu batch gagal, langsung lempar error jujur berisi jumlah baris berhasil vs gagal.
 */
export async function upsertInChunks(
  table: string,
  rows: Array<Record<string, unknown>>,
  onConflict: string,
  chunkSize = 500,
  onProgress?: ChunkProgressCallback
): Promise<{ inserted: number; total: number }> {
  if (!supabase) {
    throw new Error('Supabase belum dikonfigurasi (Mode Lokal).');
  }
  const total = rows.length;
  if (total === 0) {
    onProgress?.({ table, done: 0, total: 0 });
    return { inserted: 0, total: 0 };
  }

  let done = 0;
  for (let i = 0; i < total; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) {
      const failed = total - done;
      throw new Error(
        `Upload ke tabel ${table} terhenti: ${done} baris berhasil, ${failed} baris gagal/belum terkirim. ${formatSupabaseError(error, table)}`
      );
    }
    done += chunk.length;
    onProgress?.({ table, done, total });
  }

  return { inserted: done, total };
}
