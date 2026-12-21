import {
  CommodityRegionRecord,
  MONTH_NAMES_ID,
  PeriodDataset,
  PriceDirection,
  SURVEY_LEVELS,
  SheetSummary,
  SurveyLevel,
} from '../types/price';
import { COMMODITIES } from '../constants/commodityMap';
import { REGIONS, isRegionCoveredByLevel } from '../constants/regions';
import { makePeriodId } from '../utils/excelParser';

/**
 * Label asli per level untuk mencerminkan struktur nyata file Harmonisasi Harga Kalbar.
 */
function getOriginalLabelForLevel(commodityId: number, level: SurveyLevel, fallback: string): string {
  if (commodityId === 1) {
    if (level === 'HK') return 'BAHAN BAKAR RUMAH TANGGA';
    if (level === 'HPB') return 'BAHAN BAKAR RUMAH TANGGA (GAS LPG)';
    return 'BAHAN BAKAR RUMAH TANGGA (LPG)';
  }
  if (commodityId === 5) {
    return level === 'HD' ? 'GABAH' : 'BERAS';
  }
  if (commodityId === 9) {
    return level === 'HD' ? 'AYAM RAS PEDAGING' : 'DAGING AYAM RAS';
  }
  if (commodityId === 10) {
    return level === 'HD' ? 'DAGING SAPI (SAPI POTONG)' : 'DAGING SAPI';
  }
  if (commodityId === 13) {
    return level === 'HPB' || level === 'HKD'
      ? 'IKAN KEMBUNG/IKAN GEMBUNG/ IKAN BANYAR/IKAN GEMBOLO/ IKAN ASO-ASO'
      : 'IKAN KEMBUNG';
  }
  if (commodityId === 17) {
    return level === 'HPB' ? 'GETAH KARET' : 'KARET';
  }
  if (commodityId === 37) {
    return level === 'HKD' ? 'TOMAT SAYUR' : 'TOMAT';
  }
  if (commodityId === 38) {
    return level === 'HD' ? 'UDANG' : 'UDANG BASAH';
  }
  return fallback;
}

// Deterministic pseudo-random generator so mock data stays consistent across reloads
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getBaseMonthlyDirection(
  commodityId: number,
  month: number,
  rand: () => number
): PriceDirection {
  // Stabil Konsisten (100% stabil atau >= 85% stabil)
  if ([1, 4, 22, 26, 27, 28, 31, 33].includes(commodityId)) {
    if (commodityId === 4 && month === 9) return 'NAIK';
    if (commodityId === 22 && month === 11) return 'NAIK';
    return 'STABIL';
  }

  // Tren Naik bertahap (mis. Daging Sapi, Kopi/Gula, Emas/Rokok/Sawit, Tarif Udara menjelang libur)
  if (commodityId === 10) {
    return [2, 3, 4, 6, 7, 11, 12].includes(month) ? 'NAIK' : 'STABIL';
  }
  if (commodityId === 11) {
    return [3, 4, 5, 8, 9, 12].includes(month) ? 'NAIK' : month === 7 ? 'TURUN' : 'STABIL';
  }
  if (commodityId === 24) {
    // SAWIT
    return [1, 2, 3, 5, 8, 9, 10, 12].includes(month) ? 'NAIK' : month === 6 ? 'TURUN' : 'STABIL';
  }
  if (commodityId === 39) {
    // TARIF ANGKUTAN UDARA (SHP only)
    return [3, 4, 6, 7, 12].includes(month) ? 'NAIK' : [2, 5, 9].includes(month) ? 'TURUN' : 'STABIL';
  }

  // Tren Turun (mis. Jagung, Karet pada pertengahan tahun)
  if (commodityId === 16) {
    return [2, 3, 4, 5, 7, 8].includes(month) ? 'TURUN' : 'STABIL';
  }

  // Sangat Volatil (Bawang Merah, Cabai Merah, Cabai Rawit, Tomat, Telur Ayam Ras)
  if (commodityId === 2) {
    const pattern: PriceDirection[] = ['NAIK', 'TURUN', 'NAIK', 'NAIK', 'TURUN', 'TURUN', 'NAIK', 'TURUN', 'STABIL', 'NAIK', 'TURUN', 'NAIK'];
    return pattern[month - 1];
  }
  if (commodityId === 6) {
    const pattern: PriceDirection[] = ['TURUN', 'NAIK', 'NAIK', 'TURUN', 'TURUN', 'NAIK', 'TURUN', 'NAIK', 'TURUN', 'STABIL', 'NAIK', 'NAIK'];
    return pattern[month - 1];
  }
  if (commodityId === 7) {
    const pattern: PriceDirection[] = ['NAIK', 'NAIK', 'TURUN', 'NAIK', 'TURUN', 'NAIK', 'TURUN', 'TURUN', 'NAIK', 'TURUN', 'NAIK', 'NAIK'];
    return pattern[month - 1];
  }
  if (commodityId === 37) {
    const pattern: PriceDirection[] = ['TURUN', 'NAIK', 'TURUN', 'NAIK', 'STABIL', 'TURUN', 'NAIK', 'TURUN', 'NAIK', 'TURUN', 'STABIL', 'NAIK'];
    return pattern[month - 1];
  }
  if (commodityId === 35) {
    const pattern: PriceDirection[] = ['NAIK', 'STABIL', 'NAIK', 'TURUN', 'STABIL', 'NAIK', 'TURUN', 'STABIL', 'NAIK', 'TURUN', 'NAIK', 'NAIK'];
    return pattern[month - 1];
  }

  // Beras / Gabah (kadang konflik antara HK vs HD saat panen raya)
  if (commodityId === 5) {
    const pattern: PriceDirection[] = ['STABIL', 'NAIK', 'NAIK', 'STABIL', 'TURUN', 'STABIL', 'NAIK', 'STABIL', 'STABIL', 'NAIK', 'STABIL', 'NAIK'];
    return pattern[month - 1];
  }

  // Cenderung stabil untuk komoditas lainnya
  const r = rand();
  if (r < 0.72) return 'STABIL';
  if (r < 0.87) return 'NAIK';
  return 'TURUN';
}

const SAMPLE_NOTES: Record<number, string> = {
  2: 'Pasokan dari luar pulau mengalami keterlambatan distribusi akhir bulan.',
  5: 'Panen raya lokal menurunkan harga gabah tingkat petani, sementara stok beras medium kota masih tinggi.',
  6: 'Curah hujan tinggi memengaruhi hasil panen sentra cabai.',
  7: 'Fluktuasi tajam dipicu kenaikan permintaan menjelang hari besar keagamaan.',
  9: 'Permintaan rumah makan dan katering meningkat di Pontianak dan Singkawang.',
  13: 'Faktor cuaca gelombang laut membatasi hasil tangkapan nelayan.',
  17: 'Permintaan pabrik pengolahan bokar melandai dibanding bulan lalu.',
  23: 'Penyesuaian distribusi minyak goreng kemasan antar distributor.',
  24: 'Harga TBS sawit menguat mengikuti tren CPO regional.',
  35: 'Kenaikan harga pakan mendorong penyesuaian harga telur di tingkat pedagang besar.',
  37: 'Pasokan tomat sayur lokal di beberapa kabupaten meningkat.',
  39: 'Okupansi penerbangan meningkat selama periode libur sekolah dan akhir tahun.',
};

export function generateSimulatedYear2026(): PeriodDataset[] {
  const datasets: PeriodDataset[] = [];

  for (let month = 1; month <= 12; month++) {
    const weekLabel = month === 12 ? 'M4' : 'FINAL';
    const year = 2026;
    const id = makePeriodId(year, month, weekLabel);
    const monthName = MONTH_NAMES_ID[month - 1];

    const records: Record<string, CommodityRegionRecord> = {};
    const commodityNames: Record<number, string> = {};
    const originalLabelsByCommodity: Record<number, Partial<Record<SurveyLevel, string>>> = {};

    const sheetSummaries: Record<SurveyLevel, SheetSummary> = {
      HK: { level: 'HK', found: true, rowCount: 0, naik: 0, turun: 0, stabil: 0, matchedAliases: 7, unmappedColumns: [] },
      HPB: { level: 'HPB', found: true, rowCount: 0, naik: 0, turun: 0, stabil: 0, matchedAliases: 6, unmappedColumns: [] },
      SHP: { level: 'SHP', found: true, rowCount: 3, naik: 0, turun: 0, stabil: 0, matchedAliases: 1, unmappedColumns: [] },
      HD: { level: 'HD', found: true, rowCount: 0, naik: 0, turun: 0, stabil: 0, matchedAliases: 5, unmappedColumns: [] },
      HKD: { level: 'HKD', found: true, rowCount: 0, naik: 0, turun: 0, stabil: 0, matchedAliases: 5, unmappedColumns: [] },
    };

    for (const c of COMMODITIES) {
      commodityNames[c.id] = c.canonicalName;
      originalLabelsByCommodity[c.id] = {};

      if (c.id <= 38) {
        sheetSummaries.HK.rowCount += 1;
        sheetSummaries.HPB.rowCount += 1;
        sheetSummaries.HD.rowCount += 1;
        sheetSummaries.HKD.rowCount += 1;
      }

      for (const level of SURVEY_LEVELS) {
        if (c.shpOnly && level !== 'SHP') continue;
        if (level === 'SHP' && ![5, 24, 39].includes(c.id)) continue;
        originalLabelsByCommodity[c.id][level] = getOriginalLabelForLevel(c.id, level, c.canonicalName);
      }

      const randBase = seededRandom(year * 1000 + month * 97 + c.id * 31);
      const baseDir = getBaseMonthlyDirection(c.id, month, randBase);

      for (const region of REGIONS) {
        const key = `${c.id}:${region.code}`;
        const rand = seededRandom(year * 1000 + month * 131 + c.id * 43 + Number(region.code));

        const levels: CommodityRegionRecord['levels'] = {};
        const notes: CommodityRegionRecord['notes'] = {};

        for (const level of SURVEY_LEVELS) {
          if (!isRegionCoveredByLevel(region.code, level)) continue;

          // SHP hanya memuat 3 komoditas: BERAS (5), SAWIT (24), TARIF ANGKUTAN UDARA (39)
          if (level === 'SHP' && ![5, 24, 39].includes(c.id)) continue;
          if (c.shpOnly && level !== 'SHP') continue;

          // Beberapa komoditas perkebunan tidak disurvei di HK konsumen (hanya HPB/HD/SHP)
          if (level === 'HK' && [17, 24].includes(c.id)) continue;
          if (level === 'HD' && [1, 4, 22, 23, 26, 27, 28, 31, 33, 34].includes(c.id)) continue;
          if (level === 'HKD' && [17, 24].includes(c.id)) continue;

          let dir: PriceDirection = baseDir;

          // Variasi realistis antar level untuk memunculkan Harmonis, Divergen Ringan, dan Konflik
          const v = rand();
          if ([2, 5, 6, 7, 13, 23, 35, 37].includes(c.id)) {
            if (c.id === 5 && level === 'HD' && [3, 5, 10, 12].includes(month)) {
              dir = 'TURUN'; // Contoh nyata konflik BERAS (NAIK) vs GABAH (TURUN)
            } else if (c.id === 7 && level === 'HK' && month === 12) {
              dir = 'NAIK';
            } else if (c.id === 7 && level === 'HD' && month === 12) {
              dir = 'TURUN';
            } else if (c.id === 2 && level === 'HPB' && month === 12) {
              dir = 'TURUN';
            } else if (c.id === 2 && level === 'HK' && month === 12) {
              dir = 'NAIK';
            } else if (c.id === 35 && level === 'HK' && month === 12) {
              dir = 'NAIK';
            } else if (c.id === 35 && level === 'HKD' && month === 12) {
              dir = 'TURUN';
            } else if (v > 0.84) {
              dir = baseDir === 'NAIK' ? 'TURUN' : baseDir === 'TURUN' ? 'NAIK' : 'NAIK';
            } else if (v > 0.68) {
              dir = 'STABIL';
            }
          } else if (![1, 4, 22, 26, 27, 28, 31, 33].includes(c.id)) {
            if (v > 0.89 && baseDir !== 'STABIL') {
              dir = 'STABIL';
            } else if (v > 0.96) {
              dir = baseDir === 'NAIK' ? 'TURUN' : 'NAIK';
            }
          }

          const orig = getOriginalLabelForLevel(c.id, level, c.canonicalName);
          const note =
            region.code === '6100' && SAMPLE_NOTES[c.id] && (dir !== 'STABIL' || c.id === 5)
              ? SAMPLE_NOTES[c.id]
              : undefined;

          levels[level] = {
            direction: dir,
            originalLabel: orig,
            note,
          };
          if (note) {
            notes[level] = note;
          }

          if (region.code === '6100') {
            if (dir === 'NAIK') sheetSummaries[level].naik += 1;
            else if (dir === 'TURUN') sheetSummaries[level].turun += 1;
            else sheetSummaries[level].stabil += 1;
          }
        }

        if (Object.keys(levels).length > 0) {
          records[key] = {
            commodityId: c.id,
            commodityName: c.canonicalName,
            regionCode: region.code,
            levels,
            notes,
          };
        }
      }
    }

    datasets.push({
      id,
      year,
      month,
      weekLabel,
      titleText: `ARAH PERUBAHAN HARGA ${monthName.toUpperCase()} ${year}`,
      sourceFileName:
        month === 12
          ? `Harmonisasi Harga Kalbar_M4 ${monthName} ${year} (Simulasi).xlsx`
          : `Harmonisasi Harga Kalbar_${monthName} ${year} (Simulasi).xlsx`,
      uploadedAt: new Date(year, month - 1, month === 12 ? 20 : 28, 9, 0, 0).toISOString(),
      isSimulated: true,
      records,
      commodityNames,
      originalLabelsByCommodity,
      sheetSummaries,
      aliasMatchCount: 24,
    });
  }

  return datasets;
}
