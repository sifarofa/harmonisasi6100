import {
  HarmonizationRow,
  HarmonizationStatus,
  LevelHighestStabilitySummary,
  MonthlyCellData,
  PeriodDataset,
  PriceDirection,
  RegionLevelStabilityRank,
  SURVEY_LEVELS,
  StabilityPattern,
  SurveyLevel,
  TimeSeriesSummary,
  WeekLabel,
} from '../types/price';
import { COMMODITIES, COMMODITIES_BY_ID } from '../constants/commodityMap';
import {
  REGENCY_REGIONS,
  REGIONS,
  REGIONS_BY_CODE,
  isRegionCoveredByLevel,
} from '../constants/regions';

const WEEK_PRIORITY: Record<WeekLabel, number> = {
  FINAL: 5,
  M4: 4,
  M3: 3,
  M2: 2,
  M1: 1,
};

/**
 * Evaluasi keselarasan antar level aktif: cukup Selaras dan Tidak Selaras saja.
 * - Baris dengan < 2 level terisi diberi status KOSONG (belum bisa disandingkan).
 */
export function evaluateHarmonizationStatus(directions: Array<PriceDirection | null>): {
  status: HarmonizationStatus;
  uniformDirection: PriceDirection | null;
  activeCount: number;
  naikCount: number;
  turunCount: number;
  stabilCount: number;
} {
  let naikCount = 0;
  let turunCount = 0;
  let stabilCount = 0;

  for (const d of directions) {
    if (d === 'NAIK') naikCount += 1;
    else if (d === 'TURUN') turunCount += 1;
    else if (d === 'STABIL') stabilCount += 1;
  }

  const activeCount = naikCount + turunCount + stabilCount;

  if (activeCount < 2) {
    return {
      status: 'KOSONG',
      uniformDirection:
        naikCount === 1 ? 'NAIK' : turunCount === 1 ? 'TURUN' : stabilCount === 1 ? 'STABIL' : null,
      activeCount,
      naikCount,
      turunCount,
      stabilCount,
    };
  }

  if (naikCount === activeCount) {
    return {
      status: 'SELARAS',
      uniformDirection: 'NAIK',
      activeCount,
      naikCount,
      turunCount,
      stabilCount,
    };
  }

  if (turunCount === activeCount) {
    return {
      status: 'SELARAS',
      uniformDirection: 'TURUN',
      activeCount,
      naikCount,
      turunCount,
      stabilCount,
    };
  }

  if (stabilCount === activeCount) {
    return {
      status: 'SELARAS',
      uniformDirection: 'STABIL',
      activeCount,
      naikCount,
      turunCount,
      stabilCount,
    };
  }

  return {
    status: 'TIDAK_SELARAS',
    uniformDirection: null,
    activeCount,
    naikCount,
    turunCount,
    stabilCount,
  };
}

/**
 * Bangun baris matriks harmonisasi untuk 1 periode dataset.
 * Dapat difilter per komoditas (15 wilayah) atau per kab/kota (39 komoditas).
 */
export function buildHarmonizationRows(
  dataset: PeriodDataset | null,
  options?: { commodityId?: number; regionCode?: string }
): HarmonizationRow[] {
  if (!dataset) return [];

  const rows: HarmonizationRow[] = [];

  const targetCommodities =
    options?.commodityId !== undefined
      ? [options.commodityId]
      : getAllCommodityIds(dataset);

  const targetRegions =
    options?.regionCode !== undefined
      ? [options.regionCode]
      : REGIONS.map((r) => r.code);

  for (const commodityId of targetCommodities) {
    const commodityName =
      dataset.commodityNames[commodityId] ||
      COMMODITIES_BY_ID[commodityId]?.canonicalName ||
      `Komoditas #${commodityId}`;

    for (const regionCode of targetRegions) {
      const regionInfo = REGIONS_BY_CODE[regionCode];
      if (!regionInfo) continue;

      const record = dataset.records[`${commodityId}:${regionCode}`];
      const levels = {} as HarmonizationRow['levels'];
      const activeDirections: Array<PriceDirection | null> = [];
      const combinedNotes: string[] = [];

      for (const level of SURVEY_LEVELS) {
        const covered = isRegionCoveredByLevel(regionCode, level);
        const obs = record?.levels?.[level];
        const direction = covered ? obs?.direction ?? null : null;
        const originalLabel =
          obs?.originalLabel || dataset.originalLabelsByCommodity[commodityId]?.[level];
        const note = record?.notes?.[level] || obs?.note;

        levels[level] = {
          covered,
          direction,
          originalLabel,
          note,
        };

        if (covered && direction) {
          activeDirections.push(direction);
        }
        if (note && !combinedNotes.includes(`${level}: ${note}`)) {
          combinedNotes.push(`${level}: ${note}`);
        }
      }

      const evaluation = evaluateHarmonizationStatus(activeDirections);

      rows.push({
        commodityId,
        commodityName,
        regionCode,
        regionName: regionInfo.name,
        isProvince: Boolean(regionInfo.isProvince),
        levels,
        status: evaluation.status,
        uniformDirection: evaluation.uniformDirection,
        activeCount: evaluation.activeCount,
        naikCount: evaluation.naikCount,
        turunCount: evaluation.turunCount,
        stabilCount: evaluation.stabilCount,
        combinedNotes,
        customNote: record?.customNote ?? '',
      });
    }
  }

  return rows;
}

export function getAllCommodityIds(dataset?: PeriodDataset | null): number[] {
  const ids = new Set<number>(COMMODITIES.map((c) => c.id));
  if (dataset?.commodityNames) {
    for (const key of Object.keys(dataset.commodityNames)) {
      const num = Number(key);
      if (Number.isInteger(num) && num >= 1) ids.add(num);
    }
  }
  return Array.from(ids).sort((a, b) => a - b);
}

export function getCommodityNameMap(datasets: PeriodDataset[]): Record<number, string> {
  const map: Record<number, string> = {};
  for (const c of COMMODITIES) {
    map[c.id] = c.canonicalName;
  }
  const sorted = [...datasets].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    return WEEK_PRIORITY[a.weekLabel] - WEEK_PRIORITY[b.weekLabel];
  });
  for (const ds of sorted) {
    for (const [idStr, name] of Object.entries(ds.commodityNames)) {
      if (name) map[Number(idStr)] = name;
    }
  }
  return map;
}

/**
 * Pilih dataset terbaik untuk tiap bulan (1..12) pada satu tahun.
 * Prioritas: FINAL > M4 > M3 > M2 > M1.
 */
export function selectPrimaryMonthlyDatasets(
  datasets: PeriodDataset[],
  year: number
): Record<number, PeriodDataset> {
  const result: Record<number, PeriodDataset> = {};
  for (const ds of datasets) {
    if (ds.year !== year) continue;
    const current = result[ds.month];
    if (!current || WEEK_PRIORITY[ds.weekLabel] >= WEEK_PRIORITY[current.weekLabel]) {
      result[ds.month] = ds;
    }
  }
  return result;
}

function hasConsecutiveRun(values: Array<PriceDirection | null>, target: PriceDirection, minLen: number): boolean {
  let run = 0;
  for (const v of values) {
    if (v === target) {
      run += 1;
      if (run >= minLen) return true;
    } else if (v !== null) {
      run = 0;
    }
  }
  return false;
}

/**
 * Klasifikasi otomatis pola time-series Januari–Desember.
 */
export function classifyStabilityPattern(months: MonthlyCellData[]): {
  filledMonths: number;
  naikCount: number;
  stabilCount: number;
  turunCount: number;
  longestStabilStreak: number;
  flipCount: number;
  stabilRatio: number;
  isAllStabil: boolean;
  pattern: StabilityPattern;
} {
  let filledMonths = 0;
  let naikCount = 0;
  let stabilCount = 0;
  let turunCount = 0;

  let currentStabilStreak = 0;
  let longestStabilStreak = 0;

  let lastNonStabil: 'NAIK' | 'TURUN' | null = null;
  let flipCount = 0;

  const directionsSeq: Array<PriceDirection | null> = [];

  for (const cell of months) {
    const d = cell.direction;
    directionsSeq.push(d);
    if (!d) {
      currentStabilStreak = 0;
      continue;
    }

    filledMonths += 1;
    if (d === 'STABIL') {
      stabilCount += 1;
      currentStabilStreak += 1;
      if (currentStabilStreak > longestStabilStreak) {
        longestStabilStreak = currentStabilStreak;
      }
    } else {
      currentStabilStreak = 0;
      if (d === 'NAIK') naikCount += 1;
      if (d === 'TURUN') turunCount += 1;

      if (lastNonStabil && lastNonStabil !== d) {
        flipCount += 1;
      }
      lastNonStabil = d;
    }
  }

  const stabilRatio = filledMonths > 0 ? stabilCount / filledMonths : 0;
  const isAllStabil = filledMonths >= 2 && stabilCount === filledMonths;

  if (filledMonths < 2) {
    return {
      filledMonths,
      naikCount,
      stabilCount,
      turunCount,
      longestStabilStreak,
      flipCount,
      stabilRatio,
      isAllStabil,
      pattern: 'DATA_BELUM_LENGKAP',
    };
  }

  const naikRatio = naikCount / filledMonths;
  const turunRatio = turunCount / filledMonths;

  let pattern: StabilityPattern;

  if (stabilRatio >= 0.8) {
    pattern = 'STABIL_KONSISTEN';
  } else if (flipCount >= 3) {
    pattern = 'FLUKTUATIF';
  } else if (naikRatio >= 0.5 || hasConsecutiveRun(directionsSeq, 'NAIK', 3)) {
    pattern = 'TREN_NAIK';
  } else if (turunRatio >= 0.5 || hasConsecutiveRun(directionsSeq, 'TURUN', 3)) {
    pattern = 'TREN_TURUN';
  } else if (stabilRatio >= 0.6) {
    pattern = 'CENDERUNG_STABIL';
  } else {
    pattern = 'FLUKTUATIF';
  }

  return {
    filledMonths,
    naikCount,
    stabilCount,
    turunCount,
    longestStabilStreak,
    flipCount,
    stabilRatio,
    isAllStabil,
    pattern,
  };
}

export function buildTimeSeriesForLevel(
  monthlyDatasets: Record<number, PeriodDataset>,
  regionCode: string,
  level: SurveyLevel,
  commodityNameMap: Record<number, string>
): TimeSeriesSummary[] {
  const results: TimeSeriesSummary[] = [];

  const allIds = Object.keys(commodityNameMap)
    .map(Number)
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);

  for (const commodityId of allIds) {
    const months: MonthlyCellData[] = [];
    for (let m = 1; m <= 12; m++) {
      const ds = monthlyDatasets[m];
      const rec = ds?.records[`${commodityId}:${regionCode}`];
      const obs = rec?.levels?.[level];
      months.push({
        month: m,
        direction: obs?.direction ?? null,
        periodId: ds?.id,
        weekLabel: ds?.weekLabel,
        note: rec?.customNote || rec?.notes?.[level] || obs?.note,
      });
    }

    const stats = classifyStabilityPattern(months);
    results.push({
      commodityId,
      commodityName:
        commodityNameMap[commodityId] || COMMODITIES_BY_ID[commodityId]?.canonicalName || `Komoditas #${commodityId}`,
      regionCode,
      level,
      months,
      ...stats,
    });
  }

  return results;
}

export function buildCommodityRegionTimeSeries(
  monthlyDatasets: Record<number, PeriodDataset>,
  commodityId: number,
  level: SurveyLevel,
  commodityName: string
): Array<TimeSeriesSummary & { regionName: string; isProvince: boolean }> {
  return REGIONS.map((region) => {
    const months: MonthlyCellData[] = [];
    for (let m = 1; m <= 12; m++) {
      const ds = monthlyDatasets[m];
      const rec = ds?.records[`${commodityId}:${region.code}`];
      const obs = rec?.levels?.[level];
      months.push({
        month: m,
        direction: isRegionCoveredByLevel(region.code, level) ? obs?.direction ?? null : null,
        periodId: ds?.id,
        weekLabel: ds?.weekLabel,
        note: rec?.customNote || rec?.notes?.[level] || obs?.note,
      });
    }
    const stats = classifyStabilityPattern(months);
    return {
      commodityId,
      commodityName,
      regionCode: region.code,
      regionName: region.name,
      isProvince: Boolean(region.isProvince),
      level,
      months,
      ...stats,
    };
  });
}

/**
 * Ringkasan kab/kota dengan stabilitas harga tertinggi untuk setiap level survei (HK, HPB, SHP, HD, HKD).
 * Hanya menghitung kab/kota (bukan Kalbar 6100) yang dicakup oleh level terkait.
 */
export function buildHighestStabilityByLevel(
  monthlyDatasets: Record<number, PeriodDataset>,
  commodityNameMap: Record<number, string>
): LevelHighestStabilitySummary[] {
  const allCommodityIds = Object.keys(commodityNameMap)
    .map(Number)
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);

  return SURVEY_LEVELS.map((level) => {
    const coveredRegencies = REGENCY_REGIONS.filter((r) =>
      isRegionCoveredByLevel(r.code, level)
    );

    const ranking: RegionLevelStabilityRank[] = [];

    for (const region of coveredRegencies) {
      let totalObs = 0;
      let stabilCount = 0;
      let naikCount = 0;
      let turunCount = 0;
      let consistentCommodityCount = 0;
      let totalCommoditiesTracked = 0;

      for (const commodityId of allCommodityIds) {
        const months: MonthlyCellData[] = [];
        for (let m = 1; m <= 12; m++) {
          const ds = monthlyDatasets[m];
          const dir = ds?.records[`${commodityId}:${region.code}`]?.levels?.[level]?.direction ?? null;
          months.push({ month: m, direction: dir });
          if (dir) {
            totalObs += 1;
            if (dir === 'STABIL') stabilCount += 1;
            else if (dir === 'NAIK') naikCount += 1;
            else if (dir === 'TURUN') turunCount += 1;
          }
        }
        const stats = classifyStabilityPattern(months);
        if (stats.filledMonths >= 2) {
          totalCommoditiesTracked += 1;
          if (stats.pattern === 'STABIL_KONSISTEN') {
            consistentCommodityCount += 1;
          }
        }
      }

      if (totalObs > 0) {
        ranking.push({
          regionCode: region.code,
          regionName: region.name,
          totalObs,
          stabilCount,
          naikCount,
          turunCount,
          stabilPct: (stabilCount / totalObs) * 100,
          consistentCommodityCount,
          totalCommoditiesTracked,
        });
      }
    }

    ranking.sort((a, b) => {
      if (Math.abs(b.stabilPct - a.stabilPct) > 0.001) return b.stabilPct - a.stabilPct;
      if (b.consistentCommodityCount !== a.consistentCommodityCount) {
        return b.consistentCommodityCount - a.consistentCommodityCount;
      }
      return b.totalObs - a.totalObs;
    });

    return {
      level,
      topRegion: ranking[0] ?? null,
      ranking,
    };
  });
}

export function getPeriodKPIs(
  activeDataset: PeriodDataset | null,
  monthlyDatasets: Record<number, PeriodDataset>,
  commodityNameMap: Record<number, string>
) {
  const allRows = buildHarmonizationRows(activeDataset);
  const comparableRows = allRows.filter((r) => r.status !== 'KOSONG');
  const selarasCount = comparableRows.filter((r) => r.status === 'SELARAS').length;
  const tidakSelarasCount = comparableRows.filter((r) => r.status === 'TIDAK_SELARAS').length;

  const harmonizationScore =
    comparableRows.length > 0 ? (selarasCount / comparableRows.length) * 100 : 0;

  // Hitung stabilitas tahunan di Kalbar (6100) lintas HK (atau HPB jika tidak tersedia)
  const hkSeries = buildTimeSeriesForLevel(monthlyDatasets, '6100', 'HK', commodityNameMap);
  const hpbSeries = buildTimeSeriesForLevel(monthlyDatasets, '6100', 'HPB', commodityNameMap);
  const mergedSeries = hkSeries.map((hk, idx) =>
    hk.filledMonths >= 2 ? hk : hpbSeries[idx]
  );

  const stableConsistentCount = mergedSeries.filter(
    (s) => s.pattern === 'STABIL_KONSISTEN'
  ).length;
  const volatileSorted = [...mergedSeries]
    .filter((s) => s.filledMonths >= 2)
    .sort((a, b) => b.flipCount - a.flipCount || a.stabilRatio - b.stabilRatio);

  const mostVolatile = volatileSorted[0] ?? null;
  const monthsCovered = Object.keys(monthlyDatasets).length;

  // Distribusi per level untuk wilayah Kalbar (6100) pada bulan aktif
  const levelDistribution = SURVEY_LEVELS.map((level) => {
    let naik = 0;
    let stabil = 0;
    let turun = 0;
    if (activeDataset) {
      for (const row of allRows) {
        if (!row.isProvince) continue;
        const d = row.levels[level].direction;
        if (d === 'NAIK') naik += 1;
        else if (d === 'STABIL') stabil += 1;
        else if (d === 'TURUN') turun += 1;
      }
    }
    return { level, Naik: naik, Stabil: stabil, Turun: turun };
  });

  // Top prioritas Tidak Selaras di bulan aktif (Kalbar 6100 dulu, lalu kab/kota)
  const priorityMisaligned = allRows
    .filter((r) => r.status === 'TIDAK_SELARAS')
    .sort((a, b) => {
      if (a.isProvince !== b.isProvince) return a.isProvince ? -1 : 1;
      const aSharp = a.naikCount > 0 && a.turunCount > 0 ? 1 : 0;
      const bSharp = b.naikCount > 0 && b.turunCount > 0 ? 1 : 0;
      if (bSharp !== aSharp) return bSharp - aSharp;
      if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
      return a.commodityId - b.commodityId;
    });

  return {
    harmonizationScore,
    comparableCount: comparableRows.length,
    selarasCount,
    tidakSelarasCount,
    stableConsistentCount,
    mostVolatile,
    monthsCovered,
    levelDistribution,
    priorityMisaligned,
  };
}

export const STABILITY_PATTERN_META: Record<
  StabilityPattern,
  { label: string; shortLabel: string; className: string }
> = {
  STABIL_KONSISTEN: {
    label: 'Stabil Konsisten',
    shortLabel: 'Stabil Konsisten',
    className: 'bg-sky-50 text-sky-700 border border-sky-200',
  },
  CENDERUNG_STABIL: {
    label: 'Cenderung Stabil',
    shortLabel: 'Cenderung Stabil',
    className: 'bg-teal-50 text-teal-700 border border-teal-200',
  },
  TREN_NAIK: {
    label: 'Tren Naik',
    shortLabel: 'Tren Naik',
    className: 'bg-rose-50 text-rose-700 border border-rose-200',
  },
  TREN_TURUN: {
    label: 'Tren Turun',
    shortLabel: 'Tren Turun',
    className: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
  FLUKTUATIF: {
    label: 'Fluktuatif / Volatil',
    shortLabel: 'Fluktuatif',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  DATA_BELUM_LENGKAP: {
    label: 'Data Belum Lengkap',
    shortLabel: 'Belum Lengkap',
    className: 'bg-slate-100 text-slate-500 border border-slate-200',
  },
};

export const HARMONIZATION_STATUS_META: Record<
  HarmonizationStatus,
  { label: string; className: string }
> = {
  SELARAS: {
    label: 'Selaras',
    className: 'bg-emerald-50 text-emerald-700 border border-emerald-300',
  },
  TIDAK_SELARAS: {
    label: 'Tidak Selaras',
    className: 'bg-amber-50 text-amber-800 border border-amber-300',
  },
  KOSONG: {
    label: '—',
    className: 'bg-slate-50 text-slate-400 border border-slate-200/70',
  },
};
