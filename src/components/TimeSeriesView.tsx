import React, { useMemo, useState } from 'react';
import { Award, Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
import {
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  PeriodDataset,
  PriceDirection,
  SURVEY_LEVELS,
  SURVEY_LEVEL_LABELS,
  StabilityPattern,
  SurveyLevel,
} from '../types/price';
import { REGIONS } from '../constants/regions';
import {
  buildHighestStabilityByLevel,
  buildTimeSeriesForLevel,
} from '../utils/analytics';
import { exportHarmonizationSeriesExcel } from '../utils/exportExcel';
import { exportHarmonizationSeriesPdf } from '../utils/exportPdf';
import { StabilityBadge } from './StatusBadges';

type PatternFilter =
  | 'ALL'
  | 'STABIL_KONSISTEN'
  | 'TREN_NAIK'
  | 'TREN_TURUN'
  | 'FLUKTUATIF';

const PATTERN_CHIPS: Array<{ id: PatternFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'STABIL_KONSISTEN', label: 'Stabil Terus' },
  { id: 'TREN_NAIK', label: 'Cenderung Naik' },
  { id: 'TREN_TURUN', label: 'Cenderung Turun' },
  { id: 'FLUKTUATIF', label: 'Fluktuatif' },
];

interface TimeSeriesViewProps {
  year: number;
  monthlyDatasets: Record<number, PeriodDataset>;
  commodityNameMap: Record<number, string>;
  hasAnyData: boolean;
  selectedCommodityId: number;
  selectedRegionCode: string;
  onChangeCommodityId: (id: number) => void;
  onChangeRegionCode: (code: string) => void;
  onGoToUpload: () => void;
}

const DirectionTextCell: React.FC<{
  direction: PriceDirection | null;
  tooltip: string;
}> = ({ direction, tooltip }) => {
  if (!direction) {
    return (
      <span
        title={tooltip}
        className="inline-flex min-w-[54px] items-center justify-center rounded bg-slate-100 px-1.5 py-1 text-xs font-semibold text-slate-500 border border-dashed border-slate-300 whitespace-nowrap"
      >
        —
      </span>
    );
  }

  if (direction === 'NAIK') {
    return (
      <span
        title={tooltip}
        className="inline-flex min-w-[54px] items-center justify-center rounded bg-rose-100 px-1.5 py-1 text-xs font-bold text-rose-900 border border-rose-300 whitespace-nowrap"
      >
        Naik
      </span>
    );
  }

  if (direction === 'TURUN') {
    return (
      <span
        title={tooltip}
        className="inline-flex min-w-[54px] items-center justify-center rounded bg-emerald-100 px-1.5 py-1 text-xs font-bold text-emerald-900 border border-emerald-300 whitespace-nowrap"
      >
        Turun
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      className="inline-flex min-w-[54px] items-center justify-center rounded bg-sky-100 px-1.5 py-1 text-xs font-bold text-sky-950 border border-sky-300 whitespace-nowrap"
    >
      Stabil
    </span>
  );
};

export const TimeSeriesView: React.FC<TimeSeriesViewProps> = ({
  year,
  monthlyDatasets,
  commodityNameMap,
  hasAnyData,
  selectedRegionCode,
  onChangeRegionCode,
  onGoToUpload,
}) => {
  const [selectedLevel, setSelectedLevel] = useState<SurveyLevel>('HK');
  const [patternFilter, setPatternFilter] = useState<PatternFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Peringkat kab/kota dengan stabilitas tertinggi untuk setiap level harga
  const highestStabilityByLevel = useMemo(
    () => buildHighestStabilityByLevel(monthlyDatasets, commodityNameMap),
    [monthlyDatasets, commodityNameMap]
  );

  const activeLevelRanking = useMemo(() => {
    return (
      highestStabilityByLevel.find((entry) => entry.level === selectedLevel)?.ranking ?? []
    );
  }, [highestStabilityByLevel, selectedLevel]);

  const seriesList = useMemo(
    () =>
      buildTimeSeriesForLevel(
        monthlyDatasets,
        selectedRegionCode,
        selectedLevel,
        commodityNameMap
      ),
    [monthlyDatasets, selectedRegionCode, selectedLevel, commodityNameMap]
  );

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seriesList.filter((item) => {
      if (patternFilter === 'STABIL_KONSISTEN') {
        if (
          item.pattern !== 'STABIL_KONSISTEN' &&
          item.pattern !== 'CENDERUNG_STABIL'
        )
          return false;
      } else if (patternFilter !== 'ALL') {
        if (item.pattern !== (patternFilter as StabilityPattern)) return false;
      }

      if (q) {
        if (
          !item.commodityName.toLowerCase().includes(q) &&
          !String(item.commodityId).includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [seriesList, patternFilter, searchQuery]);

  if (!hasAnyData) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Belum ada data seri waktu Jan–Des
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Unggah beberapa file bulanan atau muat data simulasi untuk melihat matriks stabilitas dan urutan kab/kota paling stabil.
          </p>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            Unggah File Excel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Monitoring Stabilitas Tahun {year}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Matriks arah harga bulanan & urutan kab/kota dengan stabilitas tertinggi
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Time-Series Januari–Desember
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredSeries.length === 0}
            onClick={() =>
              exportHarmonizationSeriesExcel(
                filteredSeries,
                year,
                selectedLevel,
                REGIONS.find((r) => r.code === selectedRegionCode)?.name ?? selectedRegionCode
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={filteredSeries.length === 0}
            onClick={() =>
              exportHarmonizationSeriesPdf(
                filteredSeries,
                year,
                selectedLevel,
                REGIONS.find((r) => r.code === selectedRegionCode)?.name ?? selectedRegionCode
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Seamless Filter Bar */}
      <div className="space-y-3 border-b border-slate-200 pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 p-1 self-start">
            {SURVEY_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setSelectedLevel(lvl)}
                className={`rounded px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedLevel === lvl
                    ? 'bg-teal-800 text-white'
                    : 'text-slate-800 hover:bg-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <select
              value={selectedRegionCode}
              onChange={(e) => onChangeRegionCode(e.target.value)}
              aria-label="Pilih wilayah"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950 min-w-[230px] focus:border-teal-700"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari komoditas..."
                className="w-full sm:w-56 rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
              />
            </div>
          </div>
        </div>

        {/* Pattern Filter */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {PATTERN_CHIPS.map((chip) => {
            const active = patternFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setPatternFilter(chip.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-teal-800 text-white border-teal-800'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Urutan Kab/Kota dengan Stabilitas Tertinggi (Level Aktif) */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-teal-800" />
            <h2 className="text-base font-bold text-slate-950">
              Urutan Kab/Kota dengan Stabilitas Tertinggi — {selectedLevel} (
              {SURVEY_LEVEL_LABELS[selectedLevel].full})
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-700">
            Klik wilayah untuk menampilkan matriks stabilitasnya di bawah
          </span>
        </div>

        {activeLevelRanking.length === 0 ? (
          <div className="border-y border-slate-200 p-8 text-center text-sm font-medium text-slate-600">
            Belum ada data stabilitas kab/kota untuk level {selectedLevel}.
          </div>
        ) : (
          <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100">
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase text-slate-900 w-20">
                    Peringkat
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-bold uppercase text-slate-900">
                    Kabupaten / Kota
                  </th>
                  <th className="px-3 py-2.5 text-left text-xs font-bold uppercase text-slate-900 min-w-[200px]">
                    Tingkat Stabilitas
                  </th>
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase text-rose-900 whitespace-nowrap">
                    Naik
                  </th>
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase text-sky-950 whitespace-nowrap">
                    Stabil
                  </th>
                  <th className="px-3 py-2.5 text-center text-xs font-bold uppercase text-emerald-900 whitespace-nowrap">
                    Turun
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeLevelRanking.map((item, idx) => {
                  const isSelected = selectedRegionCode === item.regionCode;
                  return (
                    <tr
                      key={item.regionCode}
                      onClick={() => onChangeRegionCode(item.regionCode)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-teal-50' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center font-mono font-bold tabular-nums text-slate-900">
                        #{idx + 1}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-950 whitespace-nowrap">
                        <span className={isSelected ? 'text-teal-950 font-bold' : ''}>
                          {item.regionName}
                        </span>
                        <span className="ml-2 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                          {item.regionCode}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-teal-700 transition-all"
                              style={{ width: `${Math.min(100, item.stabilPct)}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-950 tabular-nums w-12 text-right">
                            {item.stabilPct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-rose-800 tabular-nums">
                        {item.naikCount}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-sky-900 tabular-nums">
                        {item.stabilCount}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-emerald-800 tabular-nums">
                        {item.turunCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Main Stability Matrix: 39 Komoditas x 12 Bulan (Keterangan: Naik, Turun, Stabil) */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-950">
              Matriks Stabilitas Komoditas ({selectedLevel} ·{' '}
              {REGIONS.find((r) => r.code === selectedRegionCode)?.name})
            </h2>
            <p className="text-sm text-slate-700">
              Keterangan per bulan: Naik, Stabil, dan Turun
            </p>
          </div>
        </div>

        <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
          <table className="w-full border-collapse text-[13px]">
            <thead className="bg-slate-100 border-b border-slate-300">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-bold uppercase text-slate-900 border-r border-slate-300">
                  Komoditas
                </th>
                {MONTH_SHORT_ID.map((m) => (
                  <th
                    key={m}
                    className="px-1 py-3 text-center text-xs font-bold text-slate-900"
                  >
                    {m}
                  </th>
                ))}
                <th className="px-2.5 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                  N / S / T
                </th>
                <th className="px-2.5 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                  Streak
                </th>
                <th className="px-3 py-3 text-left text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                  Pola Stabilitas
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSeries.length === 0 ? (
                <tr>
                  <td colSpan={16} className="px-4 py-12 text-center text-sm font-medium text-slate-600">
                    Tidak ada komoditas yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredSeries.map((item) => (
                  <tr
                    key={item.commodityId}
                    className="bg-white hover:bg-slate-50 transition-colors"
                  >
                    <td className="px-3 py-2.5 border-r border-slate-200">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-600 tabular-nums w-6 shrink-0">
                          {item.commodityId}
                        </span>
                        <span
                          className="text-[13px] font-bold text-slate-950 truncate max-w-[210px]"
                          title={item.commodityName}
                        >
                          {item.commodityName}
                        </span>
                      </div>
                    </td>

                    {item.months.map((cell) => (
                      <td key={cell.month} className="px-1 py-2 text-center">
                        <DirectionTextCell
                          direction={cell.direction}
                          tooltip={`${item.commodityName} · ${MONTH_NAMES_ID[cell.month - 1]} ${year} (${selectedLevel}): ${
                            cell.direction ?? 'Tidak ada data'
                          }${cell.note ? ` — ${cell.note}` : ''}`}
                        />
                      </td>
                    ))}

                    <td className="px-2.5 py-2 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-rose-800 font-bold">{item.naikCount}</span>
                      <span className="text-slate-500">/</span>
                      <span className="text-sky-900 font-bold">{item.stabilCount}</span>
                      <span className="text-slate-500">/</span>
                      <span className="text-emerald-800 font-bold">{item.turunCount}</span>
                    </td>

                    <td className="px-2.5 py-2 text-center font-mono text-xs font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {item.longestStabilStreak} bln
                    </td>

                    <td className="px-3 py-2 whitespace-nowrap">
                      <StabilityBadge
                        pattern={item.pattern}
                        isAllStabil={item.isAllStabil}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
