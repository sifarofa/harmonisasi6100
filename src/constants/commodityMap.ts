import { CommodityDef, SurveyLevel } from '../types/price';

/**
 * 39 Komoditas Canonical Harmonisasi Harga Kalimantan Barat (6100).
 * No. 1–38 selaras dengan struktur HK/HPB/HD/HKD; No. 39 khusus SHP.
 */
export const COMMODITIES: CommodityDef[] = [
  {
    id: 1,
    canonicalName: 'BAHAN BAKAR RUMAH TANGGA (LPG)',
    category: 'Energi & Bahan Bakar',
    aliases: [
      'BAHAN BAKAR RUMAH TANGGA',
      'BAHAN BAKAR RUMAH TANGGA (GAS LPG)',
      'BAHAN BAKAR RUMAH TANGGA (LPG)',
      'GAS LPG',
      'LPG',
      'ELPIJI',
    ],
  },
  { id: 2, canonicalName: 'BAWANG MERAH', category: 'Bumbu & Hortikultura', aliases: ['BAWANG MERAH'] },
  { id: 3, canonicalName: 'BAWANG PUTIH', category: 'Bumbu & Hortikultura', aliases: ['BAWANG PUTIH'] },
  { id: 4, canonicalName: 'BENSIN', category: 'Energi & Bahan Bakar', aliases: ['BENSIN', 'BBM', 'PERTALITE'] },
  {
    id: 5,
    canonicalName: 'BERAS / GABAH',
    category: 'Pangan Pokok',
    aliases: ['BERAS', 'GABAH', 'BERAS / GABAH', 'BERAS/GABAH', 'GABAH KERING PANEN', 'GABAH KERING GILING'],
  },
  { id: 6, canonicalName: 'CABAI MERAH', category: 'Bumbu & Hortikultura', aliases: ['CABAI MERAH', 'CABAI MERAH BESAR', 'CABE MERAH'] },
  { id: 7, canonicalName: 'CABAI RAWIT', category: 'Bumbu & Hortikultura', aliases: ['CABAI RAWIT', 'CABE RAWIT'] },
  { id: 8, canonicalName: 'DAGING AYAM KAMPUNG', category: 'Protein Hewani', aliases: ['DAGING AYAM KAMPUNG', 'AYAM KAMPUNG'] },
  {
    id: 9,
    canonicalName: 'DAGING AYAM RAS',
    category: 'Protein Hewani',
    aliases: ['DAGING AYAM RAS', 'AYAM RAS PEDAGING', 'AYAM RAS'],
  },
  {
    id: 10,
    canonicalName: 'DAGING SAPI',
    category: 'Protein Hewani',
    aliases: ['DAGING SAPI', 'DAGING SAPI (SAPI POTONG)', 'SAPI POTONG'],
  },
  { id: 11, canonicalName: 'GULA PASIR', category: 'Pangan Pokok', aliases: ['GULA PASIR', 'GULA'] },
  { id: 12, canonicalName: 'IKAN BANDENG', category: 'Perikanan', aliases: ['IKAN BANDENG'] },
  {
    id: 13,
    canonicalName: 'IKAN KEMBUNG',
    category: 'Perikanan',
    aliases: [
      'IKAN KEMBUNG',
      'IKAN KEMBUNG/IKAN GEMBUNG/ IKAN BANYAR/IKAN GEMBOLO/ IKAN ASO-ASO',
      'IKAN KEMBUNG/IKAN GEMBUNG/IKAN BANYAR/IKAN GEMBOLO/IKAN ASO-ASO',
      'IKAN KEMBUNG / IKAN GEMBUNG / IKAN BANYAR / IKAN GEMBOLO / IKAN ASO-ASO',
      'IKAN GEMBUNG',
    ],
  },
  { id: 14, canonicalName: 'IKAN LAYANG', category: 'Perikanan', aliases: ['IKAN LAYANG', 'IKAN BENGKOL'] },
  { id: 15, canonicalName: 'IKAN TONGKOL', category: 'Perikanan', aliases: ['IKAN TONGKOL'] },
  { id: 16, canonicalName: 'JAGUNG', category: 'Pangan Pokok', aliases: ['JAGUNG', 'JAGUNG PIPILAN'] },
  {
    id: 17,
    canonicalName: 'KARET',
    category: 'Perkebunan',
    aliases: ['KARET', 'GETAH KARET', 'BOKAR'],
  },
  { id: 18, canonicalName: 'KACANG PANJANG', category: 'Sayuran & Buah', aliases: ['KACANG PANJANG'] },
  { id: 19, canonicalName: 'KANGKUNG', category: 'Sayuran & Buah', aliases: ['KANGKUNG'] },
  { id: 20, canonicalName: 'KELAPA', category: 'Perkebunan', aliases: ['KELAPA', 'KELAPA BIJI', 'KELAPA TUA'] },
  { id: 21, canonicalName: 'KENTANG', category: 'Sayuran & Buah', aliases: ['KENTANG'] },
  { id: 22, canonicalName: 'MIE INSTAN', category: 'Makanan Jadi', aliases: ['MIE INSTAN', 'MI INSTAN'] },
  { id: 23, canonicalName: 'MINYAK GORENG', category: 'Pangan Pokok', aliases: ['MINYAK GORENG', 'MINYAK GORENG KEMASAN'] },
  {
    id: 24,
    canonicalName: 'SAWIT',
    category: 'Perkebunan',
    aliases: ['SAWIT', 'KELAPA SAWIT', 'TBS', 'TANDAN BUAH SEGAR', 'MINYAK KELAPA SAWIT'],
  },
  { id: 25, canonicalName: 'PISANG', category: 'Sayuran & Buah', aliases: ['PISANG'] },
  { id: 26, canonicalName: 'ROKOK KRETEK', category: 'Lainnya', aliases: ['ROKOK KRETEK', 'ROKOK KRETEK FILTER'] },
  { id: 27, canonicalName: 'ROKOK PUTIH', category: 'Lainnya', aliases: ['ROKOK PUTIH'] },
  { id: 28, canonicalName: 'SABUN CUCI', category: 'Lainnya', aliases: ['SABUN CUCI', 'DETERJEN'] },
  { id: 29, canonicalName: 'SAWI HIJAU', category: 'Sayuran & Buah', aliases: ['SAWI HIJAU', 'SAWI'] },
  { id: 30, canonicalName: 'SEMANGKA', category: 'Sayuran & Buah', aliases: ['SEMANGKA'] },
  { id: 31, canonicalName: 'SUSU BUBUK', category: 'Protein Hewani', aliases: ['SUSU BUBUK', 'SUSU'] },
  { id: 32, canonicalName: 'TAHU MENTAH', category: 'Protein Nabati', aliases: ['TAHU MENTAH', 'TAHU'] },
  { id: 33, canonicalName: 'TARIF LISTRIK', category: 'Energi & Bahan Bakar', aliases: ['TARIF LISTRIK', 'LISTRIK'] },
  { id: 34, canonicalName: 'TEPUNG TERIGU', category: 'Pangan Pokok', aliases: ['TEPUNG TERIGU', 'TERIGU'] },
  { id: 35, canonicalName: 'TELUR AYAM RAS', category: 'Protein Hewani', aliases: ['TELUR AYAM RAS', 'TELUR AYAM'] },
  { id: 36, canonicalName: 'TEMPE', category: 'Protein Nabati', aliases: ['TEMPE'] },
  {
    id: 37,
    canonicalName: 'TOMAT',
    category: 'Bumbu & Hortikultura',
    aliases: ['TOMAT', 'TOMAT SAYUR'],
  },
  {
    id: 38,
    canonicalName: 'UDANG BASAH',
    category: 'Perikanan',
    aliases: ['UDANG BASAH', 'UDANG'],
  },
  {
    id: 39,
    canonicalName: 'TARIF ANGKUTAN UDARA',
    category: 'Jasa & Transportasi',
    aliases: ['TARIF ANGKUTAN UDARA', 'ANGKUTAN UDARA', 'TIKET PESAWAT'],
    shpOnly: true,
  },
];

export const COMMODITIES_BY_ID: Record<number, CommodityDef> = Object.fromEntries(
  COMMODITIES.map((c) => [c.id, c])
);

export function normalizeCommodityLabel(raw: string): string {
  return raw
    .toString()
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const ALIAS_LOOKUP: Record<string, CommodityDef> = {};
for (const c of COMMODITIES) {
  ALIAS_LOOKUP[normalizeCommodityLabel(c.canonicalName)] = c;
  for (const alias of c.aliases) {
    ALIAS_LOOKUP[normalizeCommodityLabel(alias)] = c;
  }
}

export interface CommodityResolution {
  commodityId: number;
  canonicalName: string;
  originalLabel: string;
  aliasMatched: boolean;
}

/**
 * Resolusi nama & nomor komoditas ke canonical ID (1..39).
 * - Khusus SHP: wajib cocok berdasarkan NAMA (bukan No.), karena penomoran SHP hanya 1, 2, 3.
 * - Level HK/HPB/HD/HKD: cocokkan No. (1..38) sekaligus normalisasi alias.
 */
export function resolveCommodity(
  level: SurveyLevel,
  excelNo: number | null,
  rawName: string
): CommodityResolution | null {
  const cleanOriginal = rawName
    .toString()
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanOriginal) return null;
  const norm = normalizeCommodityLabel(cleanOriginal);

  // Khusus SHP: cocokkan berdasarkan nama komoditas
  if (level === 'SHP') {
    const direct = ALIAS_LOOKUP[norm];
    if (direct) {
      return {
        commodityId: direct.id,
        canonicalName: direct.canonicalName,
        originalLabel: cleanOriginal,
        aliasMatched: norm !== normalizeCommodityLabel(direct.canonicalName),
      };
    }
    if (norm.includes('BERAS') || norm.includes('GABAH')) {
      return {
        commodityId: 5,
        canonicalName: COMMODITIES_BY_ID[5].canonicalName,
        originalLabel: cleanOriginal,
        aliasMatched: true,
      };
    }
    if (norm.includes('SAWIT') || norm.includes('TBS')) {
      return {
        commodityId: 24,
        canonicalName: COMMODITIES_BY_ID[24].canonicalName,
        originalLabel: cleanOriginal,
        aliasMatched: true,
      };
    }
    if (norm.includes('ANGKUTAN UDARA') || norm.includes('PESAWAT')) {
      return {
        commodityId: 39,
        canonicalName: COMMODITIES_BY_ID[39].canonicalName,
        originalLabel: cleanOriginal,
        aliasMatched: norm !== 'TARIF ANGKUTAN UDARA',
      };
    }
    // Fallback untuk komoditas SHP tambahan jika ada di masa depan
    return {
      commodityId: 39,
      canonicalName: cleanOriginal.toUpperCase(),
      originalLabel: cleanOriginal,
      aliasMatched: false,
    };
  }

  // Untuk HK, HPB, HD, HKD: cek alias spesifik terlebih dulu
  const exactAlias = ALIAS_LOOKUP[norm];
  if (exactAlias && (!excelNo || excelNo === exactAlias.id || excelNo > 38)) {
    return {
      commodityId: exactAlias.id,
      canonicalName: exactAlias.canonicalName,
      originalLabel: cleanOriginal,
      aliasMatched: norm !== normalizeCommodityLabel(exactAlias.canonicalName),
    };
  }

  // Pencocokan berbasis No. (1..38) untuk menjamin lintas level sejajar
  if (excelNo !== null && excelNo >= 1 && excelNo <= 38) {
    const byId = COMMODITIES_BY_ID[excelNo];
    // Periksa apakah label ini adalah salah satu alias resmi No. tsb
    const isKnownAlias =
      byId.aliases.some((a) => normalizeCommodityLabel(a) === norm) ||
      norm === normalizeCommodityLabel(byId.canonicalName);

    // Khusus pencocokan partial untuk alias terkenal (seperti IKAN KEMBUNG / GABAH / LPG)
    const isPartialKnown =
      (excelNo === 1 && norm.includes('BAHAN BAKAR RUMAH TANGGA')) ||
      (excelNo === 5 && (norm.includes('BERAS') || norm.includes('GABAH'))) ||
      (excelNo === 9 && norm.includes('AYAM RAS')) ||
      (excelNo === 10 && norm.includes('DAGING SAPI')) ||
      (excelNo === 13 && norm.includes('KEMBUNG')) ||
      (excelNo === 17 && norm.includes('KARET')) ||
      (excelNo === 37 && norm.includes('TOMAT')) ||
      (excelNo === 38 && norm.includes('UDANG'));

    if (isKnownAlias || isPartialKnown) {
      return {
        commodityId: excelNo,
        canonicalName: byId.canonicalName,
        originalLabel: cleanOriginal,
        aliasMatched: norm !== normalizeCommodityLabel(byId.canonicalName),
      };
    }

    // Jika pada file asli BPS nama baris No. X berbeda dari daftar default,
    // tetap gabungkan berdasarkan No. agar harmonisasi lintas level tetap jalan
    // dan simpan nama asli file.
    return {
      commodityId: excelNo,
      canonicalName: cleanOriginal.toUpperCase(),
      originalLabel: cleanOriginal,
      aliasMatched: false,
    };
  }

  // Jika tidak ada No. valid, cek alias lookup terakhir
  if (exactAlias) {
    return {
      commodityId: exactAlias.id,
      canonicalName: exactAlias.canonicalName,
      originalLabel: cleanOriginal,
      aliasMatched: norm !== normalizeCommodityLabel(exactAlias.canonicalName),
    };
  }

  return null;
}

/**
 * Helper untuk membuat nama tampilan rapi (Title Case nyaman dibaca).
 */
export function formatCommodityDisplay(name: string): string {
  return name;
}
