import * as XLSX from 'xlsx';
import {
  HarmonizationRow,
  MONTH_SHORT_ID,
  PeriodDataset,
  SURVEY_LEVELS,
  TimeSeriesSummary,
} from '../types/price';
import {
  HARMONIZATION_STATUS_META,
  STABILITY_PATTERN_META,
  buildHarmonizationRows,
  buildTimeSeriesForLevel,
  getCommodityNameMap,
  selectPrimaryMonthlyDatasets,
} from './analytics';
import { dataRepository } from '../services/dataRepository';
import {
  SHPB_STABILITY_META,
  ShpbEffectiveRow,
  ShpbKalbarCommoditySummary,
  ShpbMatrixDisplayMode,
  ShpbMonthDataset,
  ShpbRowAdjustment,
  ShpbSeriesSummary,
} from '../types/shpb';
import { REGENCY_REGIONS } from '../constants/regions';
import { shpbRepository } from '../services/shpbRepository';
import {
  applyAdjustmentsToRows,
  buildKalbarCommoditySummaries,
  buildShpbSeries,
} from './shpbAnalytics';

function formatRowNote(row: HarmonizationRow): string {
  const parts: string[] = [];
  if (row.customNote?.trim()) parts.push(row.customNote.trim());
  if (row.combinedNotes.length > 0) parts.push(row.combinedNotes.join(' | '));
  return parts.join(' — ');
}

export function exportMatrixToExcel(
  rows: HarmonizationRow[],
  titleLabel: string,
  fileNameBase: string
) {
  const sheetData = rows.map((row) => ({
    'No.': row.commodityId,
    Komoditas: row.commodityName,
    'Kode BPS': row.regionCode,
    Wilayah: row.regionName,
    'Status Keselarasan': HARMONIZATION_STATUS_META[row.status].label,
    HK: row.levels.HK.covered ? row.levels.HK.direction ?? '—' : 'N/A',
    HPB: row.levels.HPB.covered ? row.levels.HPB.direction ?? '—' : 'N/A',
    SHP: row.levels.SHP.covered ? row.levels.SHP.direction ?? '—' : 'N/A',
    HD: row.levels.HD.covered ? row.levels.HD.direction ?? '—' : 'N/A',
    HKD: row.levels.HKD.covered ? row.levels.HKD.direction ?? '—' : 'N/A',
    'Catatan Dinamis': formatRowNote(row),
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Matriks Harmonisasi');
  XLSX.writeFile(wb, `${fileNameBase}-${slugify(titleLabel)}.xlsx`);
}

export function exportMatrixToCSV(
  rows: HarmonizationRow[],
  titleLabel: string,
  fileNameBase: string
) {
  const sheetData = rows.map((row) => ({
    No: row.commodityId,
    Komoditas: row.commodityName,
    Kode_BPS: row.regionCode,
    Wilayah: row.regionName,
    Status_Keselarasan: HARMONIZATION_STATUS_META[row.status].label,
    HK: row.levels.HK.covered ? row.levels.HK.direction ?? '' : 'N/A',
    HPB: row.levels.HPB.covered ? row.levels.HPB.direction ?? '' : 'N/A',
    SHP: row.levels.SHP.covered ? row.levels.SHP.direction ?? '' : 'N/A',
    HD: row.levels.HD.covered ? row.levels.HD.direction ?? '' : 'N/A',
    HKD: row.levels.HKD.covered ? row.levels.HKD.direction ?? '' : 'N/A',
    Catatan_Dinamis: formatRowNote(row),
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${fileNameBase}-${slugify(titleLabel)}.csv`);
}

export function exportAnnualRecapExcel(datasets: PeriodDataset[], year: number) {
  const monthlyDatasets = selectPrimaryMonthlyDatasets(datasets, year);
  const commodityNameMap = getCommodityNameMap(datasets);
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan Keselarasan Bulanan (Kalbar 6100)
  const summaryRows: Array<Record<string, string | number>> = [];
  for (let m = 1; m <= 12; m++) {
    const ds = monthlyDatasets[m];
    if (!ds) {
      summaryRows.push({
        Bulan: MONTH_SHORT_ID[m - 1],
        Status: 'Belum Diunggah',
        'Tingkat Keselarasan (%)': '-',
        Selaras: 0,
        'Tidak Selaras': 0,
      });
      continue;
    }
    const rows = buildHarmonizationRows(ds, { regionCode: '6100' });
    const comparable = rows.filter((r) => r.status !== 'KOSONG');
    const selaras = comparable.filter((r) => r.status === 'SELARAS').length;
    const tidakSelaras = comparable.filter((r) => r.status === 'TIDAK_SELARAS').length;
    const score =
      comparable.length > 0 ? Number(((selaras / comparable.length) * 100).toFixed(1)) : 0;

    summaryRows.push({
      Bulan: `${MONTH_SHORT_ID[m - 1]} ${year}`,
      Status: ds.weekLabel,
      'Tingkat Keselarasan (%)': score,
      Selaras: selaras,
      'Tidak Selaras': tidakSelaras,
    });
  }
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan Keselarasan');

  // Sheet 2..6: Seri Stabilitas Jan-Des per Level untuk Kalbar (6100)
  for (const level of SURVEY_LEVELS) {
    const series = buildTimeSeriesForLevel(monthlyDatasets, '6100', level, commodityNameMap);
    const sheetRows = series.map((s) => {
      const obj: Record<string, string | number> = {
        'No.': s.commodityId,
        Komoditas: s.commodityName,
      };
      s.months.forEach((cell, idx) => {
        obj[MONTH_SHORT_ID[idx]] = cell.direction ?? '—';
      });
      obj['Bulan Naik'] = s.naikCount;
      obj['Bulan Stabil'] = s.stabilCount;
      obj['Bulan Turun'] = s.turunCount;
      obj['Streak Stabil Terpanjang'] = s.longestStabilStreak;
      obj['Pola Stabilitas'] = STABILITY_PATTERN_META[s.pattern].label;
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, `Stabilitas ${level}`);
  }

  XLSX.writeFile(wb, `Rekap-Harmonisasi-Harga-Kalbar-6100-${year}.xlsx`);
}

export function downloadBackupJson(datasets: PeriodDataset[]) {
  const payload = dataRepository.createBackupPayload(datasets);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `backup-harmonisasi-harga-kalbar-${dateStr}.json`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/* ============================================================
 * MODUL 2: ANALISIS RH SHPB (EXCEL & JSON BACKUP)
 * ============================================================ */

export function exportHarmonizationSeriesExcel(
  series: TimeSeriesSummary[],
  year: number,
  level: string,
  regionName: string
) {
  const sheetRows = series.map((s) => {
    const obj: Record<string, string | number> = {
      'No.': s.commodityId,
      Komoditas: s.commodityName,
    };
    s.months.forEach((cell, idx) => {
      obj[MONTH_SHORT_ID[idx]] = cell.direction ?? '—';
    });
    obj['Bulan Naik'] = s.naikCount;
    obj['Bulan Stabil'] = s.stabilCount;
    obj['Bulan Turun'] = s.turunCount;
    obj['Streak Stabil Terpanjang'] = s.longestStabilStreak;
    obj['Pola Stabilitas'] = STABILITY_PATTERN_META[s.pattern].label;
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Stabilitas ${level}`);
  XLSX.writeFile(wb, `Stabilitas-${level}-${year}-${slugify(regionName)}.xlsx`);
}

export function exportShpbKalbarExcel(
  rows: ShpbKalbarCommoditySummary[],
  tahun: number,
  bulan: number
) {
  const sheetData = rows.map((r) => ({
    'Kode Komoditas': r.kodeKom,
    Komoditas: r.komoditas,
    Kuesioner: r.kuesionerLabel,
    'Obs Valid': r.validObsCount,
    'Total Baris': r.totalRowCount,
    'Cakupan Kab/Kota': `${r.coveredKabCount}/14`,
    'Geomean Prev': r.effGeomeanPrev ? Number(r.effGeomeanPrev.toFixed(2)) : '',
    'Geomean Curr': r.effGeomeanCurr ? Number(r.effGeomeanCurr.toFixed(2)) : '',
    'RH Asli': r.origRh ? Number(r.origRh.toFixed(4)) : '',
    'RH Adjusted': r.effRh ? Number(r.effRh.toFixed(4)) : '',
    'Selisih (Δ)': r.deltaRh !== null ? Number(r.deltaRh.toFixed(4)) : '',
    'Perubahan (%)': r.changePct !== null ? Number(r.changePct.toFixed(2)) : '',
    Arah: r.direction,
    'Min RH Resp': r.minRespRh !== null ? Number(r.minRespRh.toFixed(2)) : '',
    'Max RH Resp': r.maxRespRh !== null ? Number(r.maxRespRh.toFixed(2)) : '',
    'Jml Ekstrem (>10%)': r.extremeCount,
    'Baris Adjusted': r.adjustedRowCount,
    'Komoditas HPB': r.isHpbHarmonisasi ? 'Ya' : 'Tidak',
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'RH Kalbar');
  XLSX.writeFile(wb, `RH-SHPB-Kalbar-${tahun}-${String(bulan).padStart(2, '0')}.xlsx`);
}

export function exportShpbRespondentsExcel(
  rows: ShpbEffectiveRow[],
  tahun: number,
  bulan: number
) {
  const sheetData = rows.map((r) => ({
    'Kode Kab/Kota': r.kodeKab,
    'Kabupaten/Kota': r.kabupaten,
    'Kode Responden': r.kodeResp,
    Responden: r.responden,
    'Kode Komoditas': r.kodeKom,
    Komoditas: r.komoditas,
    'Kode Kualitas': r.kodeKualitas,
    Kualitas: r.kualitas,
    Satuan: r.satuanStandar,
    Kuesioner: r.kuesioner,
    'Prev M1 Asli': r.prevM1 ?? 0,
    'Prev M2 Asli': r.prevM2 ?? 0,
    'Curr M1 Asli': r.currM1 ?? 0,
    'Curr M2 Asli': r.currM2 ?? 0,
    'Prev M1 Adjusted': r.effPrevM1 ?? 0,
    'Prev M2 Adjusted': r.effPrevM2 ?? 0,
    'Curr M1 Adjusted': r.effCurrM1 ?? 0,
    'Curr M2 Adjusted': r.effCurrM2 ?? 0,
    'RH Asli': r.origRh ? Number(r.origRh.toFixed(4)) : '',
    'RH Aktif': r.effRh ? Number(r.effRh.toFixed(4)) : '',
    Arah: r.direction,
    'Status Ekstrem': r.isExtremeEff ? `Ekstrem ${r.extremeKind}` : '',
    'Status Adjusted': r.isExcluded ? 'Excluded' : r.isAdjusted ? 'Adjusted' : '',
    'Catatan File': [r.catatanM1, r.catatanM2].filter(Boolean).join(' | '),
    'Alasan Adjust': r.reason,
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Detail Responden');
  XLSX.writeFile(wb, `Detail-Responden-SHPB-${tahun}-${String(bulan).padStart(2, '0')}.xlsx`);
}

export function exportShpbMatrixExcel(
  rows: ShpbKalbarCommoditySummary[],
  tahun: number,
  bulan: number,
  displayMode: ShpbMatrixDisplayMode
) {
  const fmtVal = (rh: number | null, dir: string) => {
    if (rh === null || dir === 'KOSONG') return '';
    if (displayMode === 'NUMBER') return Number(rh.toFixed(2));
    if (displayMode === 'DIRECTION') {
      return dir === 'NAIK' ? 'Naik' : dir === 'TURUN' ? 'Turun' : 'Stabil';
    }
    const sym = dir === 'NAIK' ? '↑ ' : dir === 'TURUN' ? '↓ ' : '→ ';
    return `${sym}${rh.toFixed(2)}`;
  };

  const sheetData = rows.map((r) => {
    const obj: Record<string, string | number> = {
      'Kode Komoditas': r.kodeKom,
      Komoditas: r.komoditas,
      '6100 Kalbar': fmtVal(r.effRh, r.direction),
    };
    for (const reg of REGENCY_REGIONS) {
      const cell = r.byRegion[reg.code];
      obj[`${reg.code} ${reg.shortName}`] = cell
        ? fmtVal(cell.eff.rh, cell.eff.direction)
        : '';
    }
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Matriks 14 KabKota');
  XLSX.writeFile(wb, `Matriks-RH-SHPB-14Kab-${tahun}-${String(bulan).padStart(2, '0')}.xlsx`);
}

export function exportShpbSeriesExcel(
  series: ShpbSeriesSummary[],
  tahun: number,
  regionName: string
) {
  const sheetData = series.map((s) => {
    const obj: Record<string, string | number> = {
      'Kode Komoditas': s.kodeKom,
      Komoditas: s.komoditas,
    };
    s.months.forEach((m, idx) => {
      obj[MONTH_SHORT_ID[idx]] = m.rh !== null ? Number(m.rh.toFixed(2)) : '';
    });
    obj['Naik'] = s.naikCount;
    obj['Stabil'] = s.stabilCount;
    obj['Turun'] = s.turunCount;
    obj['YTD Berantai'] = s.ytdChainedIndex !== null ? Number(s.ytdChainedIndex.toFixed(2)) : '';
    obj['Std Dev RH'] = s.stdDevRh !== null ? Number(s.stdDevRh.toFixed(2)) : '';
    obj['Pola Stabilitas'] = SHPB_STABILITY_META[s.pattern].label;
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Series ${slugify(regionName)}`.slice(0, 31));
  XLSX.writeFile(wb, `Series-RH-SHPB-${tahun}-${slugify(regionName)}.xlsx`);
}

function safeSheetName(raw: string): string {
  return raw.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31);
}

export function exportShpbSeriesAllRegionsExcel(
  yearDatasets: Record<number, ShpbMonthDataset>,
  adjustmentsByPeriod: Record<string, Record<string, ShpbRowAdjustment>>,
  tahun: number,
  options: {
    useAdjusted: boolean;
    onlyHpb: boolean;
    tolerance: number;
    extremePct: number;
  }
) {
  const wb = XLSX.utils.book_new();
  const flatRows: Array<Record<string, string | number>> = [];

  const allRegions = [
    { code: '6100', name: 'Kalimantan Barat', shortName: 'Kalbar' },
    ...REGENCY_REGIONS,
  ];

  const perRegionSheets: Array<{ name: string; rows: Array<Record<string, string | number>> }> = [];

  for (const reg of allRegions) {
    let regSeries = buildShpbSeries(yearDatasets, adjustmentsByPeriod, {
      regionCode: reg.code,
      useAdjusted: options.useAdjusted,
      tolerance: options.tolerance,
      extremePct: options.extremePct,
      geomeanMode: 'OBSERVATION',
    });
    if (options.onlyHpb) {
      regSeries = regSeries.filter((s) => s.isHpbHarmonisasi);
    }

    const sheetRows = regSeries.map((s) => {
      const obj: Record<string, string | number> = {
        'Kode Komoditas': s.kodeKom,
        Komoditas: s.komoditas,
      };
      s.months.forEach((m, idx) => {
        obj[MONTH_SHORT_ID[idx]] = m.rh !== null ? Number(m.rh.toFixed(2)) : '';
      });
      obj['Naik'] = s.naikCount;
      obj['Stabil'] = s.stabilCount;
      obj['Turun'] = s.turunCount;
      obj['YTD Berantai'] = s.ytdChainedIndex !== null ? Number(s.ytdChainedIndex.toFixed(2)) : '';
      obj['Std Dev RH'] = s.stdDevRh !== null ? Number(s.stdDevRh.toFixed(2)) : '';
      obj['Pola Stabilitas'] = SHPB_STABILITY_META[s.pattern].label;
      return obj;
    });

    for (const s of regSeries) {
      const flat: Record<string, string | number> = {
        'Kode Wilayah': reg.code,
        Wilayah: reg.name,
        'Kode Komoditas': s.kodeKom,
        Komoditas: s.komoditas,
      };
      s.months.forEach((m, idx) => {
        flat[MONTH_SHORT_ID[idx]] = m.rh !== null ? Number(m.rh.toFixed(2)) : '';
      });
      flat['Naik'] = s.naikCount;
      flat['Stabil'] = s.stabilCount;
      flat['Turun'] = s.turunCount;
      flat['YTD Berantai'] = s.ytdChainedIndex !== null ? Number(s.ytdChainedIndex.toFixed(2)) : '';
      flat['Std Dev RH'] = s.stdDevRh !== null ? Number(s.stdDevRh.toFixed(2)) : '';
      flat['Pola Stabilitas'] = SHPB_STABILITY_META[s.pattern].label;
      flatRows.push(flat);
    }

    perRegionSheets.push({
      name: safeSheetName(`${reg.code} ${reg.shortName}`),
      rows:
        sheetRows.length > 0
          ? sheetRows
          : [{ Info: `Belum ada data untuk ${reg.name}` }],
    });
  }

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      flatRows.length > 0 ? flatRows : [{ Info: 'Belum ada data series SHPB' }]
    ),
    'Semua Wilayah'
  );

  for (const sheet of perRegionSheets) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet.rows), sheet.name);
  }

  const suffix = options.useAdjusted ? 'adjusted' : 'asli';
  XLSX.writeFile(wb, `Series-RH-SHPB-Semua-Wilayah-${tahun}-${suffix}.xlsx`);
}

export function exportShpbAnnualWorkbookExcel(
  yearDatasets: Record<number, ShpbMonthDataset>,
  adjustments: ShpbRowAdjustment[],
  tahun: number,
  tolerance: number,
  extremePct: number
) {
  const wb = XLSX.utils.book_new();
  const adjByPeriod: Record<string, Record<string, ShpbRowAdjustment>> = {};
  for (const a of adjustments) {
    if (!adjByPeriod[a.periodId]) adjByPeriod[a.periodId] = {};
    adjByPeriod[a.periodId][a.rowKey] = a;
  }

  // Ambil bulan terakhir yang tersedia di tahun tersebut untuk sheet RH Kalbar & Matriks 14 Kab/Kota
  const filledMonths = Object.keys(yearDatasets)
    .map(Number)
    .sort((a, b) => b - a);
  const latestMonth = filledMonths[0];

  if (latestMonth) {
    const ds = yearDatasets[latestMonth];
    const effRows = applyAdjustmentsToRows(
      ds.rows,
      adjByPeriod[ds.id] ?? {},
      tolerance,
      extremePct
    );
    const summaries = buildKalbarCommoditySummaries(effRows, tolerance, 'OBSERVATION');

    const kalbarSheet = summaries.map((r) => ({
      Periode: `${MONTH_SHORT_ID[latestMonth - 1]} ${tahun}`,
      'Kode Komoditas': r.kodeKom,
      Komoditas: r.komoditas,
      'Obs Valid': r.validObsCount,
      'Geomean Prev': r.effGeomeanPrev ? Number(r.effGeomeanPrev.toFixed(2)) : '',
      'Geomean Curr': r.effGeomeanCurr ? Number(r.effGeomeanCurr.toFixed(2)) : '',
      'RH Asli': r.origRh ? Number(r.origRh.toFixed(4)) : '',
      'RH Adjusted': r.effRh ? Number(r.effRh.toFixed(4)) : '',
      Arah: r.direction,
      Ekstrem: r.extremeCount,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kalbarSheet), 'RH Kalbar');

    const matrixSheet = summaries.map((r) => {
      const obj: Record<string, string | number> = {
        'Kode Komoditas': r.kodeKom,
        Komoditas: r.komoditas,
        '6100 Kalbar': r.effRh !== null ? Number(r.effRh.toFixed(2)) : '',
      };
      for (const reg of REGENCY_REGIONS) {
        const cell = r.byRegion[reg.code];
        obj[`${reg.code} ${reg.shortName}`] =
          cell && cell.eff.rh !== null ? Number(cell.eff.rh.toFixed(2)) : '';
      }
      return obj;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(matrixSheet), 'Matriks 14 KabKota');
  }

  const series = buildShpbSeries(yearDatasets, adjByPeriod, {
    regionCode: '6100',
    useAdjusted: true,
    tolerance,
    extremePct,
    geomeanMode: 'OBSERVATION',
  });
  const seriesSheet = series.map((s) => {
    const obj: Record<string, string | number> = {
      'Kode Komoditas': s.kodeKom,
      Komoditas: s.komoditas,
    };
    s.months.forEach((m, idx) => {
      obj[MONTH_SHORT_ID[idx]] = m.rh !== null ? Number(m.rh.toFixed(2)) : '';
    });
    obj['YTD Berantai'] = s.ytdChainedIndex !== null ? Number(s.ytdChainedIndex.toFixed(2)) : '';
    obj['Std Dev RH'] = s.stdDevRh !== null ? Number(s.stdDevRh.toFixed(2)) : '';
    obj['Pola Stabilitas'] = SHPB_STABILITY_META[s.pattern].label;
    return obj;
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(seriesSheet), 'Series Kalbar');

  const logSheet = adjustments
    .filter((a) => a.periodId.startsWith(`${tahun}-`))
    .map((a) => ({
      Periode: a.periodId,
      'Row Key': a.rowKey,
      Excluded: a.excluded ? 'Ya' : 'Tidak',
      'Prev M1': a.prevM1 ?? '',
      'Prev M2': a.prevM2 ?? '',
      'Curr M1': a.currM1 ?? '',
      'Curr M2': a.currM2 ?? '',
      Alasan: a.reason ?? '',
      'Diperbarui': a.updatedAt,
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(logSheet.length > 0 ? logSheet : [{ Info: 'Belum ada adjustment' }]),
    'Log Adjustment'
  );

  XLSX.writeFile(wb, `Workbook-Tahunan-SHPB-Kalbar-${tahun}.xlsx`);
}

export function downloadShpbBackupJson(
  months: ShpbMonthDataset[],
  adjustments: ShpbRowAdjustment[]
) {
  const payload = shpbRepository.createBackupPayload(months, adjustments);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `backup-shpb-kalbar-${dateStr}.json`);
}
