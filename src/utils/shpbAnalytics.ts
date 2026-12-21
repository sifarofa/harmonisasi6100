import {
  KalbarGeomeanMode,
  ShpbAggregateResult,
  ShpbDirection,
  ShpbEffectiveRow,
  ShpbKalbarCommoditySummary,
  ShpbMonthDataset,
  ShpbMonthlyPoint,
  ShpbRawRow,
  ShpbRegionCommodityCell,
  ShpbRowAdjustment,
  ShpbSeriesSummary,
  ShpbStabilityPattern,
} from '../types/shpb';
import { isHpbHarmonisasiCommodity } from '../constants/shpbHpbMap';
import { REGENCY_REGIONS } from '../constants/regions';

/**
 * Hitung Geomean dengan rumus stabil log-exp:
 * exp( (1/n) * sum(ln(x_i)) ) untuk x_i > 0.
 */
export function logExpGeomean(values: number[]): number | null {
  let sumLog = 0;
  let count = 0;
  for (const v of values) {
    if (Number.isFinite(v) && v > 0) {
      sumLog += Math.log(v);
      count += 1;
    }
  }
  if (count === 0) return null;
  return Math.exp(sumLog / count);
}

/**
 * Klasifikasi arah perubahan harga berdasarkan toleransi stabil.
 */
export function classifyShpbDirection(
  rh: number | null,
  tolerance = 0.005
): ShpbDirection {
  if (rh === null || !Number.isFinite(rh)) return 'KOSONG';
  if (rh > 100 + tolerance) return 'NAIK';
  if (rh < 100 - tolerance) return 'TURUN';
  return 'STABIL';
}

/**
 * Kumpulkan matched pairs (prev > 0 && curr > 0) dari 1 baris observasi.
 */
export function extractMatchedPairs(
  kuesioner: 'V-HPBS.1' | 'V-HPBS.2',
  prevM1: number | null,
  prevM2: number | null,
  currM1: number | null,
  currM2: number | null
): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  if (prevM1 !== null && prevM1 > 0 && currM1 !== null && currM1 > 0) {
    pairs.push([prevM1, currM1]);
  }
  if (
    kuesioner === 'V-HPBS.2' &&
    prevM2 !== null &&
    prevM2 > 0 &&
    currM2 !== null &&
    currM2 > 0
  ) {
    pairs.push([prevM2, currM2]);
  }
  return pairs;
}

/**
 * Hitung agregat RH dari kumpulan matched pair harga (prev, curr).
 * RH = Geomean(all Curr) / Geomean(all Prev) * 100
 */
export function computeAggregateFromPairs(
  pairs: Array<[number, number]>,
  tolerance = 0.005
): ShpbAggregateResult {
  if (pairs.length === 0) {
    return {
      pairCount: 0,
      geomeanPrev: null,
      geomeanCurr: null,
      rh: null,
      changePct: null,
      direction: 'KOSONG',
    };
  }
  const prevVals = pairs.map((p) => p[0]);
  const currVals = pairs.map((p) => p[1]);
  const geomeanPrev = logExpGeomean(prevVals);
  const geomeanCurr = logExpGeomean(currVals);
  if (!geomeanPrev || !geomeanCurr) {
    return {
      pairCount: 0,
      geomeanPrev: null,
      geomeanCurr: null,
      rh: null,
      changePct: null,
      direction: 'KOSONG',
    };
  }
  const rh = (geomeanCurr / geomeanPrev) * 100;
  return {
    pairCount: pairs.length,
    geomeanPrev,
    geomeanCurr,
    rh,
    changePct: rh - 100,
    direction: classifyShpbDirection(rh, tolerance),
  };
}

/**
 * Terapkan adjustment (edit harga & exclude/include) ke seluruh baris 1 bulan.
 */
export function applyAdjustmentsToRows(
  rows: ShpbRawRow[],
  adjustments: Record<string, ShpbRowAdjustment>, // keyed by rowKey
  tolerance = 0.005,
  extremePct = 10
): ShpbEffectiveRow[] {
  return rows.map((row) => {
    const adj = adjustments[row.rowKey];
    const isExcluded = Boolean(adj?.excluded);

    const effPrevM1 = adj && adj.prevM1 !== undefined ? adj.prevM1 : row.prevM1;
    const effPrevM2 = adj && adj.prevM2 !== undefined ? adj.prevM2 : row.prevM2;
    const effCurrM1 = adj && adj.currM1 !== undefined ? adj.currM1 : row.currM1;
    const effCurrM2 = adj && adj.currM2 !== undefined ? adj.currM2 : row.currM2;

    const hasPriceEdit = Boolean(
      adj &&
        ((adj.prevM1 !== undefined && adj.prevM1 !== row.prevM1) ||
          (adj.prevM2 !== undefined && adj.prevM2 !== row.prevM2) ||
          (adj.currM1 !== undefined && adj.currM1 !== row.currM1) ||
          (adj.currM2 !== undefined && adj.currM2 !== row.currM2))
    );

    const isAdjusted = isExcluded || hasPriceEdit;

    const origPairs = extractMatchedPairs(
      row.kuesioner,
      row.prevM1,
      row.prevM2,
      row.currM1,
      row.currM2
    );
    const origAgg = computeAggregateFromPairs(origPairs, tolerance);

    const effPairs = isExcluded
      ? []
      : extractMatchedPairs(row.kuesioner, effPrevM1, effPrevM2, effCurrM1, effCurrM2);
    const effAgg = computeAggregateFromPairs(effPairs, tolerance);

    const isZeroOrEmpty = !isExcluded && effPairs.length === 0;
    const isExtremeOrig = origAgg.rh !== null && Math.abs(origAgg.rh - 100) > extremePct;
    const isExtremeEff =
      !isExcluded && effAgg.rh !== null && Math.abs(effAgg.rh - 100) > extremePct;

    let extremeKind: 'NAIK' | 'TURUN' | null = null;
    if (isExtremeEff && effAgg.rh !== null) {
      extremeKind = effAgg.rh > 100 ? 'NAIK' : 'TURUN';
    }

    const deltaRh =
      origAgg.rh !== null && effAgg.rh !== null ? effAgg.rh - origAgg.rh : null;

    return {
      ...row,
      effPrevM1,
      effPrevM2,
      effCurrM1,
      effCurrM2,
      isAdjusted,
      isExcluded,
      hasPriceEdit,
      reason: adj?.reason ?? '',
      updatedAt: adj?.updatedAt,
      origPairCount: origAgg.pairCount,
      origGeomeanPrev: origAgg.geomeanPrev,
      origGeomeanCurr: origAgg.geomeanCurr,
      origRh: origAgg.rh,
      effPairCount: effAgg.pairCount,
      effGeomeanPrev: effAgg.geomeanPrev,
      effGeomeanCurr: effAgg.geomeanCurr,
      effRh: effAgg.rh,
      deltaRh,
      direction: isExcluded ? 'KOSONG' : effAgg.direction,
      isZeroOrEmpty,
      isExtremeOrig,
      isExtremeEff,
      extremeKind,
      isHpbHarmonisasi: isHpbHarmonisasiCommodity(row.komoditas),
    };
  });
}

/**
 * Hitung ringkasan RH seluruh komoditas pada level Kalbar (6100) dan 14 Kab/Kota.
 */
export function buildKalbarCommoditySummaries(
  effectiveRows: ShpbEffectiveRow[],
  tolerance = 0.005,
  geomeanMode: KalbarGeomeanMode = 'OBSERVATION'
): ShpbKalbarCommoditySummary[] {
  const byKom = new Map<string, ShpbEffectiveRow[]>();
  for (const row of effectiveRows) {
    const existing = byKom.get(row.kodeKom);
    if (existing) existing.push(row);
    else byKom.set(row.kodeKom, [row]);
  }

  const summaries: ShpbKalbarCommoditySummary[] = [];

  for (const [kodeKom, rows] of byKom.entries()) {
    const komoditas = rows[0].komoditas;
    const isHpbHarmonisasi = isHpbHarmonisasiCommodity(komoditas);

    const kuesSet = new Set(rows.map((r) => r.kuesioner));
    const kuesionerLabel =
      kuesSet.size > 1 ? 'Campuran' : Array.from(kuesSet)[0] || 'V-HPBS.1';

    const byRegionMap = new Map<string, ShpbEffectiveRow[]>();
    for (const r of rows) {
      const list = byRegionMap.get(r.kodeKab);
      if (list) list.push(r);
      else byRegionMap.set(r.kodeKab, [r]);
    }

    const byRegion: Record<string, ShpbRegionCommodityCell> = {};
    const allOrigPairs: Array<[number, number]> = [];
    const allEffPairs: Array<[number, number]> = [];

    const regOrigRhList: number[] = [];
    const regEffRhList: number[] = [];
    const regOrigPrevList: number[] = [];
    const regOrigCurrList: number[] = [];
    const regEffPrevList: number[] = [];
    const regEffCurrList: number[] = [];

    let coveredKabCount = 0;
    let validObsCount = 0;
    let extremeCount = 0;
    let adjustedRowCount = 0;
    let excludedRowCount = 0;
    let minRespRh: number | null = null;
    let maxRespRh: number | null = null;

    for (const r of rows) {
      if (r.isAdjusted) adjustedRowCount += 1;
      if (r.isExcluded) excludedRowCount += 1;
      if (r.isExtremeEff) extremeCount += 1;
      if (!r.isExcluded && r.effRh !== null) {
        if (minRespRh === null || r.effRh < minRespRh) minRespRh = r.effRh;
        if (maxRespRh === null || r.effRh > maxRespRh) maxRespRh = r.effRh;
      }
    }

    for (const reg of REGENCY_REGIONS) {
      const regRows = byRegionMap.get(reg.code) ?? [];
      if (regRows.length === 0) continue;

      const regOrigPairs: Array<[number, number]> = [];
      const regEffPairs: Array<[number, number]> = [];
      let regAdjusted = false;
      let regExtreme = 0;
      let regValidRows = 0;

      for (const r of regRows) {
        const op = extractMatchedPairs(r.kuesioner, r.prevM1, r.prevM2, r.currM1, r.currM2);
        regOrigPairs.push(...op);
        allOrigPairs.push(...op);

        if (!r.isExcluded) {
          const ep = extractMatchedPairs(
            r.kuesioner,
            r.effPrevM1,
            r.effPrevM2,
            r.effCurrM1,
            r.effCurrM2
          );
          if (ep.length > 0) {
            regValidRows += 1;
            validObsCount += 1;
          }
          regEffPairs.push(...ep);
          allEffPairs.push(...ep);
        }

        if (r.isAdjusted) regAdjusted = true;
        if (r.isExtremeEff) regExtreme += 1;
      }

      const origAgg = computeAggregateFromPairs(regOrigPairs, tolerance);
      const effAgg = computeAggregateFromPairs(regEffPairs, tolerance);

      if (effAgg.pairCount > 0) {
        coveredKabCount += 1;
        if (effAgg.rh !== null) regEffRhList.push(effAgg.rh);
        if (effAgg.geomeanPrev !== null) regEffPrevList.push(effAgg.geomeanPrev);
        if (effAgg.geomeanCurr !== null) regEffCurrList.push(effAgg.geomeanCurr);
      }
      if (origAgg.pairCount > 0) {
        if (origAgg.rh !== null) regOrigRhList.push(origAgg.rh);
        if (origAgg.geomeanPrev !== null) regOrigPrevList.push(origAgg.geomeanPrev);
        if (origAgg.geomeanCurr !== null) regOrigCurrList.push(origAgg.geomeanCurr);
      }

      byRegion[reg.code] = {
        kodeKom,
        komoditas,
        kodeKab: reg.code,
        kabupaten: reg.name,
        orig: origAgg,
        eff: effAgg,
        deltaRh:
          origAgg.rh !== null && effAgg.rh !== null ? effAgg.rh - origAgg.rh : null,
        hasAdjusted: regAdjusted,
        extremeCount: regExtreme,
        totalRows: regRows.length,
        validRows: regValidRows,
      };
    }

    // Agregasi Kalbar (6100)
    const origObsAgg = computeAggregateFromPairs(allOrigPairs, tolerance);
    const effObsAgg = computeAggregateFromPairs(allEffPairs, tolerance);

    let origGeomeanPrev = origObsAgg.geomeanPrev;
    let origGeomeanCurr = origObsAgg.geomeanCurr;
    let origRh = origObsAgg.rh;

    let effGeomeanPrev = effObsAgg.geomeanPrev;
    let effGeomeanCurr = effObsAgg.geomeanCurr;
    let effRh = effObsAgg.rh;

    if (geomeanMode === 'REGENCY') {
      origGeomeanPrev = logExpGeomean(regOrigPrevList);
      origGeomeanCurr = logExpGeomean(regOrigCurrList);
      origRh = logExpGeomean(regOrigRhList);

      effGeomeanPrev = logExpGeomean(regEffPrevList);
      effGeomeanCurr = logExpGeomean(regEffCurrList);
      effRh = logExpGeomean(regEffRhList);
    }

    const deltaRh = origRh !== null && effRh !== null ? effRh - origRh : null;
    const changePct = effRh !== null ? effRh - 100 : null;
    const direction = classifyShpbDirection(effRh, tolerance);

    summaries.push({
      kodeKom,
      komoditas,
      kuesionerLabel,
      validObsCount,
      totalRowCount: rows.length,
      coveredKabCount,
      origGeomeanPrev,
      origGeomeanCurr,
      effGeomeanPrev,
      effGeomeanCurr,
      origRh,
      effRh,
      deltaRh,
      changePct,
      direction,
      minRespRh,
      maxRespRh,
      extremeCount,
      adjustedRowCount,
      excludedRowCount,
      isHpbHarmonisasi,
      byRegion,
    });
  }

  return summaries.sort((a, b) => a.komoditas.localeCompare(b.komoditas));
}

function hasConsecutiveRun(values: ShpbDirection[], target: ShpbDirection, minLen: number): boolean {
  let run = 0;
  for (const v of values) {
    if (v === target) {
      run += 1;
      if (run >= minLen) return true;
    } else if (v !== 'KOSONG') {
      run = 0;
    }
  }
  return false;
}

function computeStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Bangun ringkasan Series & Stabilitas Jan-Des untuk Level Kalbar (6100) atau 1 Kab/Kota.
 */
export function buildShpbSeries(
  yearDatasets: Record<number, ShpbMonthDataset>, // keyed by month 1..12
  adjustmentsByPeriod: Record<string, Record<string, ShpbRowAdjustment>>,
  options: {
    regionCode: string; // '6100' or '6101'..'6172'
    useAdjusted: boolean;
    tolerance: number;
    extremePct: number;
    geomeanMode: KalbarGeomeanMode;
  }
): ShpbSeriesSummary[] {
  const { regionCode, useAdjusted, tolerance, extremePct, geomeanMode } = options;

  // Map komoditas -> bulan -> point
  const komMeta = new Map<string, string>();
  const monthlyPointsByKom = new Map<string, Record<number, ShpbMonthlyPoint>>();

  for (let m = 1; m <= 12; m++) {
    const ds = yearDatasets[m];
    if (!ds) continue;

    const adjMap = useAdjusted ? adjustmentsByPeriod[ds.id] ?? {} : {};
    const effRows = applyAdjustmentsToRows(ds.rows, adjMap, tolerance, extremePct);
    const summaries = buildKalbarCommoditySummaries(effRows, tolerance, geomeanMode);

    for (const s of summaries) {
      if (!komMeta.has(s.kodeKom)) komMeta.set(s.kodeKom, s.komoditas);
      if (!monthlyPointsByKom.has(s.kodeKom)) monthlyPointsByKom.set(s.kodeKom, {});

      const bucket = monthlyPointsByKom.get(s.kodeKom)!;

      if (regionCode === '6100') {
        bucket[m] = {
          bulan: m,
          rh: useAdjusted ? s.effRh : s.origRh,
          geomeanPrev: useAdjusted ? s.effGeomeanPrev : s.origGeomeanPrev,
          geomeanCurr: useAdjusted ? s.effGeomeanCurr : s.origGeomeanCurr,
          pairCount: s.validObsCount,
          direction: classifyShpbDirection(useAdjusted ? s.effRh : s.origRh, tolerance),
          hasAdjusted: useAdjusted && s.adjustedRowCount > 0,
          extremeCount: s.extremeCount,
        };
      } else {
        const regCell = s.byRegion[regionCode];
        if (regCell) {
          const agg = useAdjusted ? regCell.eff : regCell.orig;
          bucket[m] = {
            bulan: m,
            rh: agg.rh,
            geomeanPrev: agg.geomeanPrev,
            geomeanCurr: agg.geomeanCurr,
            pairCount: agg.pairCount,
            direction: agg.direction,
            hasAdjusted: useAdjusted && regCell.hasAdjusted,
            extremeCount: regCell.extremeCount,
          };
        }
      }
    }
  }

  const results: ShpbSeriesSummary[] = [];

  for (const [kodeKom, komoditas] of komMeta.entries()) {
    const bucket = monthlyPointsByKom.get(kodeKom) ?? {};
    const months: ShpbMonthlyPoint[] = [];
    const rhValues: number[] = [];
    const directionsSeq: ShpbDirection[] = [];

    let filledMonths = 0;
    let naikCount = 0;
    let stabilCount = 0;
    let turunCount = 0;
    let currentStabilStreak = 0;
    let longestStabilStreak = 0;
    let lastNonStabil: 'NAIK' | 'TURUN' | null = null;
    let flipCount = 0;
    let ytdProduct = 1;

    for (let m = 1; m <= 12; m++) {
      const point: ShpbMonthlyPoint = bucket[m] ?? {
        bulan: m,
        rh: null,
        geomeanPrev: null,
        geomeanCurr: null,
        pairCount: 0,
        direction: 'KOSONG',
        hasAdjusted: false,
        extremeCount: 0,
      };
      months.push(point);
      directionsSeq.push(point.direction);

      if (point.rh !== null && point.direction !== 'KOSONG') {
        filledMonths += 1;
        rhValues.push(point.rh);
        ytdProduct *= point.rh / 100;

        if (point.direction === 'STABIL') {
          stabilCount += 1;
          currentStabilStreak += 1;
          if (currentStabilStreak > longestStabilStreak) {
            longestStabilStreak = currentStabilStreak;
          }
        } else {
          currentStabilStreak = 0;
          if (point.direction === 'NAIK') naikCount += 1;
          if (point.direction === 'TURUN') turunCount += 1;

          if (lastNonStabil && lastNonStabil !== point.direction) {
            flipCount += 1;
          }
          lastNonStabil = point.direction;
        }
      } else {
        currentStabilStreak = 0;
      }
    }

    const stabilRatio = filledMonths > 0 ? stabilCount / filledMonths : 0;
    const isAllStabil = filledMonths >= 2 && stabilCount === filledMonths;
    const stdDevRh = computeStdDev(rhValues);
    const ytdChainedIndex = filledMonths > 0 ? ytdProduct * 100 : null;

    let pattern: ShpbStabilityPattern;
    if (filledMonths < 2) {
      pattern = 'DATA_BELUM_LENGKAP';
    } else if (stabilRatio >= 0.8) {
      pattern = 'STABIL_KONSISTEN';
    } else if (flipCount >= 3 || (stdDevRh !== null && stdDevRh > 5)) {
      pattern = 'FLUKTUATIF';
    } else if (
      naikCount / filledMonths >= 0.5 ||
      hasConsecutiveRun(directionsSeq, 'NAIK', 3)
    ) {
      pattern = 'TREN_NAIK';
    } else if (
      turunCount / filledMonths >= 0.5 ||
      hasConsecutiveRun(directionsSeq, 'TURUN', 3)
    ) {
      pattern = 'TREN_TURUN';
    } else if (stabilRatio >= 0.6) {
      pattern = 'CENDERUNG_STABIL';
    } else {
      pattern = 'FLUKTUATIF';
    }

    results.push({
      kodeKom,
      komoditas,
      isHpbHarmonisasi: isHpbHarmonisasiCommodity(komoditas),
      months,
      filledMonths,
      naikCount,
      stabilCount,
      turunCount,
      longestStabilStreak,
      flipCount,
      stabilRatio,
      isAllStabil,
      ytdChainedIndex,
      stdDevRh,
      pattern,
    });
  }

  return results.sort((a, b) => a.komoditas.localeCompare(b.komoditas));
}

export function formatRupiah(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRh(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}

export function formatSignedPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}
