import { RegionInfo, SurveyLevel } from '../types/price';

/**
 * Daftar wilayah BPS Provinsi Kalimantan Barat (6100) dan 14 Kab/Kota.
 * Urutan default menempatkan Kalbar (6100) di paling atas untuk tampilan matriks.
 */
export const REGIONS: RegionInfo[] = [
  {
    code: '6100',
    name: 'Kalimantan Barat',
    shortName: 'Kalbar',
    isProvince: true,
    aliases: ['kalbar', 'kalimantan barat', 'provinsi kalimantan barat', '6100', 'gabungan', 'provinsi'],
  },
  {
    code: '6101',
    name: 'Sambas',
    shortName: 'Sambas',
    aliases: ['sambas', 'kab. sambas', 'kabupaten sambas', '6101'],
  },
  {
    code: '6102',
    name: 'Bengkayang',
    shortName: 'Bengkayang',
    aliases: ['bengkayang', 'kab. bengkayang', 'kabupaten bengkayang', '6102'],
  },
  {
    code: '6103',
    name: 'Landak',
    shortName: 'Landak',
    aliases: ['landak', 'kab. landak', 'kabupaten landak', '6103'],
  },
  {
    code: '6104',
    name: 'Mempawah',
    shortName: 'Mempawah',
    aliases: ['mempawah', 'kab. mempawah', 'kabupaten mempawah', 'pontianak kab', '6104'],
  },
  {
    code: '6105',
    name: 'Sanggau',
    shortName: 'Sanggau',
    aliases: ['sanggau', 'kab. sanggau', 'kabupaten sanggau', '6105'],
  },
  {
    code: '6106',
    name: 'Ketapang',
    shortName: 'Ketapang',
    aliases: ['ketapang', 'kab. ketapang', 'kabupaten ketapang', '6106'],
  },
  {
    code: '6107',
    name: 'Sintang',
    shortName: 'Sintang',
    aliases: ['sintang', 'kab. sintang', 'kabupaten sintang', '6107'],
  },
  {
    code: '6108',
    name: 'Kapuas Hulu',
    shortName: 'Kapuas Hulu',
    aliases: ['kapuas hulu', 'kapuashulu', 'kab. kapuas hulu', 'kabupaten kapuas hulu', '6108'],
  },
  {
    code: '6109',
    name: 'Sekadau',
    shortName: 'Sekadau',
    aliases: ['sekadau', 'kab. sekadau', 'kabupaten sekadau', '6109'],
  },
  {
    code: '6110',
    name: 'Melawi',
    shortName: 'Melawi',
    aliases: ['melawi', 'kab. melawi', 'kabupaten melawi', '6110'],
  },
  {
    code: '6111',
    name: 'Kayong Utara',
    shortName: 'Kayong Utara',
    aliases: ['kayong utara', 'kayongutara', 'kab. kayong utara', 'kabupaten kayong utara', '6111'],
  },
  {
    code: '6112',
    name: 'Kubu Raya',
    shortName: 'Kubu Raya',
    aliases: ['kubu raya', 'kuburaya', 'kab. kubu raya', 'kabupaten kubu raya', '6112'],
  },
  {
    code: '6171',
    name: 'Pontianak',
    shortName: 'Pontianak',
    aliases: ['pontianak', 'kota pontianak', 'ptk', '6171'],
  },
  {
    code: '6172',
    name: 'Singkawang',
    shortName: 'Singkawang',
    aliases: ['singkawang', 'kota singkawang', 'skw', '6172'],
  },
];

export const REGIONS_BY_CODE: Record<string, RegionInfo> = Object.fromEntries(
  REGIONS.map((r) => [r.code, r])
);

export const REGENCY_REGIONS: RegionInfo[] = REGIONS.filter((r) => !r.isProvince);

const ALL_REGIONS = REGIONS.map((r) => r.code);
const RURAL_12_REGIONS = [
  '6100',
  '6101',
  '6102',
  '6103',
  '6104',
  '6105',
  '6106',
  '6107',
  '6108',
  '6109',
  '6110',
  '6111',
  '6112',
];

/**
 * Cakupan wilayah resmi tiap level survei.
 * Wilayah di luar daftar ditampilkan sebagai "N/A" (tidak dicakup).
 */
export const LEVEL_REGION_COVERAGE: Record<SurveyLevel, string[]> = {
  HK: ['6100', '6106', '6107', '6111', '6171', '6172'], // 5 kab/kota IHK + Kalbar
  HPB: ALL_REGIONS, // 14 kab/kota + Kalbar
  SHP: ALL_REGIONS, // 14 kab/kota + Kalbar
  HD: RURAL_12_REGIONS, // 12 kabupaten + Kalbar (tanpa 6171 & 6172)
  HKD: RURAL_12_REGIONS, // 12 kabupaten + Kalbar (tanpa 6171 & 6172)
};

export function isRegionCoveredByLevel(regionCode: string, level: SurveyLevel): boolean {
  return LEVEL_REGION_COVERAGE[level].includes(regionCode);
}

/**
 * Normalisasi string header kolom untuk pencocokan nama wilayah secara presisi.
 */
export function normalizeHeaderText(raw: string): string {
  return raw
    .toString()
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function matchRegionCodeFromHeader(header: string): string | null {
  const norm = normalizeHeaderText(header);
  if (!norm) return null;

  // Cek kode BPS 4 digit terlebih dahulu jika ada di header (mis. "6171 Pontianak")
  const codeMatch = norm.match(/\b(61\d{2})\b/);
  if (codeMatch && REGIONS_BY_CODE[codeMatch[1]]) {
    return codeMatch[1];
  }

  // Cocokkan exact alias dulu agar "Pontianak" dan "Kubu Raya" tidak salah tangkap
  for (const region of REGIONS) {
    if (region.aliases.includes(norm)) {
      return region.code;
    }
  }

  // Cocokkan setelah membuang prefiks kab./kota
  const stripped = norm.replace(/^(kabupaten|kab\.?|kota|provinsi|prov\.?)\s+/i, '').trim();
  for (const region of REGIONS) {
    if (region.aliases.includes(stripped) || region.name.toLowerCase() === stripped) {
      return region.code;
    }
  }

  // Fallback substring hati-hati (urutan nama panjang dulu)
  const sortedByLength = [...REGIONS].sort((a, b) => b.name.length - a.name.length);
  for (const region of sortedByLength) {
    if (stripped.includes(region.name.toLowerCase()) || stripped.includes(region.shortName.toLowerCase())) {
      return region.code;
    }
  }

  return null;
}
