export type ShpbNavPage =
  | 'shpb-kalbar'
  | 'shpb-respondents'
  | 'shpb-matrix'
  | 'shpb-series'
  | 'shpb-upload';

export type ShpbDirection = 'NAIK' | 'TURUN' | 'STABIL' | 'KOSONG';

export type ShpbQuestionnaire = 'V-HPBS.1' | 'V-HPBS.2';

export type KalbarGeomeanMode = 'OBSERVATION' | 'REGENCY';

export type ShpbMatrixDisplayMode = 'NUMBER' | 'DIR_NUMBER' | 'DIRECTION';

export type ShpbStabilityPattern =
  | 'STABIL_KONSISTEN'
  | 'CENDERUNG_STABIL'
  | 'TREN_NAIK'
  | 'TREN_TURUN'
  | 'FLUKTUATIF'
  | 'DATA_BELUM_LENGKAP';

/**
 * Satu baris observasi mikro t50 SHPB.
 * Catatan: kolom Q-R (RH Bulan Berjalan M1 & M2) dari file asli DIABAIKAN SEPENUHNYA.
 */
export interface ShpbRawRow {
  /** Kunci unik baris: `${kodeKab}|${kodeResp}|${kodeKom}|${kodeKualitas}` */
  rowKey: string;
  kodeProv: string;
  provinsi: string;
  kodeKab: string;
  kabupaten: string;
  kodeResp: string;
  responden: string;
  kodeKom: string;
  komoditas: string;
  kodeKualitas: string;
  kualitas: string;
  satuanStandar: string;
  kuesioner: ShpbQuestionnaire;
  prevM1: number | null;
  prevM2: number | null;
  currM1: number | null;
  currM2: number | null;
  catatanM1: string;
  catatanM2: string;
}

export interface ShpbMonthDataset {
  /** Kunci unik periode: `${tahun}-${String(bulan).padStart(2, '0')}` */
  id: string;
  tahun: number;
  bulan: number; // 1..12
  sourceFileName: string;
  uploadedAt: string;
  isSimulated?: boolean;
  rows: ShpbRawRow[];
  stats: {
    rowCount: number;
    respondenCount: number;
    komoditasCount: number;
    vhpbs1Count: number;
    vhpbs2Count: number;
    zeroPriceCount: number;
  };
}

export interface ShpbRowAdjustment {
  /** Kunci unik: `${periodId}::${rowKey}` */
  id: string;
  periodId: string;
  rowKey: string;
  excluded?: boolean;
  prevM1?: number | null;
  prevM2?: number | null;
  currM1?: number | null;
  currM2?: number | null;
  reason?: string;
  updatedAt: string;
}

export interface ShpbEffectiveRow extends ShpbRawRow {
  // Effective prices after adjustment
  effPrevM1: number | null;
  effPrevM2: number | null;
  effCurrM1: number | null;
  effCurrM2: number | null;
  // Adjustment flags
  isAdjusted: boolean;
  isExcluded: boolean;
  hasPriceEdit: boolean;
  reason: string;
  updatedAt?: string;
  // Computed matched-pair row RH (log-exp geomean)
  origPairCount: number;
  origGeomeanPrev: number | null;
  origGeomeanCurr: number | null;
  origRh: number | null;
  effPairCount: number;
  effGeomeanPrev: number | null;
  effGeomeanCurr: number | null;
  effRh: number | null;
  deltaRh: number | null;
  direction: ShpbDirection;
  isZeroOrEmpty: boolean;
  isExtremeOrig: boolean;
  isExtremeEff: boolean;
  extremeKind: 'NAIK' | 'TURUN' | null;
  isHpbHarmonisasi: boolean;
}

export interface ShpbAggregateResult {
  pairCount: number;
  geomeanPrev: number | null;
  geomeanCurr: number | null;
  rh: number | null;
  changePct: number | null;
  direction: ShpbDirection;
}

export interface ShpbRegionCommodityCell {
  kodeKom: string;
  komoditas: string;
  kodeKab: string;
  kabupaten: string;
  orig: ShpbAggregateResult;
  eff: ShpbAggregateResult;
  deltaRh: number | null;
  hasAdjusted: boolean;
  extremeCount: number;
  totalRows: number;
  validRows: number;
}

export interface ShpbKalbarCommoditySummary {
  kodeKom: string;
  komoditas: string;
  kuesionerLabel: string; // 'V-HPBS.1' | 'V-HPBS.2' | 'Campuran'
  validObsCount: number;
  totalRowCount: number;
  coveredKabCount: number;
  origGeomeanPrev: number | null;
  origGeomeanCurr: number | null;
  effGeomeanPrev: number | null;
  effGeomeanCurr: number | null;
  origRh: number | null;
  effRh: number | null;
  deltaRh: number | null;
  changePct: number | null;
  direction: ShpbDirection;
  minRespRh: number | null;
  maxRespRh: number | null;
  extremeCount: number;
  adjustedRowCount: number;
  excludedRowCount: number;
  isHpbHarmonisasi: boolean;
  byRegion: Record<string, ShpbRegionCommodityCell>;
}

export interface ShpbMonthlyPoint {
  bulan: number; // 1..12
  rh: number | null;
  geomeanPrev: number | null;
  geomeanCurr: number | null;
  pairCount: number;
  direction: ShpbDirection;
  hasAdjusted: boolean;
  extremeCount: number;
}

export interface ShpbSeriesSummary {
  kodeKom: string;
  komoditas: string;
  isHpbHarmonisasi: boolean;
  months: ShpbMonthlyPoint[]; // length 12
  filledMonths: number;
  naikCount: number;
  stabilCount: number;
  turunCount: number;
  longestStabilStreak: number;
  flipCount: number;
  stabilRatio: number;
  isAllStabil: boolean;
  ytdChainedIndex: number | null;
  stdDevRh: number | null;
  pattern: ShpbStabilityPattern;
}

export interface ShpbParsedPreview {
  tempId: string;
  fileName: string;
  detectedTahun: number;
  detectedBulan: number;
  confirmTahun: number;
  confirmBulan: number;
  dataset: ShpbMonthDataset;
  extremeOrigCount: number;
  isOverwrite: boolean;
  existingAdjustmentCount: number;
  adjustmentStrategy: 'KEEP' | 'RESET';
  warnings: string[];
}

export interface ShpbBackupPayload {
  schemaVersion: number;
  appName: string;
  exportedAt: string;
  months: ShpbMonthDataset[];
  adjustments: ShpbRowAdjustment[];
}

export const SHPB_STABILITY_META: Record<
  ShpbStabilityPattern,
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
    label: 'Fluktuatif',
    shortLabel: 'Fluktuatif',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  DATA_BELUM_LENGKAP: {
    label: 'Data Belum Lengkap',
    shortLabel: 'Belum Lengkap',
    className: 'bg-slate-100 text-slate-500 border border-slate-200',
  },
};
