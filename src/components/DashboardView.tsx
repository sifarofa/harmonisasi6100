import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  HarmonizationRow,
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  PeriodDataset,
  SURVEY_LEVELS,
  SurveyLevel,
} from '../types/price';
import { buildHarmonizationRows, getPeriodKPIs } from '../utils/analytics';
import { exportAnnualRecapExcel } from '../utils/exportExcel';
import { exportHarmonizationDashboardPdf } from '../utils/exportPdf';
import { DirectionPill } from './StatusBadges';

interface DashboardViewProps {
  year: number;
  activeMonth: number;
  activeDataset: PeriodDataset | null;
  monthlyDatasets: Record<number, PeriodDataset>;
  commodityNameMap: Record<number, string>;
  hasAnyData: boolean;
  onLoadDemo: () => void;
  onGoToUpload: () => void;
  onInspectConflict: (row: HarmonizationRow) => void;
  onGoToMatrix: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  year,
  activeMonth,
  activeDataset,
  monthlyDatasets,
  commodityNameMap,
  hasAnyData,
  onLoadDemo,
  onGoToUpload,
  onInspectConflict,
  onGoToMatrix,
}) => {
  const [trendLevel, setTrendLevel] = useState<SurveyLevel>('HK');

  const kpis = useMemo(
    () => getPeriodKPIs(activeDataset, monthlyDatasets, commodityNameMap),
    [activeDataset, monthlyDatasets, commodityNameMap]
  );

  // Ringkasan tren bulanan Kalbar (6100) dari Januari–Desember
  const monthlyTrendData = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const ds = monthlyDatasets[m];
      let Naik = 0;
      let Stabil = 0;
      let Turun = 0;
      if (ds) {
        const rows = buildHarmonizationRows(ds, { regionCode: '6100' });
        for (const r of rows) {
          const d = r.levels[trendLevel].direction;
          if (d === 'NAIK') Naik += 1;
          else if (d === 'STABIL') Stabil += 1;
          else if (d === 'TURUN') Turun += 1;
        }
      }
      return {
        bulan: MONTH_SHORT_ID[idx],
        Naik,
        Stabil,
        Turun,
      };
    });
  }, [monthlyDatasets, trendLevel]);

  if (!hasAnyData) {
    return (
      <div className="mx-auto max-w-3xl py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 border border-teal-100">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <h2 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
            Belum ada data periode yang tersimpan
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
            Unggah rekap Excel harmonisasi harga bulanan (sheet <span className="font-mono text-slate-800">HK, HPB, SHP, HD, HKD</span>) untuk mulai menganalisis keselarasan harga lintas survei di Kalimantan Barat (6100).
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToUpload}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Unggah File Excel
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-teal-700" />
              Muat Data Simulasi Jan–Des 2026
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Kontekstual */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Provinsi Kalimantan Barat (6100)
            <span className="mx-1.5" aria-hidden="true">·</span>
            {MONTH_NAMES_ID[activeMonth - 1]} {year}
            {activeDataset ? (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-slate-900">{activeDataset.weekLabel}</span>
              </>
            ) : null}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Dashboard Ringkasan
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!activeDataset && (
            <p className="text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded-md px-3 py-1.5">
              Data bulan {MONTH_NAMES_ID[activeMonth - 1]} {year} belum diunggah.
            </p>
          )}
          <button
            type="button"
            onClick={() => exportAnnualRecapExcel(Object.values(monthlyDatasets), year)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={!activeDataset}
            onClick={() =>
              exportHarmonizationDashboardPdf(
                year,
                activeMonth,
                [
                  ['Tingkat Keselarasan', `${kpis.harmonizationScore.toFixed(1)}% (${kpis.selarasCount}/${kpis.comparableCount})`],
                  ['Tidak Selaras', String(kpis.tidakSelarasCount)],
                  ['Stabil Konsisten (≥80%)', `${kpis.stableConsistentCount} komoditas`],
                  ['Paling Volatil', kpis.mostVolatile ? `${kpis.mostVolatile.commodityName} (${kpis.mostVolatile.flipCount}× balik arah)` : '-'],
                  ['Cakupan Bulan', `${kpis.monthsCovered}/12 bulan`],
                ],
                kpis.levelDistribution,
                kpis.priorityMisaligned
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* 5 KPI Strip Seamless */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-300 pb-5 sm:grid-cols-2 sm:divide-y-0 sm:gap-6 lg:grid-cols-5 lg:divide-x lg:divide-slate-200">
        <div className="py-2 sm:py-0 lg:pr-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Tingkat Keselarasan</span>
            <ShieldCheck className="h-4 w-4 text-teal-800" />
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
            {activeDataset ? `${kpis.harmonizationScore.toFixed(1)}%` : '—'}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-700 tabular-nums">
            {activeDataset
              ? `${kpis.selarasCount} dari ${kpis.comparableCount} baris selaras`
              : 'Belum ada data bulan ini'}
          </p>
        </div>

        <div className="py-2 sm:py-0 lg:px-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-amber-900">
            <span>Tidak Selaras</span>
            <AlertTriangle className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-amber-900 tabular-nums">
            {activeDataset ? kpis.tidakSelarasCount : '—'}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-700 tabular-nums">
            {activeDataset ? `Pasangan komoditas × wilayah` : 'Menunggu data'}
          </p>
        </div>

        <div className="py-2 sm:py-0 lg:px-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-sky-900">
            <span>Stabil Konsisten</span>
            <CheckCircle2 className="h-4 w-4 text-sky-800" />
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-sky-950 tabular-nums">
            {kpis.stableConsistentCount}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-700">
            Komoditas ≥80% stabil ({year})
          </p>
        </div>

        <div className="py-2 sm:py-0 lg:px-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Paling Volatil</span>
            <TrendingUp className="h-4 w-4 text-rose-700" />
          </div>
          <div className="mt-2 text-base font-bold leading-snug text-slate-950 line-clamp-2 min-h-[2.25rem]">
            {kpis.mostVolatile ? kpis.mostVolatile.commodityName : '—'}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-700 tabular-nums">
            {kpis.mostVolatile
              ? `${kpis.mostVolatile.flipCount}× balik arah tahun ${year}`
              : 'Minimal 2 bulan data'}
          </p>
        </div>

        <div className="py-2 sm:py-0 lg:pl-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-700">
            <span>Cakupan Bulan</span>
            <CalendarCheck2 className="h-4 w-4 text-teal-800" />
          </div>
          <div className="mt-2 text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
            {kpis.monthsCovered}
            <span className="text-lg font-semibold text-slate-600">/12</span>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-700">
            Bulan terunggah tahun {year}
          </p>
        </div>
      </div>

      {/* Main Grid: Horizontal Stacked Bar + Priority Conflict List */}
      <div className="grid grid-cols-1 gap-8 border-b border-slate-300 pb-6 lg:grid-cols-12 items-stretch">
        {/* Stacked Bar Horizontal Distribusi per Level */}
        <div className="lg:col-span-7 flex flex-col lg:border-r lg:border-slate-200 lg:pr-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Distribusi Arah Harga per Level
              </h2>
              <p className="mt-0.5 text-sm text-slate-700">
                Wilayah Kalbar (6100) · {MONTH_NAMES_ID[activeMonth - 1]} {year}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-bold text-slate-800">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-rose-600" />
                Naik
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-sky-600" />
                Stabil
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-emerald-600" />
                Turun
              </span>
            </div>
          </div>

          <div className="mt-5 h-[270px] w-full">
            {activeDataset ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={kpis.levelDistribution}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
                  barSize={28}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 13, fill: '#0f172a', fontWeight: 600 }}
                    axisLine={{ stroke: '#94a3b8' }}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="level"
                    width={52}
                    tick={{ fontSize: 13, fontWeight: 700, fill: '#0f172a' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid #94a3b8',
                      fontSize: 13,
                      color: '#0f172a',
                    }}
                  />
                  <Bar dataKey="Naik" stackId="a" fill="#e11d48" radius={[3, 0, 0, 3]} />
                  <Bar dataKey="Stabil" stackId="a" fill="#0284c7" />
                  <Bar dataKey="Turun" stackId="a" fill="#059669" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center border border-dashed border-slate-300 text-sm font-medium text-slate-600">
                Tidak ada data pada bulan terpilih
              </div>
            )}
          </div>
        </div>

        {/* Prioritas Pengecekan (Tidak Selaras) */}
        <div className="lg:col-span-5 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Prioritas Pengecekan
              </h2>
              <p className="mt-0.5 text-sm text-slate-700">
                Baris Tidak Selaras pada bulan terpilih
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToMatrix}
              className="inline-flex items-center gap-1 text-sm font-bold text-teal-800 hover:text-teal-950 cursor-pointer whitespace-nowrap shrink-0"
            >
              Semua Matriks
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex-1 divide-y divide-slate-200 overflow-y-auto max-h-[270px] pr-1">
            {kpis.priorityMisaligned.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center text-center">
                <CheckCircle2 className="h-7 w-7 text-teal-700 mb-2" />
                <p className="text-sm font-bold text-slate-900">
                  Seluruh data selaras
                </p>
                <p className="mt-0.5 text-sm text-slate-700">
                  Tidak ada perbedaan arah antar level pada bulan ini.
                </p>
              </div>
            ) : (
              kpis.priorityMisaligned.slice(0, 7).map((row) => (
                <button
                  key={`${row.commodityId}:${row.regionCode}`}
                  type="button"
                  onClick={() => onInspectConflict(row)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-100/80 px-2 -mx-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-950">
                      {row.commodityName}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                      {row.regionCode} · {row.regionName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {row.naikCount > 0 && <DirectionPill direction="NAIK" compact />}
                    {row.stabilCount > 0 && row.turunCount === 0 && (
                      <DirectionPill direction="STABIL" compact />
                    )}
                    {row.turunCount > 0 && <DirectionPill direction="TURUN" compact />}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Ringkasan Tren Bulanan Jan–Des Kalbar (6100) */}
      <div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-950">
              Ringkasan Tren Bulanan Jan–Des {year}
            </h2>
            <p className="mt-0.5 text-sm text-slate-700">
              Jumlah komoditas Naik, Stabil, dan Turun untuk wilayah Kalbar (6100)
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 p-1 self-start">
            {SURVEY_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setTrendLevel(lvl)}
                className={`rounded px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  trendLevel === lvl
                    ? 'bg-teal-800 text-white'
                    : 'text-slate-800 hover:bg-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={monthlyTrendData}
              margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" />
              <XAxis
                dataKey="bulan"
                tick={{ fontSize: 13, fill: '#0f172a', fontWeight: 600 }}
                axisLine={{ stroke: '#94a3b8' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 13, fill: '#0f172a', fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{
                  borderRadius: 8,
                  border: '1px solid #94a3b8',
                  fontSize: 13,
                  color: '#0f172a',
                }}
              />
              <Bar dataKey="Naik" fill="#e11d48" radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="Stabil" fill="#0284c7" radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="Turun" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
