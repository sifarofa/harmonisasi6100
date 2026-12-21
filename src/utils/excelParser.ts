import * as XLSX from 'xlsx';
import {
  CommodityRegionRecord,
  MONTH_NAMES_ID,
  ParsedExcelPreview,
  PeriodDataset,
  PriceDirection,
  SURVEY_LEVELS,
  SheetSummary,
  SurveyLevel,
  WeekLabel,
} from '../types/price';
import {
  isRegionCoveredByLevel,
  matchRegionCodeFromHeader,
  normalizeHeaderText,
} from '../constants/regions';
import { resolveCommodity } from '../constants/commodityMap';

const MONTH_LOOKUP: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  pebruari: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agt: 8,
  agu: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
  dec: 12,
};

export function makePeriodId(year: number, month: number, weekLabel: WeekLabel): string {
  return `${year}-${String(month).padStart(2, '0')}-${weekLabel}`;
}

export function normalizePriceDirection(raw: unknown): PriceDirection | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/\u00a0/g, ' ')
    .trim()
    .toUpperCase();

  if (!cleaned || cleaned === '-' || cleaned === '—' || cleaned === 'N/A' || cleaned === 'NA') {
    return null;
  }

  if (cleaned === 'NAIK' || cleaned === 'MENINGKAT' || cleaned === '↑') return 'NAIK';
  if (cleaned === 'TURUN' || cleaned === 'MENURUN' || cleaned === '↓') return 'TURUN';
  if (cleaned === 'STABIL' || cleaned === 'TETAP' || cleaned === '→' || cleaned === '=') return 'STABIL';

  return null;
}

function parseStrictRowNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= 100 ? raw : null;
  }
  const s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!/^\d+(\.0+)?$/.test(s)) return null;
  const num = parseInt(s, 10);
  return num >= 1 && num <= 100 ? num : null;
}

export function detectPeriodFromText(text: string): {
  year: number | null;
  month: number | null;
  weekLabel: WeekLabel | null;
} {
  const norm = text.toLowerCase();

  let weekLabel: WeekLabel | null = null;
  const weekMatch = norm.match(/\b(?:m|minggu\s*)([1-4])\b/i);
  if (weekMatch) {
    weekLabel = `M${weekMatch[1]}` as WeekLabel;
  } else if (norm.includes('final') || norm.includes('bulanan')) {
    weekLabel = 'FINAL';
  }

  let year: number | null = null;
  const yearMatch = norm.match(/\b(20[2-3]\d)\b/);
  if (yearMatch) {
    year = parseInt(yearMatch[1], 10);
  }

  let month: number | null = null;
  const tokens = norm.split(/[^a-z]+/).filter(Boolean);
  for (const token of tokens) {
    if (MONTH_LOOKUP[token]) {
      month = MONTH_LOOKUP[token];
      break;
    }
  }

  return { year, month, weekLabel };
}

function createEmptySheetSummary(level: SurveyLevel): SheetSummary {
  return {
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

function findSheetByLevel(workbook: XLSX.WorkBook, level: SurveyLevel): XLSX.WorkSheet | null {
  const matchName = workbook.SheetNames.find(
    (name) => name.trim().toUpperCase() === level
  );
  if (!matchName) return null;
  return workbook.Sheets[matchName];
}

export async function parseExcelFile(
  file: File,
  existingIds: Set<string>
): Promise<ParsedExcelPreview> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellFormula: false, cellText: true });

  const warnings: string[] = [];
  const missingSheets: SurveyLevel[] = [];

  // 1. Deteksi periode dari HK!A1 dengan fallback dari nama file
  const hkSheet = findSheetByLevel(workbook, 'HK');
  let detectedTitle = '';
  if (hkSheet && hkSheet['A1'] && hkSheet['A1'].v !== undefined) {
    detectedTitle = String(hkSheet['A1'].v).trim();
  }

  const fromTitle = detectPeriodFromText(detectedTitle);
  const fromFile = detectPeriodFromText(file.name.replace(/\.[^.]+$/, ''));

  const now = new Date();
  const detectedYear = fromTitle.year ?? fromFile.year ?? now.getFullYear();
  const detectedMonth = fromTitle.month ?? fromFile.month ?? now.getMonth() + 1;
  const detectedWeek: WeekLabel = fromFile.weekLabel ?? fromTitle.weekLabel ?? 'FINAL';

  if (!fromTitle.month && !fromFile.month) {
    warnings.push('Bulan tidak terdeteksi otomatis dari HK!A1 maupun nama file. Mohon konfirmasi manual.');
  }

  const records: Record<string, CommodityRegionRecord> = {};
  const commodityNames: Record<number, string> = {};
  const originalLabelsByCommodity: Record<number, Partial<Record<SurveyLevel, string>>> = {};
  const sheetSummaries: Record<SurveyLevel, SheetSummary> = {
    HK: createEmptySheetSummary('HK'),
    HPB: createEmptySheetSummary('HPB'),
    SHP: createEmptySheetSummary('SHP'),
    HD: createEmptySheetSummary('HD'),
    HKD: createEmptySheetSummary('HKD'),
  };

  let totalAliasMatches = 0;

  for (const level of SURVEY_LEVELS) {
    const sheet = findSheetByLevel(workbook, level);
    if (!sheet) {
      missingSheets.push(level);
      warnings.push(`Sheet wajib "${level}" tidak ditemukan di dalam file.`);
      continue;
    }

    const summary = createEmptySheetSummary(level);
    summary.found = true;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      blankrows: true,
    });

    if (matrix.length < 5) {
      warnings.push(`Sheet "${level}" memiliki kurang dari 5 baris.`);
      sheetSummaries[level] = summary;
      continue;
    }

    // Header berada pada baris ke-4 (index 3); baris ke-3 (index 2) bisa berisi kode BPS wilayah
    const codeHintRow = matrix[2] ?? [];
    const headerRow = matrix[3] ?? [];

    let noColIdx = -1;
    let komoditiColIdx = -1;
    let ketColIdx = -1;
    const regionColumns: Array<{ colIdx: number; regionCode: string }> = [];

    for (let c = 0; c < headerRow.length; c++) {
      const rawHeader = headerRow[c];
      const normHeader = normalizeHeaderText(rawHeader !== null && rawHeader !== undefined ? String(rawHeader) : '');
      const rawCodeHint = codeHintRow[c] !== null && codeHintRow[c] !== undefined ? String(codeHintRow[c]).trim() : '';

      if (!normHeader && !rawCodeHint) continue;

      if (normHeader === 'no' || normHeader === 'no.' || normHeader === 'nomor') {
        noColIdx = c;
        continue;
      }

      if (
        normHeader === 'komoditi' ||
        normHeader === 'komoditas' ||
        normHeader.includes('komoditi') ||
        normHeader.includes('komoditas')
      ) {
        komoditiColIdx = c;
        continue;
      }

      if (
        normHeader === 'keterangan' ||
        normHeader === 'catatan' ||
        normHeader.includes('keterangan')
      ) {
        ketColIdx = c;
        continue;
      }

      // Wajib baca kolom wilayah berdasarkan NAMA HEADER (bukan indeks posisi)
      // Jika header row kosong atau ambigu, gunakan kode BPS di baris ke-3 sebagai bantuan
      let matchedRegion = matchRegionCodeFromHeader(normHeader);
      if (!matchedRegion && rawCodeHint) {
        matchedRegion = matchRegionCodeFromHeader(rawCodeHint);
      }

      if (matchedRegion) {
        regionColumns.push({ colIdx: c, regionCode: matchedRegion });
      } else if (normHeader && !/^\d+$/.test(normHeader)) {
        summary.unmappedColumns.push(String(rawHeader).trim());
      }
    }

    if (noColIdx === -1 || komoditiColIdx === -1) {
      warnings.push(
        `Sheet "${level}": kolom "No." atau "Komoditi" tidak ditemukan di baris ke-4. Pastikan struktur file sesuai standar.`
      );
      sheetSummaries[level] = summary;
      continue;
    }

    if (regionColumns.length === 0) {
      warnings.push(`Sheet "${level}": tidak ada kolom wilayah yang cocok di baris ke-4.`);
      sheetSummaries[level] = summary;
      continue;
    }

    // Data dimulai dari baris ke-5 (index 4)
    for (let r = 4; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.length === 0) continue;

      const excelNo = parseStrictRowNumber(row[noColIdx]);
      const rawKomoditi = row[komoditiColIdx];
      const komoditiStr = rawKomoditi !== null && rawKomoditi !== undefined ? String(rawKomoditi).trim() : '';

      // WAJIB abaikan baris dengan Komoditi kosong atau No. bukan angka
      if (excelNo === null || !komoditiStr) continue;

      const resolution = resolveCommodity(level, excelNo, komoditiStr);
      if (!resolution) continue;

      summary.rowCount += 1;
      if (resolution.aliasMatched) {
        summary.matchedAliases += 1;
        totalAliasMatches += 1;
      }

      if (!commodityNames[resolution.commodityId]) {
        commodityNames[resolution.commodityId] = resolution.canonicalName;
      }
      if (!originalLabelsByCommodity[resolution.commodityId]) {
        originalLabelsByCommodity[resolution.commodityId] = {};
      }
      originalLabelsByCommodity[resolution.commodityId][level] = resolution.originalLabel;

      const noteVal =
        ketColIdx >= 0 && row[ketColIdx] !== null && row[ketColIdx] !== undefined
          ? String(row[ketColIdx]).trim()
          : '';

      for (const { colIdx, regionCode } of regionColumns) {
        // Hormati cakupan wilayah tiap level
        if (!isRegionCoveredByLevel(regionCode, level)) continue;

        const direction = normalizePriceDirection(row[colIdx]);
        if (regionCode === '6100' && direction) {
          if (direction === 'NAIK') summary.naik += 1;
          else if (direction === 'TURUN') summary.turun += 1;
          else if (direction === 'STABIL') summary.stabil += 1;
        }

        const key = `${resolution.commodityId}:${regionCode}`;
        if (!records[key]) {
          records[key] = {
            commodityId: resolution.commodityId,
            commodityName: commodityNames[resolution.commodityId],
            regionCode,
            levels: {},
            notes: {},
          };
        }

        records[key].levels[level] = {
          direction,
          originalLabel: resolution.originalLabel,
          note: noteVal || undefined,
        };

        if (noteVal) {
          records[key].notes[level] = noteVal;
        }
      }
    }

    if (summary.unmappedColumns.length > 0) {
      warnings.push(
        `Sheet "${level}": kolom tidak dikenali dan dilewati (${summary.unmappedColumns.join(', ')}).`
      );
    }

    sheetSummaries[level] = summary;
  }

  const periodId = makePeriodId(detectedYear, detectedMonth, detectedWeek);
  const dataset: PeriodDataset = {
    id: periodId,
    year: detectedYear,
    month: detectedMonth,
    weekLabel: detectedWeek,
    titleText: detectedTitle || `ARAH PERUBAHAN HARGA ${MONTH_NAMES_ID[detectedMonth - 1].toUpperCase()} ${detectedYear}`,
    sourceFileName: file.name,
    uploadedAt: new Date().toISOString(),
    isSimulated: false,
    records,
    commodityNames,
    originalLabelsByCommodity,
    sheetSummaries,
    aliasMatchCount: totalAliasMatches,
  };

  return {
    tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name,
    detectedTitle,
    detectedYear,
    detectedMonth,
    detectedWeek,
    confirmYear: detectedYear,
    confirmMonth: detectedMonth,
    confirmWeek: detectedWeek,
    dataset,
    missingSheets,
    warnings,
    isOverwrite: existingIds.has(periodId),
  };
}
