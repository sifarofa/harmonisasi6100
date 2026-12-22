import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Minus,
  PencilLine,
  Printer,
  Save,
  Search,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { MONTH_NAMES_ID } from '../../types/price';
import {
  KalbarGeomeanMode,
  ShpbKalbarCommoditySummary,
} from '../../types/shpb';
import { REGENCY_REGIONS } from '../../constants/regions';
import { formatRh, formatRupiah, formatSignedPct } from '../../utils/shpbAnalytics';
import { exportShpbKalbarExcel } from '../../utils/exportExcel';
import { exportShpbKalbarPdf } from '../../utils/exportPdf';
import { makeShpbNoteKey } from '../../services/shpbRepository';
import { ShpbAdjustedBadge, ShpbDirectionPill } from './ShpbBadges';

type QuickFilter =
  | 'ALL'
  | 'NAIK'
  | 'TURUN'
  | 'STABIL'
  | 'EXTREME'
  | 'ADJUSTED'
  | 'HPB';

type SortKey =
  | 'kodeKom'
  | 'komoditas'
  | 'kuesionerLabel'
  | 'validObsCount'
  | 'coveredKabCount'
  | 'effGeomeanPrev'
  | 'effGeomeanCurr'
  | 'effRh'
  | 'changePct';

type KabSortKey =
  | 'kabupaten'
  | 'validRows'
  | 'geomeanPrev'
  | 'geomeanCurr'
  | 'rh'
  | 'deltaPct';

interface ShpbKalbarViewProps {
  periodId: string;
  tahun: number;
  bulan: number;
  hasAnyData: boolean;
  hasActiveMonth: boolean;
  summaries: ShpbKalbarCommoditySummary[];
  tolerance: number;
  extremePct: number;
  geomeanMode: KalbarGeomeanMode;
  expandedKodeKom: string | null;
  notes: Record<string, string>;
  onChangeExpandedKodeKom: (kode: string | null) => void;
  onSaveNote: (kodeKom: string, kodeKab: string, note: string) => Promise<void>;
  onChangeTolerance: (t: number) => void;
  onChangeExtremePct: (p: number) => void;
  onChangeGeomeanMode: (mode: KalbarGeomeanMode) => void;
  onViewRespondents: (kodeKom: string, kodeKab?: string) => void;
  onGoToUpload: () => void;
  onLoadDemo: () => void;
}

const FILTER_CHIPS: Array<{ id: QuickFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'NAIK', label: 'Naik' },
  { id: 'TURUN', label: 'Turun' },
  { id: 'STABIL', label: 'Stabil' },
  { id: 'EXTREME', label: 'Ada Ekstrem' },
  { id: 'ADJUSTED', label: 'Sudah Di-adjust' },
  { id: 'HPB', label: 'Hanya Harmonisasi HPB' },
];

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

export const ShpbKalbarView: React.FC<ShpbKalbarViewProps> = ({
  periodId,
  tahun,
  bulan,
  hasAnyData,
  hasActiveMonth,
  summaries,
  tolerance,
  extremePct,
  expandedKodeKom,
  notes,
  onChangeExpandedKodeKom,
  onSaveNote,
  onChangeTolerance,
  onChangeExtremePct,
  onViewRespondents,
  onGoToUpload,
  onLoadDemo,
}) => {
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('changePct');
  const [sortAsc, setSortAsc] = useState(false);

  // Inline Kab/Kota contributor summary state
  const [kabSortKey, setKabSortKey] = useState<KabSortKey>('deltaPct');
  const [kabSortAsc, setKabSortAsc] = useState(false);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingNoteKey, setSavingNoteKey] = useState<string | null>(null);
  const expandedRowRef = useRef<HTMLTableRowElement | null>(null);

  // Sinkronkan draft catatan saat komoditas dibuka / periode berubah / notes berubah
  useEffect(() => {
    if (!expandedKodeKom) return;
    setDraftNotes((prev) => {
      const next = { ...prev };
      const provKey = makeShpbNoteKey(periodId, expandedKodeKom, '6100');
      next[provKey] = notes[provKey] ?? '';
      for (const reg of REGENCY_REGIONS) {
        const kKey = makeShpbNoteKey(periodId, expandedKodeKom, reg.code);
        next[kKey] = notes[kKey] ?? '';
      }
      return next;
    });
  }, [expandedKodeKom, periodId, notes]);

  // Saat kembali dari Detail Responden, gulir otomatis ke ringkasan komoditas yang sedang dibuka
  useEffect(() => {
    if (!expandedKodeKom) return;
    const t = window.setTimeout(() => {
      expandedRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [expandedKodeKom]);

  const kpis = useMemo(() => {
    let naik = 0;
    let stabil = 0;
    let turun = 0;
    let extremeKom = 0;
    let adjustedRows = 0;
    for (const s of summaries) {
      if (s.direction === 'NAIK') naik += 1;
      else if (s.direction === 'STABIL') stabil += 1;
      else if (s.direction === 'TURUN') turun += 1;
      if (s.extremeCount > 0) extremeKom += 1;
      adjustedRows += s.adjustedRowCount;
    }
    return {
      total: summaries.length,
      naik,
      stabil,
      turun,
      extremeKom,
      adjustedRows,
    };
  }, [summaries]);

  const topMoversData = useMemo(() => {
    const valid = summaries.filter((s) => s.changePct !== null);
    const topUp = [...valid]
      .filter((s) => (s.changePct ?? 0) > tolerance)
      .sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0))
      .slice(0, 10);
    const topDown = [...valid]
      .filter((s) => (s.changePct ?? 0) < -tolerance)
      .sort((a, b) => (a.changePct ?? 0) - (b.changePct ?? 0))
      .slice(0, 10);

    return [...topUp, ...topDown.reverse()].map((s) => ({
      name: s.komoditas.length > 22 ? `${s.komoditas.slice(0, 22)}…` : s.komoditas,
      fullName: s.komoditas,
      delta: Number((s.changePct ?? 0).toFixed(2)),
      rh: s.effRh,
    }));
  }, [summaries, tolerance]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summaries.filter((s) => {
      if (quickFilter === 'NAIK' && s.direction !== 'NAIK') return false;
      if (quickFilter === 'TURUN' && s.direction !== 'TURUN') return false;
      if (quickFilter === 'STABIL' && s.direction !== 'STABIL') return false;
      if (quickFilter === 'EXTREME' && s.extremeCount === 0) return false;
      if (quickFilter === 'ADJUSTED' && s.adjustedRowCount === 0) return false;
      if (quickFilter === 'HPB' && !s.isHpbHarmonisasi) return false;
      if (q) {
        if (
          !s.komoditas.toLowerCase().includes(q) &&
          !s.kodeKom.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });

    const compareNullableNum = (a: number | null, b: number | null) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return sortAsc ? a - b : b - a;
    };

    return [...list].sort((a, b) => {
      if (sortKey === 'kodeKom') {
        const cmp = a.kodeKom.localeCompare(b.kodeKom);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'komoditas') {
        const cmp = a.komoditas.localeCompare(b.komoditas);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'kuesionerLabel') {
        const cmp = a.kuesionerLabel.localeCompare(b.kuesionerLabel);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'validObsCount') {
        const cmp = a.validObsCount - b.validObsCount;
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'coveredKabCount') {
        const cmp = a.coveredKabCount - b.coveredKabCount;
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'effGeomeanPrev') {
        return compareNullableNum(a.effGeomeanPrev, b.effGeomeanPrev);
      }
      if (sortKey === 'effGeomeanCurr') {
        return compareNullableNum(a.effGeomeanCurr, b.effGeomeanCurr);
      }
      if (sortKey === 'changePct') {
        return compareNullableNum(a.changePct, b.changePct);
      }
      return compareNullableNum(a.effRh, b.effRh);
    });
  }, [summaries, quickFilter, searchQuery, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(key === 'komoditas' || key === 'kodeKom' || key === 'kuesionerLabel');
    }
  };

  const toggleKabSort = (key: KabSortKey) => {
    if (kabSortKey === key) setKabSortAsc((p) => !p);
    else {
      setKabSortKey(key);
      setKabSortAsc(key === 'kabupaten');
    }
  };

  const handleToggleExpand = (summary: ShpbKalbarCommoditySummary) => {
    if (expandedKodeKom === summary.kodeKom) {
      onChangeExpandedKodeKom(null);
      return;
    }
    onChangeExpandedKodeKom(summary.kodeKom);
    // Urutkan otomatis agar penyumbang kenaikan / penurunan terbesar langsung tampil di atas
    setKabSortKey('deltaPct');
    setKabSortAsc(summary.direction === 'TURUN');
  };

  const handleSaveRowNote = async (kodeKom: string, kodeKab: string) => {
    const noteKey = makeShpbNoteKey(periodId, kodeKom, kodeKab);
    const val = draftNotes[noteKey] ?? '';
    setSavingNoteKey(noteKey);
    try {
      await onSaveNote(kodeKom, kodeKab, val);
    } finally {
      setSavingNoteKey(null);
    }
  };

  const countNotesForCommodity = (kodeKom: string): number => {
    const prefix = `${periodId}::${kodeKom}::`;
    let count = 0;
    for (const [k, v] of Object.entries(notes)) {
      if (k.startsWith(prefix) && v.trim()) count += 1;
    }
    return count;
  };

  if (!hasAnyData) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-100 text-teal-900 border border-teal-300">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        <h2 className="mt-5 text-xl font-bold tracking-tight text-slate-950">
          Belum ada data SHPB (t50) tersimpan
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-700">
          Unggah file ekspor <span className="font-mono font-semibold text-slate-900">data_t50_*.xlsx</span> atau CSV SHPB untuk mulai menghitung Relatif Harga (RH) dengan rumus Geomean Harga Observasi secara otomatis.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToUpload}
            className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Unggah File SHPB
          </button>
          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-teal-800" />
            Muat Data Simulasi SHPB Jan–Des 2026
          </button>
        </div>
      </div>
    );
  }

  if (!hasActiveMonth) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-500" />
        <h2 className="mt-4 text-lg font-bold text-slate-950">
          Data SHPB bulan {MONTH_NAMES_ID[bulan - 1]} {tahun} belum diunggah
        </h2>
        <p className="mt-1.5 text-sm text-slate-700">
          Pilih bulan lain di bar atas atau unggah file t50 untuk periode ini.
        </p>
        <button
          type="button"
          onClick={onGoToUpload}
          className="mt-5 rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer"
        >
          Unggah Data SHPB
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Export */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Analisis RH SHPB · {MONTH_NAMES_ID[bulan - 1]} {tahun}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Metode: Geomean Harga Observasi (Berjalan ÷ Sebelum × 100)
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            RH Level Kalbar (6100)
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportShpbKalbarExcel(filtered, tahun, bulan)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => exportShpbKalbarPdf(filtered, tahun, bulan, tolerance)}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Seamless 6 KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-300 pb-4 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 lg:divide-x lg:divide-slate-200">
        <div className="py-2 lg:py-0 lg:pr-4">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-700">Total Komoditas</div>
          <div className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
            {kpis.total}
          </div>
        </div>
        <div className="py-2 pl-4 lg:py-0 lg:px-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-rose-900">
            <span>Naik</span>
            <ArrowUpRight className="h-4 w-4" />
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-800 tabular-nums">
            {kpis.naik}
          </div>
        </div>
        <div className="py-2 lg:py-0 lg:px-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-sky-900">
            <span>Stabil</span>
            <Minus className="h-4 w-4" />
          </div>
          <div className="mt-1 text-2xl font-bold text-sky-950 tabular-nums">
            {kpis.stabil}
          </div>
        </div>
        <div className="py-2 pl-4 lg:py-0 lg:px-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-emerald-900">
            <span>Turun</span>
            <ArrowDownRight className="h-4 w-4" />
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
            {kpis.turun}
          </div>
        </div>
        <div className="py-2 lg:py-0 lg:px-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-amber-900">
            <span>Ada Ekstrem</span>
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
            {kpis.extremeKom}
          </div>
          <div className="text-xs font-medium text-slate-700">&gt; ±{extremePct}%</div>
        </div>
        <div className="py-2 pl-4 lg:py-0 lg:pl-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-violet-900">
            <span>Adjusted</span>
            <Wand2 className="h-4 w-4" />
          </div>
          <div className="mt-1 text-2xl font-bold text-violet-900 tabular-nums">
            {kpis.adjustedRows}
          </div>
        </div>
      </div>

      {/* Formula Options Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 text-sm">
        <div className="flex items-center gap-2 text-slate-900">
          <span className="font-bold">Metode Agregasi:</span>
          <span className="rounded border border-teal-300 bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-950">
            Geomean Harga Observasi
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
            <span>Toleransi Stabil:</span>
            <select
              value={tolerance}
              onChange={(e) => onChangeTolerance(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-sm font-bold text-slate-950"
            >
              <option value={0.005}>±0.005 (Default)</option>
              <option value={0}>±0.00</option>
              <option value={0.1}>±0.10</option>
              <option value={0.5}>±0.50</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
            <span>Batas Ekstrem:</span>
            <select
              value={extremePct}
              onChange={(e) => onChangeExtremePct(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-sm font-bold text-slate-950"
            >
              <option value={5}>&gt; ±5%</option>
              <option value={10}>&gt; ±10% (Default)</option>
              <option value={15}>&gt; ±15%</option>
              <option value={20}>&gt; ±20%</option>
            </select>
          </label>
        </div>
      </div>

      {/* Horizontal Bar Chart Top 10 Kenaikan & Penurunan */}
      {topMoversData.length > 0 && (
        <div className="border-b border-slate-300 pb-5">
          <div className="mb-3">
            <h2 className="text-base font-bold text-slate-950">
              Top 10 Kenaikan & Top 10 Penurunan RH (Deviasi dari 100)
            </h2>
            <p className="text-sm text-slate-700">
              Menampilkan persentase perubahan aktif terhadap bulan sebelumnya
            </p>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topMoversData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#cbd5e1" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                  tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 600 }}
                  axisLine={{ stroke: '#94a3b8' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={165}
                  tick={{ fontSize: 12, fill: '#0f172a', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke="#0f172a" />
                <Tooltip
                  formatter={(v: unknown) => [
                    `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%`,
                    'Perubahan RH',
                  ]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.fullName ?? ''
                  }
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #94a3b8',
                    fontSize: 13,
                    color: '#0f172a',
                  }}
                />
                <Bar dataKey="delta" radius={[3, 3, 3, 3]} maxBarSize={18}>
                  {topMoversData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.delta >= 0 ? '#be123c' : '#047857'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setQuickFilter(chip.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                quickFilter === chip.id
                  ? 'border-teal-800 bg-teal-800 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kode / komoditas..."
            className="w-full sm:w-64 rounded-md border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
          />
        </div>
      </div>

      {/* Seamless Full-Window Commodity Table with Inline Kab/Kota Contributor Summary */}
      <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
        <table className="w-full border-collapse text-[13px]">
          <thead className="bg-slate-100 border-b border-slate-300">
            <tr>
              <th className="px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('kodeKom')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Kode
                  <SortIndicator active={sortKey === 'kodeKom'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 border-r border-slate-300">
                <button
                  type="button"
                  onClick={() => toggleSort('komoditas')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Komoditas
                  <SortIndicator active={sortKey === 'komoditas'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('kuesionerLabel')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Kues
                  <SortIndicator active={sortKey === 'kuesionerLabel'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('validObsCount')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Obs
                  <SortIndicator active={sortKey === 'validObsCount'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('coveredKabCount')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Kab
                  <SortIndicator active={sortKey === 'coveredKabCount'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effGeomeanPrev')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Gm. Prev
                  <SortIndicator active={sortKey === 'effGeomeanPrev'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effGeomeanCurr')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Gm. Curr
                  <SortIndicator active={sortKey === 'effGeomeanCurr'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-right text-xs font-bold uppercase text-slate-950 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effRh')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  RH
                  <SortIndicator active={sortKey === 'effRh'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-right text-xs font-bold uppercase text-slate-950 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('changePct')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Δ%
                  <SortIndicator active={sortKey === 'changePct'} asc={sortAsc} />
                </button>
              </th>
              <th className="px-2.5 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                Aksi
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-sm font-medium text-slate-700">
                  Tidak ada komoditas yang cocok dengan filter saat ini.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const isOpen = expandedKodeKom === r.kodeKom;

                // Build kab/kota contributor rows when expanded
                const kabRows = isOpen
                  ? REGENCY_REGIONS.map((reg) => {
                      const cell = r.byRegion[reg.code] ?? null;
                      const rh = cell?.eff.rh ?? null;
                      const deltaPct = rh !== null ? rh - 100 : null;
                      return {
                        reg,
                        cell,
                        rh,
                        deltaPct,
                        geomeanPrev: cell?.eff.geomeanPrev ?? null,
                        geomeanCurr: cell?.eff.geomeanCurr ?? null,
                        direction: cell?.eff.direction ?? 'KOSONG',
                        validRows: cell?.validRows ?? 0,
                        totalRows: cell?.totalRows ?? 0,
                        extremeCount: cell?.extremeCount ?? 0,
                        hasAdjusted: cell?.hasAdjusted ?? false,
                      };
                    })
                  : [];

                const maxAbsDelta = isOpen
                  ? Math.max(
                      1,
                      ...kabRows.map((k) =>
                        k.deltaPct !== null ? Math.abs(k.deltaPct) : 0
                      )
                    )
                  : 1;

                const topRising = isOpen
                  ? [...kabRows]
                      .filter((k) => (k.deltaPct ?? 0) > tolerance)
                      .sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0))
                      .slice(0, 3)
                  : [];

                const topFalling = isOpen
                  ? [...kabRows]
                      .filter((k) => (k.deltaPct ?? 0) < -tolerance)
                      .sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0))
                      .slice(0, 3)
                  : [];

                const sortedKabRows = isOpen
                  ? [...kabRows].sort((a, b) => {
                      const cmpNum = (x: number | null, y: number | null) => {
                        if (x === null && y === null) return 0;
                        if (x === null) return 1;
                        if (y === null) return -1;
                        return kabSortAsc ? x - y : y - x;
                      };
                      if (kabSortKey === 'kabupaten') {
                        const cmp = a.reg.code.localeCompare(b.reg.code);
                        return kabSortAsc ? cmp : -cmp;
                      }
                      if (kabSortKey === 'validRows') {
                        return kabSortAsc
                          ? a.validRows - b.validRows
                          : b.validRows - a.validRows;
                      }
                      if (kabSortKey === 'geomeanPrev') return cmpNum(a.geomeanPrev, b.geomeanPrev);
                      if (kabSortKey === 'geomeanCurr') return cmpNum(a.geomeanCurr, b.geomeanCurr);
                      if (kabSortKey === 'rh') return cmpNum(a.rh, b.rh);
                      return cmpNum(a.deltaPct, b.deltaPct);
                    })
                  : [];

                return (
                  <React.Fragment key={r.kodeKom}>
                    <tr
                      className={`transition-colors ${
                        isOpen ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-2.5 py-2.5 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {r.kodeKom}
                      </td>
                      <td className="px-2.5 py-2.5 border-r border-slate-200 max-w-[260px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="truncate font-bold text-slate-950" title={r.komoditas}>
                            {r.komoditas}
                          </span>
                          {r.isHpbHarmonisasi && (
                            <span className="shrink-0 text-[11px] font-bold text-teal-950 bg-teal-100 border border-teal-300 rounded px-1.5 py-0.5">
                              HPB
                            </span>
                          )}
                          {countNotesForCommodity(r.kodeKom) > 0 && (
                            <span
                              className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded px-1.5 py-0.5 tabular-nums"
                              title={`${countNotesForCommodity(r.kodeKom)} catatan tersimpan`}
                            >
                              <PencilLine className="h-3 w-3" />
                              {countNotesForCommodity(r.kodeKom)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {r.kuesionerLabel}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {r.validObsCount}/{r.totalRowCount}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {r.coveredKabCount}/14
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-medium tabular-nums text-slate-800 whitespace-nowrap">
                        {formatRupiah(r.effGeomeanPrev)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-bold tabular-nums text-slate-950 whitespace-nowrap">
                        {formatRupiah(r.effGeomeanCurr)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="font-bold text-slate-950">
                            {formatRh(r.effRh)}
                          </span>
                          {r.adjustedRowCount > 0 && <ShpbAdjustedBadge />}
                        </div>
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          r.direction === 'NAIK'
                            ? 'text-rose-800'
                            : r.direction === 'TURUN'
                            ? 'text-emerald-800'
                            : r.direction === 'STABIL'
                            ? 'text-sky-900'
                            : 'text-slate-600'
                        }`}
                      >
                        {formatSignedPct(r.changePct)}
                      </td>
                      <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleExpand(r)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            isOpen
                              ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                              : 'border-slate-300 bg-white text-slate-900 hover:border-teal-700 hover:text-teal-900'
                          }`}
                        >
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          {isOpen ? 'Tutup' : 'Ringkasan Kab/Kota'}
                        </button>
                      </td>
                    </tr>

                    {/* Expanded Inline Kab/Kota Contributor Summary */}
                    {isOpen && (() => {
                      const provNoteKey = makeShpbNoteKey(periodId, r.kodeKom, '6100');
                      const provDraft = draftNotes[provNoteKey] ?? '';
                      const provSaved = notes[provNoteKey] ?? '';
                      const provDirty = provDraft.trim() !== provSaved.trim();
                      const provSaving = savingNoteKey === provNoteKey;

                      return (
                      <tr ref={expandedRowRef} className="bg-slate-50">
                        <td colSpan={10} className="px-3 py-4 border-y-2 border-teal-700/40 sm:px-5">
                          <div className="flex flex-col gap-3 border-b border-slate-300 pb-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded border border-teal-300 bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-950">
                                  RINGKASAN LEVEL KAB/KOTA
                                </span>
                                <span className="text-base font-bold text-slate-950">
                                  {r.komoditas}
                                </span>
                                <ShpbDirectionPill direction={r.direction} compact />
                                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                  Kalbar: {formatRh(r.effRh)} ({formatSignedPct(r.changePct)})
                                </span>
                              </div>

                              {/* Contributor Summary Line */}
                              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-slate-800">
                                {topRising.length > 0 && (
                                  <span>
                                    <strong className="text-rose-900">Penyumbang kenaikan terbesar:</strong>{' '}
                                    {topRising
                                      .map((k) => `${k.reg.shortName} (${formatSignedPct(k.deltaPct)})`)
                                      .join(', ')}
                                  </span>
                                )}
                                {topFalling.length > 0 && (
                                  <span>
                                    <strong className="text-emerald-900">Penyumbang penurunan terbesar:</strong>{' '}
                                    {topFalling
                                      .map((k) => `${k.reg.shortName} (${formatSignedPct(k.deltaPct)})`)
                                      .join(', ')}
                                  </span>
                                )}
                                {topRising.length === 0 && topFalling.length === 0 && (
                                  <span className="text-sky-950 font-semibold">
                                    Seluruh kab/kota yang terdata berada pada kondisi stabil.
                                  </span>
                                )}
                              </div>

                              {/* Catatan Komoditas Level Kalbar (6100) */}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                                  <PencilLine className="h-3.5 w-3.5 text-teal-800" />
                                  Catatan Kalbar:
                                </span>
                                <input
                                  type="text"
                                  value={provDraft}
                                  onChange={(e) =>
                                    setDraftNotes((prev) => ({
                                      ...prev,
                                      [provNoteKey]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleSaveRowNote(r.kodeKom, '6100');
                                    }
                                  }}
                                  placeholder="Tulis catatan evaluasi komoditas level Kalbar..."
                                  className="w-full sm:w-96 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
                                />
                                <button
                                  type="button"
                                  disabled={provSaving || (!provDirty && !provDraft.trim() && !provSaved)}
                                  onClick={() => void handleSaveRowNote(r.kodeKom, '6100')}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                    provDirty
                                      ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed'
                                  }`}
                                >
                                  <Save className="h-3.5 w-3.5" />
                                  {provSaving ? '...' : 'Simpan'}
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onViewRespondents(r.kodeKom, '')}
                                className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
                              >
                                <Users className="h-3.5 w-3.5" />
                                Semua Responden
                              </button>
                              <button
                                type="button"
                                onClick={() => onChangeExpandedKodeKom(null)}
                                className="rounded-md p-1.5 text-slate-700 hover:bg-slate-200 hover:text-slate-950 cursor-pointer"
                                aria-label="Tutup ringkasan kab/kota"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* 14 Kab/Kota Sortable Contributor Table */}
                          <div className="matrix-scroll overflow-x-auto mt-3">
                            <table className="w-full border-collapse bg-white border border-slate-300 text-[13px]">
                              <thead className="bg-slate-100 border-b border-slate-300">
                                <tr>
                                  <th className="px-3 py-2 text-left text-xs font-bold uppercase text-slate-900">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('kabupaten')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                                    >
                                      Kabupaten / Kota
                                      <SortIndicator active={kabSortKey === 'kabupaten'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-2.5 py-2 text-center text-xs font-bold uppercase text-slate-900">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('validRows')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                                    >
                                      Obs
                                      <SortIndicator active={kabSortKey === 'validRows'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-2.5 py-2 text-right text-xs font-bold uppercase text-slate-900">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('geomeanPrev')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                                    >
                                      Gm. Prev
                                      <SortIndicator active={kabSortKey === 'geomeanPrev'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-2.5 py-2 text-right text-xs font-bold uppercase text-slate-900">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('geomeanCurr')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                                    >
                                      Gm. Curr
                                      <SortIndicator active={kabSortKey === 'geomeanCurr'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-2.5 py-2 text-right text-xs font-bold uppercase text-slate-950">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('rh')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                                    >
                                      RH
                                      <SortIndicator active={kabSortKey === 'rh'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-2.5 py-2 text-right text-xs font-bold uppercase text-slate-950">
                                    <button
                                      type="button"
                                      onClick={() => toggleKabSort('deltaPct')}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900 ml-auto"
                                    >
                                      Δ%
                                      <SortIndicator active={kabSortKey === 'deltaPct'} asc={kabSortAsc} />
                                    </button>
                                  </th>
                                  <th className="px-3 py-2 text-center text-xs font-bold uppercase text-slate-900 min-w-[140px]">
                                    Kontribusi
                                  </th>
                                  <th className="px-2.5 py-2 text-center text-xs font-bold uppercase text-slate-900">
                                    Arah
                                  </th>
                                  <th className="px-3 py-2 text-left text-xs font-bold uppercase text-slate-900 min-w-[230px]">
                                    <span className="inline-flex items-center gap-1">
                                      <PencilLine className="h-3.5 w-3.5 text-teal-800" />
                                      Catatan
                                    </span>
                                  </th>
                                  <th className="px-2.5 py-2 text-center text-xs font-bold uppercase text-slate-900">
                                    Responden
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {sortedKabRows.map((k) => {
                                  const barPct =
                                    k.deltaPct !== null
                                      ? Math.min(100, (Math.abs(k.deltaPct) / maxAbsDelta) * 100)
                                      : 0;
                                  const isUp = (k.deltaPct ?? 0) > tolerance;
                                  const isDown = (k.deltaPct ?? 0) < -tolerance;

                                  return (
                                    <tr key={k.reg.code} className="bg-white hover:bg-slate-50">
                                      <td className="px-3 py-2 whitespace-nowrap">
                                        <span className="font-mono text-xs font-bold text-slate-600 mr-2 tabular-nums">
                                          {k.reg.code}
                                        </span>
                                        <span className="font-semibold text-slate-950">
                                          {k.reg.name}
                                        </span>
                                        {k.extremeCount > 0 && (
                                          <span
                                            className="inline-flex items-center ml-1.5 align-middle"
                                            title={`${k.extremeCount} responden ekstrem`}
                                          >
                                            <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-2.5 py-2 text-center font-mono text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                                        {k.cell ? `${k.validRows}/${k.totalRows}` : '—'}
                                      </td>
                                      <td className="px-2.5 py-2 text-right font-mono text-slate-800 tabular-nums whitespace-nowrap">
                                        {formatRupiah(k.geomeanPrev)}
                                      </td>
                                      <td className="px-2.5 py-2 text-right font-mono font-semibold text-slate-950 tabular-nums whitespace-nowrap">
                                        {formatRupiah(k.geomeanCurr)}
                                      </td>
                                      <td className="px-2.5 py-2 text-right font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                                        <span className="inline-flex items-center gap-1">
                                          {formatRh(k.rh)}
                                          {k.hasAdjusted && <ShpbAdjustedBadge />}
                                        </span>
                                      </td>
                                      <td
                                        className={`px-2.5 py-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                                          isUp
                                            ? 'text-rose-800'
                                            : isDown
                                            ? 'text-emerald-800'
                                            : k.deltaPct !== null
                                            ? 'text-sky-900'
                                            : 'text-slate-500'
                                        }`}
                                      >
                                        {k.deltaPct !== null ? formatSignedPct(k.deltaPct) : '—'}
                                      </td>
                                      <td className="px-3 py-2">
                                        {k.deltaPct !== null ? (
                                          <div className="flex items-center justify-center">
                                            <div className="relative h-2.5 w-32 rounded-full bg-slate-200 overflow-hidden">
                                              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-500 z-10" />
                                              {isUp && (
                                                <div
                                                  className="absolute top-0 bottom-0 bg-rose-600 rounded-r-full"
                                                  style={{
                                                    left: '50%',
                                                    width: `${barPct / 2}%`,
                                                  }}
                                                />
                                              )}
                                              {isDown && (
                                                <div
                                                  className="absolute top-0 bottom-0 bg-emerald-600 rounded-l-full"
                                                  style={{
                                                    right: '50%',
                                                    width: `${barPct / 2}%`,
                                                  }}
                                                />
                                              )}
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="text-center text-xs text-slate-500">—</div>
                                        )}
                                      </td>
                                      <td className="px-2.5 py-2 text-center">
                                        <ShpbDirectionPill direction={k.direction} compact />
                                      </td>
                                      <td className="px-3 py-2">
                                        {(() => {
                                          const kNoteKey = makeShpbNoteKey(periodId, r.kodeKom, k.reg.code);
                                          const kDraft = draftNotes[kNoteKey] ?? '';
                                          const kSaved = notes[kNoteKey] ?? '';
                                          const kDirty = kDraft.trim() !== kSaved.trim();
                                          const kSaving = savingNoteKey === kNoteKey;
                                          return (
                                            <div className="flex items-center gap-1.5">
                                              <input
                                                type="text"
                                                value={kDraft}
                                                onChange={(e) =>
                                                  setDraftNotes((prev) => ({
                                                    ...prev,
                                                    [kNoteKey]: e.target.value,
                                                  }))
                                                }
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    void handleSaveRowNote(r.kodeKom, k.reg.code);
                                                  }
                                                }}
                                                placeholder="Tulis catatan wilayah..."
                                                className="w-full min-w-[140px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
                                              />
                                              <button
                                                type="button"
                                                disabled={kSaving || (!kDirty && !kDraft.trim() && !kSaved)}
                                                onClick={() => void handleSaveRowNote(r.kodeKom, k.reg.code)}
                                                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                                  kDirty
                                                    ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                                                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed'
                                                }`}
                                              >
                                                <Save className="h-3 w-3" />
                                                {kSaving ? '...' : 'Simpan'}
                                              </button>
                                            </div>
                                          );
                                        })()}
                                      </td>
                                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                                        <button
                                          type="button"
                                          disabled={!k.cell}
                                          onClick={() => onViewRespondents(r.kodeKom, k.reg.code)}
                                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-teal-900 hover:border-teal-700 hover:bg-teal-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                          <Users className="h-3.5 w-3.5" />
                                          Detail
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                      );
                    })()}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
