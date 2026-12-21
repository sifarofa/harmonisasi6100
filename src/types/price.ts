export type SurveyLevel = 'HK' | 'HPB' | 'SHP' | 'HD' | 'HKD';

export type PriceDirection = 'NAIK' | 'TURUN' | 'STABIL';

export type HarmonizationStatus =
  | 'SELARAS'
  | 'TIDAK_SELARAS'
  | 'KOSONG';

export type StabilityPattern =
  | 'STABIL_KONSISTEN'
  | 'CENDERUNG_STABIL'
  | 'TREN_NAIK'
  | 'TREN_TURUN'
  | 'FLUKTUATIF'
  | 'DATA_BELUM_LENGKAP';

export type WeekLabel = 'FINAL' | 'M1' | 'M2' | 'M3' | 'M4';

export type NavPage = 'dashboard' | 'matrix' | 'timeseries' | 'upload';

export interface RegionInfo {
  code: string;
  name: string;
  shortName: string;
  isProvince?: boolean;
  aliases: string[];
}

export interface CommodityDef {
  id: number; // 1..39
  canonicalName: string;
  category: string;
  aliases: string[];
  shpOnly?: boolean;
}

export interface LevelObservation {
  direction: PriceDirection | null;
  originalLabel: string;
  note?: string;
}

/**
 * Data keyed by `${commodityId}:${regionCode}`
 * Each entry holds values across up to 5 survey levels.
 */
export interface CommodityRegionRecord {
  commodityId: number;
  commodityName: string;
  regionCode: string;
  levels: Partial<Record<SurveyLevel, LevelObservation>>;
  notes: Partial<Record<SurveyLevel, string>>;
  customNote?: string;
}

export interface SheetSummary {
  level: SurveyLevel;
  found: boolean;
  rowCount: number;
  naik: number;
  turun: number;
  stabil: number;
  matchedAliases: number;
  unmappedColumns: string[];
}

export interface PeriodDataset {
  /** Unique key: `${year}-${String(month).padStart(2, '0')}-${weekLabel}` */
  id: string;
  year: number;
  month: number; // 1..12
  weekLabel: WeekLabel;
  titleText: string;
  sourceFileName: string;
  uploadedAt: string;
  isSimulated?: boolean;
  /** Keyed by `${commodityId}:${regionCode}` */
  records: Record<string, CommodityRegionRecord>;
  /** Commodity display names discovered from uploaded sheets (preserving custom real names if any) */
  commodityNames: Record<number, string>;
  /** Optional per-level canonical label overrides from file */
  originalLabelsByCommodity: Record<number, Partial<Record<SurveyLevel, string>>>;
  sheetSummaries: Record<SurveyLevel, SheetSummary>;
  aliasMatchCount: number;
}

export interface HarmonizationRow {
  commodityId: number;
  commodityName: string;
  regionCode: string;
  regionName: string;
  isProvince: boolean;
  levels: Record<SurveyLevel, {
    covered: boolean;
    direction: PriceDirection | null;
    originalLabel?: string;
    note?: string;
  }>;
  status: HarmonizationStatus;
  uniformDirection: PriceDirection | null;
  activeCount: number;
  naikCount: number;
  turunCount: number;
  stabilCount: number;
  combinedNotes: string[];
  customNote: string;
}

export interface RegionLevelStabilityRank {
  regionCode: string;
  regionName: string;
  totalObs: number;
  stabilCount: number;
  naikCount: number;
  turunCount: number;
  stabilPct: number;
  consistentCommodityCount: number;
  totalCommoditiesTracked: number;
}

export interface LevelHighestStabilitySummary {
  level: SurveyLevel;
  topRegion: RegionLevelStabilityRank | null;
  ranking: RegionLevelStabilityRank[];
}

export interface MonthlyCellData {
  month: number; // 1..12
  direction: PriceDirection | null;
  periodId?: string;
  weekLabel?: WeekLabel;
  note?: string;
}

export interface TimeSeriesSummary {
  commodityId: number;
  commodityName: string;
  regionCode: string;
  level: SurveyLevel;
  months: MonthlyCellData[]; // length 12 (index 0 = Jan)
  filledMonths: number;
  naikCount: number;
  stabilCount: number;
  turunCount: number;
  longestStabilStreak: number;
  flipCount: number;
  stabilRatio: number;
  isAllStabil: boolean;
  pattern: StabilityPattern;
}

export interface ParsedExcelPreview {
  tempId: string;
  fileName: string;
  detectedTitle: string;
  detectedYear: number;
  detectedMonth: number;
  detectedWeek: WeekLabel;
  confirmYear: number;
  confirmMonth: number;
  confirmWeek: WeekLabel;
  dataset: PeriodDataset;
  missingSheets: SurveyLevel[];
  warnings: string[];
  isOverwrite: boolean;
}

export interface BackupPayload {
  schemaVersion: number;
  appName: string;
  exportedAt: string;
  datasets: PeriodDataset[];
}

export const SURVEY_LEVELS: SurveyLevel[] = ['HK', 'HPB', 'SHP', 'HD', 'HKD'];

export const SURVEY_LEVEL_LABELS: Record<SurveyLevel, { short: string; full: string }> = {
  HK: { short: 'HK', full: 'Harga Konsumen (IHK)' },
  HPB: { short: 'HPB', full: 'Harga Perdagangan Besar' },
  SHP: { short: 'SHP', full: 'Harga Produsen' },
  HD: { short: 'HD', full: 'Harga Diterima Petani' },
  HKD: { short: 'HKD', full: 'Harga Dibayar Petani' },
};

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const WEEK_LABELS: Record<WeekLabel, string> = {
  FINAL: 'Final / Bulanan',
  M1: 'Minggu 1 (M1)',
  M2: 'Minggu 2 (M2)',
  M3: 'Minggu 3 (M3)',
  M4: 'Minggu 4 (M4)',
};
