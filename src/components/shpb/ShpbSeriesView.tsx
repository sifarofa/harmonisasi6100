import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import { MONTH_NAMES_ID, MONTH_SHORT_ID } from '../../types/price';
import {
  KalbarGeomeanMode,
  ShpbMonthDataset,
  ShpbRowAdjustment,
  ShpbStabilityPattern,
} from '../../types/shpb';
import { REGENCY_REGIONS, REGIONS_BY_CODE } from '../../constants/regions';
import { buildShpbSeries, formatRh, formatRupiah } from '../../utils/shpbAnalytics';
import {
  exportShpbSeriesAllRegionsExcel,
  exportShpbSeriesExcel,
} from '../../utils/exportExcel';
import { exportShpbSeriesPdf } from '../../utils/exportPdf';
import { ShpbStabilityBadge } from './ShpbBadges';

type PatternFilter = 'ALL' | ShpbStabilityPattern;

type SeriesSortKey =
  | 'komoditas'
  | 'stabilCount'
  | 'ytd'
  | 'stdDev'
  | 'pattern'
  | `m${number}`;

type MiniSortKey = 'reg' | 'ytd' | `m${number}`;

const SortIndicator: React.FC<{ active: boolean; asc: boolean }> = ({
  active,
  asc,
}) => {
  if (!active) return <ArrowUpDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />;
  return asc ? (
    <ArrowUp className="h-3.5 w-3.5 text-teal-900 shrink-0" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5 text-teal-900 shrink-0" />
  );
};

interface ShpbSeriesViewProps {
  tahun: number;
  yearDatasets: Record<number, ShpbMonthDataset>;
  adjustmentsByPeriod: Record<string, Record<string, ShpbRowAdjustment>>;
  tolerance: number;
  extremePct: number;
  geomeanMode: KalbarGeomeanMode;
  onGoToUpload: () => void;
}

function getHeatmapClass(dir: string): string {
  if (dir === 'NAIK') return 'bg-rose-100 text-rose-900 border-rose-300';
  if (dir === 'TURUN') return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  if (dir === 'STABIL') return 'bg-sky-100 text-sky-950 border-sky-300';
  return 'bg-slate-100 text-slate-500 border-slate-200';
}

export const ShpbSeriesView: React.FC<ShpbSeriesViewProps> = ({
  tahun,
  yearDatasets,
  adjustmentsByPeriod,
  tolerance,
  extremePct,
  onGoToUpload,
}) => {
  const [scope, setScope] = useState<'6100' | 'REGENCY'>('6100');
  const [selectedKab, setSelectedKab] = useState('6171');
  const [useAdjusted, setUseAdjusted] = useState(true);
  const [onlyHpb, setOnlyHpb] = useState(false);
  const [patternFilter, setPatternFilter] = useState<PatternFilter>('ALL');
  const [cellMode, setCellMode] = useState<'NUMBER' | 'DIR'>('NUMBER');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKom, setSelectedKom] = useState<string>('');

  // Column sorting state for main series table
  const [sortKey, setSortKey] = useState<SeriesSortKey>('komoditas');
  const [sortAsc, setSortAsc] = useState(true);

  // Column sorting state for mini-heatmap 14 kab/kota
  const [miniSortKey, setMiniSortKey] = useState<MiniSortKey>('reg');
  const [miniSortAsc, setMiniSortAsc] = useState(true);

  const hasAnyMonth = Object.keys(yearDatasets).length > 0;
  const activeRegionCode = scope === '6100' ? '6100' : selectedKab;
  const activeRegionName =
    REGIONS_BY_CODE[activeRegionCode]?.name ?? 'Kalimantan Barat';

  const seriesList = useMemo(
    () =>
      buildShpbSeries(yearDatasets, adjustmentsByPeriod, {
        regionCode: activeRegionCode,
        useAdjusted,
        tolerance,
        extremePct,
        geomeanMode: 'OBSERVATION',
      }),
    [yearDatasets, adjustmentsByPeriod, activeRegionCode, useAdjusted, tolerance, extremePct]
  );

  const toggleSort = (key: SeriesSortKey) => {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(key === 'komoditas' || key === 'pattern');
    }
  };

  const toggleMiniSort = (key: MiniSortKey) => {
    if (miniSortKey === key) setMiniSortAsc((p) => !p);
    else {
      setMiniSortKey(key);
      setMiniSortAsc(key === 'reg');
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = seriesList.filter((s) => {
      if (onlyHpb && !s.isHpbHarmonisasi) return false;
      if (patternFilter !== 'ALL' && s.pattern !== patternFilter) return false;
      if (q) {
        if (
          !s.komoditas.toLowerCase().includes(q) &&
          !s.kodeKom.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });

    const compareNum = (a: number | null, b: number | null) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return sortAsc ? a - b : b - a;
    };

    return [...list].sort((a, b) => {
      if (sortKey === 'komoditas') {
        const cmp = a.komoditas.localeCompare(b.komoditas);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'stabilCount') {
        const cmp = a.stabilCount - b.stabilCount;
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'ytd') return compareNum(a.ytdChainedIndex, b.ytdChainedIndex);
      if (sortKey === 'stdDev') return compareNum(a.stdDevRh, b.stdDevRh);
      if (sortKey === 'pattern') {
        const cmp = a.pattern.localeCompare(b.pattern);
        return sortAsc ? cmp : -cmp;
      }
      const mIdx = Number(sortKey.slice(1)) - 1;
      return compareNum(a.months[mIdx]?.rh ?? null, b.months[mIdx]?.rh ?? null);
    });
  }, [seriesList, onlyHpb, patternFilter, searchQuery, sortKey, sortAsc]);

  const focusedSummary = useMemo(() => {
    if (filtered.length === 0) return null;
    if (selectedKom) {
      const found = seriesList.find((s) => s.kodeKom === selectedKom);
      if (found) return found;
    }
    return filtered[0];
  }, [filtered, seriesList, selectedKom]);

  // Mini heatmap 14 Kab/Kota x 12 Bulan untuk komoditas terpilih (sortable)
  const regionMiniHeatmap = useMemo(() => {
    if (!focusedSummary) return [];
    const targetKom = focusedSummary.kodeKom;

    const list = REGENCY_REGIONS.map((reg) => {
      const regSeries = buildShpbSeries(yearDatasets, adjustmentsByPeriod, {
        regionCode: reg.code,
        useAdjusted,
        tolerance,
        extremePct,
        geomeanMode: 'OBSERVATION',
      });
      const entry = regSeries.find((s) => s.kodeKom === targetKom);
      return {
        reg,
        months: entry?.months ?? [],
        ytd: entry?.ytdChainedIndex ?? null,
      };
    });

    const compareNum = (a: number | null, b: number | null) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return miniSortAsc ? a - b : b - a;
    };

    return [...list].sort((a, b) => {
      if (miniSortKey === 'reg') {
        const cmp = a.reg.code.localeCompare(b.reg.code);
        return miniSortAsc ? cmp : -cmp;
      }
      if (miniSortKey === 'ytd') return compareNum(a.ytd, b.ytd);
      const mIdx = Number(miniSortKey.slice(1)) - 1;
      return compareNum(a.months[mIdx]?.rh ?? null, b.months[mIdx]?.rh ?? null);
    });
  }, [focusedSummary, yearDatasets, adjustmentsByPeriod, useAdjusted, tolerance, extremePct, miniSortKey, miniSortAsc]);

  if (!hasAnyMonth) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Belum ada data Series SHPB tahun {tahun}
          </h2>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            Unggah Data SHPB
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Analisis RH SHPB · {activeRegionName} ({activeRegionCode}) · Tahun {tahun}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Series & Stabilitas Jan–Des
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportShpbSeriesAllRegionsExcel(yearDatasets, adjustmentsByPeriod, tahun, {
                useAdjusted,
                onlyHpb,
                tolerance,
                extremePct,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
            title="Unduh 1 workbook Excel berisi sheet Semua Wilayah, 6100 Kalbar, dan seluruh 14 kab/kota"
          >
            <Download className="h-4 w-4" />
            Export Excel Semua Wilayah
          </button>
          <button
            type="button"
            onClick={() => exportShpbSeriesExcel(filtered, tahun, activeRegionName)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Wilayah Aktif
          </button>
          <button
            type="button"
            onClick={() =>
              exportShpbSeriesPdf(
                filtered,
                tahun,
                activeRegionName,
                useAdjusted,
                tolerance
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Seamless Filters */}
      <div className="space-y-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setScope('6100')}
              className={`rounded px-3 py-1.5 text-xs font-bold cursor-pointer ${
                scope === '6100' ? 'bg-teal-800 text-white' : 'text-slate-800 hover:bg-white'
              }`}
            >
              Level Kalbar (6100)
            </button>
            <button
              type="button"
              onClick={() => setScope('REGENCY')}
              className={`rounded px-3 py-1.5 text-xs font-bold cursor-pointer ${
                scope === 'REGENCY' ? 'bg-teal-800 text-white' : 'text-slate-800 hover:bg-white'
              }`}
            >
              Level Kab/Kota
            </button>
          </div>

          {scope === 'REGENCY' && (
            <select
              value={selectedKab}
              onChange={(e) => setSelectedKab(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950"
            >
              {REGENCY_REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={useAdjusted ? 'ADJ' : 'ORIG'}
            onChange={(e) => setUseAdjusted(e.target.value === 'ADJ')}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950"
          >
            <option value="ADJ">Sumber: Data Adjusted</option>
            <option value="ORIG">Sumber: Data Asli File</option>
          </select>

          <select
            value={patternFilter}
            onChange={(e) => setPatternFilter(e.target.value as PatternFilter)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950"
          >
            <option value="ALL">Semua Pola</option>
            <option value="STABIL_KONSISTEN">Stabil Konsisten</option>
            <option value="CENDERUNG_STABIL">Cenderung Stabil</option>
            <option value="TREN_NAIK">Tren Naik</option>
            <option value="TREN_TURUN">Tren Turun</option>
            <option value="FLUKTUATIF">Fluktuatif</option>
            <option value="DATA_BELUM_LENGKAP">Belum Lengkap</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyHpb((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
              onlyHpb
                ? 'border-teal-800 bg-teal-800 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            Hanya HPB
          </button>

          <div className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-0.5 ml-auto">
            <button
              type="button"
              onClick={() => setCellMode('NUMBER')}
              className={`rounded px-3 py-1 text-xs font-bold cursor-pointer ${
                cellMode === 'NUMBER' ? 'bg-teal-800 text-white' : 'text-slate-800 hover:bg-white'
              }`}
            >
              Angka
            </button>
            <button
              type="button"
              onClick={() => setCellMode('DIR')}
              className={`rounded px-3 py-1 text-xs font-bold cursor-pointer ${
                cellMode === 'DIR' ? 'bg-teal-800 text-white' : 'text-slate-800 hover:bg-white'
              }`}
            >
              Arah
            </button>
          </div>
        </div>

        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode / komoditas..."
            className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
          />
        </div>
      </div>

      {/* Heatmap Series 12 Bulan — Seamless Full-Window & Sortable */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <h2 className="text-base font-bold text-slate-950">
            Heatmap Series 12 Bulan ({filtered.length} komoditas)
          </h2>
          <span className="text-xs font-medium text-slate-700">
            Klik header kolom untuk sort · klik baris untuk grafik & sebaran 14 kab/kota
          </span>
        </div>

        <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <thead className="bg-slate-100">
              <tr>
                <th className="sticky left-0 z-20 border-b border-r border-slate-300 bg-slate-100 px-2.5 py-3 text-left font-bold uppercase text-slate-900 w-[195px] min-w-[195px] max-w-[195px]">
                  <button
                    type="button"
                    onClick={() => toggleSort('komoditas')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                  >
                    Komoditas
                    <SortIndicator active={sortKey === 'komoditas'} asc={sortAsc} />
                  </button>
                </th>
                {MONTH_SHORT_ID.map((m, idx) => {
                  const key: SeriesSortKey = `m${idx + 1}`;
                  return (
                    <th key={m} className="border-b border-slate-300 px-1 py-3 text-center font-bold text-slate-900 min-w-[52px]">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                      >
                        {m}
                        <SortIndicator active={sortKey === key} asc={sortAsc} />
                      </button>
                    </th>
                  );
                })}
                <th className="border-b border-slate-300 px-2 py-3 text-center font-bold uppercase text-slate-900 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('stabilCount')}
                    className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                  >
                    N/S/T
                    <SortIndicator active={sortKey === 'stabilCount'} asc={sortAsc} />
                  </button>
                </th>
                <th className="border-b border-slate-300 px-2 py-3 text-center font-bold uppercase text-slate-900 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('ytd')}
                    className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                  >
                    YTD
                    <SortIndicator active={sortKey === 'ytd'} asc={sortAsc} />
                  </button>
                </th>
                <th className="border-b border-slate-300 px-2 py-3 text-center font-bold uppercase text-slate-900 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('stdDev')}
                    className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                  >
                    SD
                    <SortIndicator active={sortKey === 'stdDev'} asc={sortAsc} />
                  </button>
                </th>
                <th className="border-b border-slate-300 px-2.5 py-3 text-left font-bold uppercase text-slate-900 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('pattern')}
                    className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                  >
                    Pola
                    <SortIndicator active={sortKey === 'pattern'} asc={sortAsc} />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const isSelected = focusedSummary?.kodeKom === s.kodeKom;
                return (
                  <tr
                    key={s.kodeKom}
                    onClick={() => setSelectedKom(s.kodeKom)}
                    className={`group cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <td
                      className={`sticky left-0 z-10 border-b border-r border-slate-300 px-2.5 py-2 w-[195px] min-w-[195px] max-w-[195px] ${
                        isSelected ? 'bg-teal-100/80' : 'bg-white group-hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[13px] font-bold text-slate-950 truncate max-w-[175px]" title={s.komoditas}>
                        {s.komoditas}
                      </div>
                      <div className="font-mono text-[11px] font-semibold text-slate-700">{s.kodeKom}</div>
                    </td>

                    {s.months.map((pt) => (
                      <td key={pt.bulan} className="border-b border-slate-200 p-0.5 text-center">
                        <div
                          title={`${s.komoditas} · ${MONTH_NAMES_ID[pt.bulan - 1]} ${tahun}\nRH: ${formatRh(
                            pt.rh
                          )}\nPrev: ${formatRupiah(pt.geomeanPrev)} | Curr: ${formatRupiah(
                            pt.geomeanCurr
                          )}\nObs: ${pt.pairCount}${pt.hasAdjusted ? ' (Adjusted)' : ''}`}
                          className={`relative rounded border px-1 py-1.5 font-mono text-[11px] font-bold tabular-nums ${getHeatmapClass(
                            pt.direction
                          )}`}
                        >
                          {pt.rh === null
                            ? '—'
                            : cellMode === 'NUMBER'
                            ? pt.rh.toFixed(1)
                            : pt.direction === 'NAIK'
                            ? 'Naik'
                            : pt.direction === 'TURUN'
                            ? 'Turun'
                            : 'Stabil'}
                          {pt.hasAdjusted && (
                            <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-violet-700" />
                          )}
                        </div>
                      </td>
                    ))}

                    <td className="border-b border-slate-200 px-2 py-2 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-rose-800 font-bold">{s.naikCount}</span>
                      <span className="text-slate-500">/</span>
                      <span className="text-sky-900 font-bold">{s.stabilCount}</span>
                      <span className="text-slate-500">/</span>
                      <span className="text-emerald-800 font-bold">{s.turunCount}</span>
                    </td>
                    <td className="border-b border-slate-200 px-2 py-2 text-center font-mono text-xs font-bold text-slate-950 tabular-nums whitespace-nowrap">
                      {s.ytdChainedIndex !== null ? s.ytdChainedIndex.toFixed(2) : '—'}
                    </td>
                    <td className="border-b border-slate-200 px-2 py-2 text-center font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {s.stdDevRh !== null ? s.stdDevRh.toFixed(2) : '—'}
                    </td>
                    <td className="border-b border-slate-200 px-2.5 py-2 whitespace-nowrap">
                      <ShpbStabilityBadge pattern={s.pattern} isAllStabil={s.isAllStabil} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Focused Commodity Chart + Mini Heatmap 14 Kab/Kota */}
      {focusedSummary && (
        <div className="space-y-5 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Grafik & Sebaran 14 Kab/Kota · {activeRegionName}
              </p>
              <h2 className="text-lg font-bold text-slate-950">
                {focusedSummary.komoditas}{' '}
                <span className="font-mono text-sm font-semibold text-slate-700">
                  ({focusedSummary.kodeKom})
                </span>
              </h2>
            </div>
            <ShpbStabilityBadge
              pattern={focusedSummary.pattern}
              isAllStabil={focusedSummary.isAllStabil}
            />
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={focusedSummary.months.map((m) => ({
                  bulan: MONTH_SHORT_ID[m.bulan - 1],
                  rh: m.rh !== null ? Number(m.rh.toFixed(2)) : null,
                }))}
                margin={{ top: 10, right: 20, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <ReferenceArea y1={90} y2={110} fill="#ccfbf1" fillOpacity={0.35} />
                <ReferenceLine y={110} stroke="#be123c" strokeDasharray="4 4" />
                <ReferenceLine y={100} stroke="#0f172a" strokeDasharray="4 4" />
                <ReferenceLine y={90} stroke="#047857" strokeDasharray="4 4" />
                <XAxis dataKey="bulan" tick={{ fontSize: 13, fill: '#0f172a', fontWeight: 600 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 600 }} />
                <Tooltip
                  formatter={(v: unknown) => [typeof v === 'number' ? v.toFixed(2) : '—', 'RH']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #94a3b8', fontSize: 13, color: '#0f172a' }}
                />
                <Line
                  type="monotone"
                  dataKey="rh"
                  stroke="#0f766e"
                  strokeWidth={2.6}
                  dot={{ r: 4, fill: '#ffffff', strokeWidth: 2.5 }}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Mini-Heatmap 14 Kab/Kota x 12 Bulan (Sortable) */}
          <div className="pt-2">
            <h3 className="text-base font-bold text-slate-950 mb-2.5">
              Mini-Heatmap 14 Kab/Kota × 12 Bulan ({focusedSummary.komoditas})
            </h3>
            <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
              <table className="w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="sticky left-0 z-10 border-b border-r border-slate-300 bg-slate-100 px-3 py-2.5 text-left font-bold uppercase text-slate-900 min-w-[165px]">
                      <button
                        type="button"
                        onClick={() => toggleMiniSort('reg')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                      >
                        Kab/Kota
                        <SortIndicator active={miniSortKey === 'reg'} asc={miniSortAsc} />
                      </button>
                    </th>
                    {MONTH_SHORT_ID.map((m, idx) => {
                      const key: MiniSortKey = `m${idx + 1}`;
                      return (
                        <th key={m} className="border-b border-slate-300 px-1 py-2.5 text-center font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => toggleMiniSort(key)}
                            className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                          >
                            {m}
                            <SortIndicator active={miniSortKey === key} asc={miniSortAsc} />
                          </button>
                        </th>
                      );
                    })}
                    <th className="border-b border-slate-300 px-2.5 py-2.5 text-center font-bold uppercase text-slate-900">
                      <button
                        type="button"
                        onClick={() => toggleMiniSort('ytd')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                      >
                        YTD
                        <SortIndicator active={miniSortKey === 'ytd'} asc={miniSortAsc} />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {regionMiniHeatmap.map(({ reg, months, ytd }) => (
                    <tr key={reg.code} className="group bg-white hover:bg-slate-50">
                      <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white group-hover:bg-slate-50 px-3 py-2 font-bold text-slate-950 whitespace-nowrap">
                        <span className="font-mono text-xs font-semibold text-slate-700 mr-1.5">
                          {reg.code}
                        </span>
                        {reg.shortName}
                      </td>
                      {months.map((pt) => (
                        <td key={pt.bulan} className="border-b border-slate-200 p-0.5 text-center">
                          <div
                            className={`rounded border px-1 py-1 font-mono text-[11px] font-bold tabular-nums ${getHeatmapClass(
                              pt.direction
                            )}`}
                          >
                            {pt.rh !== null ? pt.rh.toFixed(1) : '—'}
                          </div>
                        </td>
                      ))}
                      <td className="border-b border-slate-200 px-2.5 py-2 text-center font-mono text-xs font-bold text-slate-950 tabular-nums">
                        {ytd !== null ? ytd.toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
