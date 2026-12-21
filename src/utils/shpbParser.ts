import * as XLSX from 'xlsx';
import {
  ShpbMonthDataset,
  ShpbParsedPreview,
  ShpbQuestionnaire,
  ShpbRawRow,
} from '../types/shpb';

export function makeShpbPeriodId(tahun: number, bulan: number): string {
  return `${tahun}-${String(bulan).padStart(2, '0')}`;
}

export function makeShpbRowKey(
  kodeKab: string,
  kodeResp: string,
  kodeKom: string,
  kodeKualitas: string
): string {
  return `${kodeKab.trim()}|${kodeResp.trim()}|${kodeKom.trim()}|${kodeKualitas.trim()}`;
}

/**
 * Menjamin setiap baris memiliki rowKey unik (mencegah tabrakan akibat notasi ilmiah
 * Excel seperti "2.3911E+12" atau baris duplikat dalam satu file t50).
 */
export function ensureUniqueRowKeys(rows: ShpbRawRow[]): ShpbRawRow[] {
  const seen = new Map<string, number>();
  let hasCollision = false;
  const normalized = rows.map((row) => {
    const base =
      row.rowKey ||
      makeShpbRowKey(row.kodeKab, row.kodeResp, row.kodeKom, row.kodeKualitas);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    if (count === 0) {
      if (row.rowKey === base) return row;
      hasCollision = true;
      return { ...row, rowKey: base };
    }
    hasCollision = true;
    return { ...row, rowKey: `${base}#${count + 1}` };
  });
  return hasCollision ? normalized : rows;
}

/**
 * Deteksi tahun & bulan otomatis dari nama file t50 SHPB:
 * contoh: data_t50_tahun-2026_bulan-12_prov-61_kode-61_20261221_205258.xlsx
 */
export function detectShpbPeriodFromFileName(fileName: string): {
  tahun: number | null;
  bulan: number | null;
} {
  const match = fileName.match(/tahun-(\d{4})_bulan-(\d{1,2})/i);
  if (match) {
    const tahun = parseInt(match[1], 10);
    const bulan = parseInt(match[2], 10);
    return {
      tahun: tahun >= 2000 && tahun <= 2099 ? tahun : null,
      bulan: bulan >= 1 && bulan <= 12 ? bulan : null,
    };
  }
  return { tahun: null, bulan: null };
}

/**
 * Parse angka harga format Indonesia ("36.000,00") maupun numerik JS / internasional ("36000.5").
 */
export function parseShpbPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return raw;
  }

  let s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!s || s === '-' || s === '—') return null;

  // Format Indonesia: "36.000,00" atau "1.250.000,5"
  if (s.includes('.') && s.includes(',')) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    // Jika hanya ada koma: "36,5" -> "36.5" (atau "36,000" -> ribuan bila tepat 3 digit akhir)
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      s = s.replace(',', '.');
    } else if (parts.length > 2) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length > 2) {
      s = s.replace(/\./g, '');
    }
  }

  const cleaned = s.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

/**
 * Ambil string kode secara presisi tanpa menghilangkan leading zero.
 */
function readCellAsString(sheet: XLSX.WorkSheet, rowIdx: number, colIdx: number): string {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (!cell) return '';
  if (cell.t === 's' && typeof cell.v === 'string') {
    return cell.v.replace(/\u00a0/g, ' ').trim();
  }
  const formatted =
    typeof cell.w === 'string' ? cell.w.replace(/\u00a0/g, ' ').trim() : '';
  // Hindari notasi ilmiah Excel (mis. "2.3911E+12") bila nilai numerik penuh tersedia di cell.v
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    const looksScientific = /[eE][+-]?\d+$/.test(formatted);
    if (!formatted || looksScientific) {
      return Number.isInteger(cell.v) ? cell.v.toFixed(0) : String(cell.v);
    }
    return formatted;
  }
  if (formatted !== '') {
    return formatted;
  }
  if (cell.v !== null && cell.v !== undefined) {
    return String(cell.v).replace(/\u00a0/g, ' ').trim();
  }
  return '';
}

function readCellPrice(sheet: XLSX.WorkSheet, rowIdx: number, colIdx: number): number | null {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (!cell) return null;
  if (cell.t === 'n' && typeof cell.v === 'number') {
    return Number.isFinite(cell.v) && cell.v > 0 ? cell.v : null;
  }
  return parseShpbPrice(cell.w ?? cell.v);
}

function normalizeQuestionnaire(raw: string): ShpbQuestionnaire {
  const u = raw.trim().toUpperCase();
  if (u.includes('2')) return 'V-HPBS.2';
  return 'V-HPBS.1';
}

function computeRowOrigExtreme(row: ShpbRawRow, extremePct = 10): boolean {
  const pairs: Array<[number, number]> = [];
  if (row.prevM1 && row.prevM1 > 0 && row.currM1 && row.currM1 > 0) {
    pairs.push([row.prevM1, row.currM1]);
  }
  if (
    row.kuesioner === 'V-HPBS.2' &&
    row.prevM2 &&
    row.prevM2 > 0 &&
    row.currM2 &&
    row.currM2 > 0
  ) {
    pairs.push([row.prevM2, row.currM2]);
  }
  if (pairs.length === 0) return false;
  const sumLogPrev = pairs.reduce((acc, [p]) => acc + Math.log(p), 0);
  const sumLogCurr = pairs.reduce((acc, [, c]) => acc + Math.log(c), 0);
  const rh = (Math.exp(sumLogCurr / pairs.length) / Math.exp(sumLogPrev / pairs.length)) * 100;
  return Math.abs(rh - 100) > extremePct;
}

/**
 * Parser file SHPB t50 (.xlsx maupun .csv titik-koma).
 * Header 2 baris, data mulai baris ke-3 (rowIdx = 2).
 * Kolom Q (16) dan R (17) ("RH Bulan Berjalan") DIABAIKAN SEPENUHNYA.
 */
export async function parseShpbFile(
  file: File,
  existingPeriodIds: Set<string>,
  adjustmentCountByPeriod: Record<string, number>
): Promise<ShpbParsedPreview> {
  const isCsv = /\.csv$/i.test(file.name);
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    const rawText = await file.text();
    const cleanedText = rawText.replace(/^\uFEFF/, '');
    const firstLine = cleanedText.split(/\r?\n/)[0] ?? '';
    const delimiter = firstLine.includes(';') ? ';' : ',';
    workbook = XLSX.read(cleanedText, {
      type: 'string',
      raw: true, // keep strings intact so leading zeros never vanish
      FS: delimiter,
    });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, {
      type: 'array',
      raw: true,
      cellFormula: false,
      cellText: true,
    });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(`File "${file.name}" tidak memiliki sheet.`);
  }
  const sheet = workbook.Sheets[firstSheetName];
  const ref = sheet['!ref'];
  if (!ref) {
    throw new Error(`Sheet "${firstSheetName}" kosong.`);
  }

  const range = XLSX.utils.decode_range(ref);
  const warnings: string[] = [];

  if (range.e.r < 2) {
    throw new Error(`File "${file.name}" tidak memiliki baris data (data harus dimulai di baris ke-3).`);
  }

  const rows: ShpbRawRow[] = [];
  const respSet = new Set<string>();
  const komSet = new Set<string>();
  let vhpbs1Count = 0;
  let vhpbs2Count = 0;
  let zeroPriceCount = 0;
  let extremeOrigCount = 0;

  // Data dimulai dari baris ke-3 (0-indexed: rowIdx = 2)
  for (let r = 2; r <= range.e.r; r++) {
    const kodeKab = readCellAsString(sheet, r, 2);
    const kodeResp = readCellAsString(sheet, r, 4);
    const kodeKom = readCellAsString(sheet, r, 6);
    const komoditas = readCellAsString(sheet, r, 7);

    // Lewati baris kosong
    if (!kodeKab && !kodeKom && !komoditas) continue;

    const kodeProv = readCellAsString(sheet, r, 0) || '61';
    const provinsi = readCellAsString(sheet, r, 1) || 'KALIMANTAN BARAT';
    const kabupaten = readCellAsString(sheet, r, 3);
    const responden = readCellAsString(sheet, r, 5);
    const kodeKualitas = readCellAsString(sheet, r, 8);
    const kualitas = readCellAsString(sheet, r, 9);
    const satuanStandar = readCellAsString(sheet, r, 10);
    const kuesioner = normalizeQuestionnaire(readCellAsString(sheet, r, 11));

    // Kolom M-N (12-13): Harga Bulan Sebelum M1, M2
    const prevM1 = readCellPrice(sheet, r, 12);
    const prevM2 = readCellPrice(sheet, r, 13);

    // Kolom O-P (14-15): Harga Bulan Berjalan M1, M2
    const currM1 = readCellPrice(sheet, r, 14);
    const currM2 = readCellPrice(sheet, r, 15);

    // KOLOM Q (16) & R (17) — RH Bulan Berjalan: DIABAIKAN SEPENUHNYA!

    // Kolom S-T (18-19): Catatan M1, M2
    const catatanM1 = readCellAsString(sheet, r, 18);
    const catatanM2 = readCellAsString(sheet, r, 19);

    const rowKey = makeShpbRowKey(kodeKab, kodeResp, kodeKom, kodeKualitas);

    const row: ShpbRawRow = {
      rowKey,
      kodeProv,
      provinsi,
      kodeKab,
      kabupaten,
      kodeResp,
      responden,
      kodeKom,
      komoditas,
      kodeKualitas,
      kualitas,
      satuanStandar,
      kuesioner,
      prevM1,
      prevM2,
      currM1,
      currM2,
      catatanM1,
      catatanM2,
    };

    const hasMatchedPair =
      (prevM1 !== null && currM1 !== null) ||
      (kuesioner === 'V-HPBS.2' && prevM2 !== null && currM2 !== null);

    if (!hasMatchedPair) zeroPriceCount += 1;
    if (kuesioner === 'V-HPBS.1') vhpbs1Count += 1;
    else vhpbs2Count += 1;
    if (computeRowOrigExtreme(row, 10)) extremeOrigCount += 1;

    if (kodeResp) respSet.add(kodeResp);
    if (kodeKom) komSet.add(kodeKom);

    rows.push(row);
  }

  const uniqueRows = ensureUniqueRowKeys(rows);
  if (uniqueRows !== rows) {
    warnings.push(
      'Ditemukan kode baris ganda (mis. format notasi ilmiah pada Kode Kualitas); kunci baris otomatis dibuat unik agar tiap responden tetap terpisah.'
    );
  }

  if (uniqueRows.length === 0) {
    throw new Error(`Tidak ditemukan baris data valid di dalam file "${file.name}".`);
  }

  const detected = detectShpbPeriodFromFileName(file.name);
  const now = new Date();
  const detectedTahun = detected.tahun ?? now.getFullYear();
  const detectedBulan = detected.bulan ?? now.getMonth() + 1;

  if (!detected.tahun || !detected.bulan) {
    warnings.push(
      'Tahun/Bulan tidak terdeteksi dari pola nama file (tahun-YYYY_bulan-MM). Mohon konfirmasi manual.'
    );
  }

  const periodId = makeShpbPeriodId(detectedTahun, detectedBulan);
  const dataset: ShpbMonthDataset = {
    id: periodId,
    tahun: detectedTahun,
    bulan: detectedBulan,
    sourceFileName: file.name,
    uploadedAt: new Date().toISOString(),
    isSimulated: false,
    rows: uniqueRows,
    stats: {
      rowCount: uniqueRows.length,
      respondenCount: respSet.size,
      komoditasCount: komSet.size,
      vhpbs1Count,
      vhpbs2Count,
      zeroPriceCount,
    },
  };

  return {
    tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name,
    detectedTahun,
    detectedBulan,
    confirmTahun: detectedTahun,
    confirmBulan: detectedBulan,
    dataset,
    extremeOrigCount,
    isOverwrite: existingPeriodIds.has(periodId),
    existingAdjustmentCount: adjustmentCountByPeriod[periodId] ?? 0,
    adjustmentStrategy: 'KEEP',
    warnings,
  };
}
