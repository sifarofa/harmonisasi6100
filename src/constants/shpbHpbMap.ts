/**
 * Daftar 29 komoditas SHPB yang dipetakan untuk alat bantu isi Harmonisasi HPB.
 */
export const SHPB_HPB_HARMONISASI_COMMODITIES: string[] = [
  'BAWANG MERAH',
  'BAWANG PUTIH',
  'BERAS BIASA',
  'CABE MERAH',
  'CABE RAWIT',
  'DAGING AYAM RAS',
  'DAGING SAPI',
  'ELPIJI SUBSIDI',
  'ELPIJI NON SUBSIDI',
  'BENSIN',
  'CAT TEMBOK',
  'GULA MURNI PUTIH',
  'IKAN KEMBUNG HIDUP/SEGAR/DINGIN',
  'IKAN TONGKOL HIDUP/SEGAR/DINGIN',
  'JAGUNG',
  'JERUK',
  'GETAH KARET',
  'MIE INSTAN',
  'MINYAK GORENG',
  'KELAPA SAWIT (TBS)',
  'SEMEN',
  'SHEET (LEMBARAN) SENG',
  'SKM (ROKOK/SIGARET KRETEK MESIN)',
  'SPM (ROKOK/SIGARET PUTIH MESIN)',
  'SUSU BUBUK',
  'SUSU BUBUK UNTUK BAYI',
  'TELUR KONSUMSI AYAM RAS',
  'TEPUNG GANDUM/TERIGU',
  'UDANG HIDUP/SEGAR/DINGIN',
];

function normalizeName(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const HPB_SET = new Set(SHPB_HPB_HARMONISASI_COMMODITIES.map(normalizeName));

export function isHpbHarmonisasiCommodity(name: string): boolean {
  const norm = normalizeName(name);
  if (!norm) return false;
  if (HPB_SET.has(norm)) return true;

  // Pencocokan toleran untuk perbedaan spasi minor pada tanda kurung atau slash
  if (norm === 'CABAI MERAH') return true;
  if (norm === 'CABAI RAWIT') return true;
  if (norm.startsWith('IKAN KEMBUNG HIDUP')) return true;
  if (norm.startsWith('IKAN TONGKOL HIDUP')) return true;
  if (norm.startsWith('UDANG HIDUP')) return true;
  if (norm === 'TEPUNG TERIGU') return true;
  if (norm === 'KELAPA SAWIT') return true;
  if (norm === 'TELUR AYAM RAS') return true;

  return false;
}
