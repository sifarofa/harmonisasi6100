import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Download,
  FileSpreadsheet,
  PencilLine,
  Printer,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { MONTH_NAMES_ID } from '../../types/price';
import {
  KalbarGeomeanMode,
  ShpbEffectiveRow,
  ShpbRowAdjustment,
} from '../../types/shpb';
import { REGENCY_REGIONS } from '../../constants/regions';
import {
  buildKalbarCommoditySummaries,
  formatRh,
  formatRupiah,
  formatSignedPct,
} from '../../utils/shpbAnalytics';
import { parseShpbPrice } from '../../utils/shpbParser';
import { exportShpbRespondentsExcel } from '../../utils/exportExcel';
import { exportShpbRespondentsPdf } from '../../utils/exportPdf';
import { makeShpbNoteKey } from '../../services/shpbRepository';
import { ShpbDirectionPill } from './ShpbBadges';
import { ConfirmDialog } from '../ConfirmDialog';

type RespQuickFilter =
  | 'ALL'
  | 'EXTREME'
  | 'EXTREME_UP'
  | 'EXTREME_DOWN'
  | 'ADJUSTED'
  | 'ZERO';

type RespSortKey =
  | 'kabupaten'
  | 'responden'
  | 'komoditas'
  | 'kuesioner'
  | 'effPrevM1'
  | 'effPrevM2'
  | 'effCurrM1'
  | 'effCurrM2'
  | 'effRh'
  | 'changePct'
  | 'catatan';

const FILTER_CHIPS: Array<{ id: RespQuickFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'EXTREME', label: 'Ekstrem' },
  { id: 'EXTREME_UP', label: 'Ekstrem Naik' },
  { id: 'EXTREME_DOWN', label: 'Ekstrem Turun' },
  { id: 'ADJUSTED', label: 'Sudah Di-adjust' },
  { id: 'ZERO', label: 'Harga 0/Kosong' },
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

interface ShpbRespondentsViewProps {
  periodId: string;
  tahun: number;
  bulan: number;
  hasActiveMonth: boolean;
  effectiveRows: ShpbEffectiveRow[];
  filterKom: string;
  filterKab: string;
  returnKodeKom?: string | null;
  notes?: Record<string, string>;
  tolerance: number;
  extremePct: number;
  geomeanMode: KalbarGeomeanMode;
  onChangeFilterKom: (kode: string) => void;
  onChangeFilterKab: (kode: string) => void;
  onBackToKalbarSummary?: (kodeKom?: string) => void;
  onSaveNote?: (kodeKom: string, kodeKab: string, note: string) => Promise<void>;
  onUpsertAdjustment: (adj: ShpbRowAdjustment) => Promise<void>;
  onResetRowAdjustment: (rowKey: string) => Promise<void>;
  onResetAllAdjustments: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onGoToUpload: () => void;
}

export const ShpbRespondentsView: React.FC<ShpbRespondentsViewProps> = ({
  periodId,
  tahun,
  bulan,
  hasActiveMonth,
  effectiveRows,
  filterKom,
  filterKab,
  returnKodeKom,
  notes = {},
  tolerance,
  onChangeFilterKom,
  onChangeFilterKab,
  onBackToKalbarSummary,
  onSaveNote,
  onUpsertAdjustment,
  onResetRowAdjustment,
  onResetAllAdjustments,
  onNotify,
  onGoToUpload,
}) => {
  const [filterKues, setFilterKues] = useState<'ALL' | 'V-HPBS.1' | 'V-HPBS.2'>('ALL');
  const [quickFilter, setQuickFilter] = useState<RespQuickFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<RespSortKey>('kabupaten');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  // Synced summary note draft for active commodity + region (6100 or kab/kota)
  const activeNoteScopeKab = filterKab || '6100';
  const activeNoteKey = filterKom ? makeShpbNoteKey(periodId, filterKom, activeNoteScopeKab) : '';
  const savedScopeNote = activeNoteKey ? notes[activeNoteKey] ?? '' : '';
  const [noteDraft, setNoteDraft] = useState(savedScopeNote);
  const [savingScopeNote, setSavingScopeNote] = useState(false);

  useEffect(() => {
    setNoteDraft(savedScopeNote);
  }, [activeNoteKey, savedScopeNote]);

  const handleSaveScopeNote = async () => {
    if (!filterKom || !onSaveNote) return;
    setSavingScopeNote(true);
    try {
      await onSaveNote(filterKom, activeNoteScopeKab, noteDraft);
    } finally {
      setSavingScopeNote(false);
    }
  };

  // Inline edit draft per rowKey
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    prevM1: string;
    prevM2: string;
    currM1: string;
    currM2: string;
    reason: string;
  }>({ prevM1: '', prevM2: '', currM1: '', currM2: '', reason: '' });

  const commodityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of effectiveRows) {
      if (!map.has(r.kodeKom)) map.set(r.kodeKom, r.komoditas);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [effectiveRows]);

  const toggleSort = (key: RespSortKey) => {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(
        key === 'kabupaten' ||
          key === 'responden' ||
          key === 'komoditas' ||
          key === 'kuesioner' ||
          key === 'catatan'
      );
    }
    setPage(1);
  };

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = effectiveRows.filter((r) => {
      if (filterKom && r.kodeKom !== filterKom) return false;
      if (filterKab && r.kodeKab !== filterKab) return false;
      if (filterKues !== 'ALL' && r.kuesioner !== filterKues) return false;
      if (quickFilter === 'EXTREME' && !r.isExtremeEff) return false;
      if (quickFilter === 'EXTREME_UP' && r.extremeKind !== 'NAIK') return false;
      if (quickFilter === 'EXTREME_DOWN' && r.extremeKind !== 'TURUN') return false;
      if (quickFilter === 'ADJUSTED' && !r.hasPriceEdit) return false;
      if (quickFilter === 'ZERO' && !r.isZeroOrEmpty) return false;
      if (q) {
        const hay = `${r.responden} ${r.kodeResp} ${r.komoditas} ${r.kualitas} ${r.catatanM1} ${r.catatanM2} ${r.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const compareNum = (a: number | null, b: number | null) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return sortAsc ? a - b : b - a;
    };

    return [...filtered].sort((a, b) => {
      if (sortKey === 'kabupaten') {
        const cmp = a.kodeKab.localeCompare(b.kodeKab) || a.kabupaten.localeCompare(b.kabupaten);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'responden') {
        const cmp = a.responden.localeCompare(b.responden);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'komoditas') {
        const cmp =
          a.komoditas.localeCompare(b.komoditas) || a.kualitas.localeCompare(b.kualitas);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'kuesioner') {
        const cmp = a.kuesioner.localeCompare(b.kuesioner);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'effPrevM1') return compareNum(a.effPrevM1, b.effPrevM1);
      if (sortKey === 'effPrevM2') return compareNum(a.effPrevM2, b.effPrevM2);
      if (sortKey === 'effCurrM1') return compareNum(a.effCurrM1, b.effCurrM1);
      if (sortKey === 'effCurrM2') return compareNum(a.effCurrM2, b.effCurrM2);
      if (sortKey === 'effRh' || sortKey === 'changePct') {
        return compareNum(a.effRh, b.effRh);
      }
      const textA = [a.reason, a.catatanM1, a.catatanM2].filter(Boolean).join(' ');
      const textB = [b.reason, b.catatanM1, b.catatanM2].filter(Boolean).join(' ');
      const cmp = textA.localeCompare(textB);
      return sortAsc ? cmp : -cmp;
    });
  }, [effectiveRows, filterKom, filterKab, filterKues, quickFilter, searchQuery, sortKey, sortAsc]);

  // Panel kalkulasi live untuk komoditas yang dipilih (Geomean Harga Observasi)
  const liveSummary = useMemo(() => {
    if (!filterKom) return null;
    const allKomRows = effectiveRows.filter((r) => r.kodeKom === filterKom);
    const sums = buildKalbarCommoditySummaries(allKomRows, tolerance, 'OBSERVATION');
    const komSummary = sums[0] ?? null;
    const kabCell = filterKab && komSummary ? komSummary.byRegion[filterKab] ?? null : null;
    return { komSummary, kabCell };
  }, [effectiveRows, filterKom, filterKab, tolerance]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAndSortedRows.slice(start, start + pageSize);
  }, [filteredAndSortedRows, currentPage, pageSize]);

  const startEdit = (row: ShpbEffectiveRow) => {
    setEditingRowKey(row.rowKey);
    setEditDraft({
      prevM1: row.effPrevM1 !== null ? String(row.effPrevM1) : '',
      prevM2: row.effPrevM2 !== null ? String(row.effPrevM2) : '',
      currM1: row.effCurrM1 !== null ? String(row.effCurrM1) : '',
      currM2: row.effCurrM2 !== null ? String(row.effCurrM2) : '',
      reason: row.reason || '',
    });
  };

  const commitEdit = async (row: ShpbEffectiveRow) => {
    const adj: ShpbRowAdjustment = {
      id: `${periodId}::${row.rowKey}`,
      periodId,
      rowKey: row.rowKey,
      excluded: false,
      prevM1: parseShpbPrice(editDraft.prevM1),
      prevM2: row.kuesioner === 'V-HPBS.2' ? parseShpbPrice(editDraft.prevM2) : row.prevM2,
      currM1: parseShpbPrice(editDraft.currM1),
      currM2: row.kuesioner === 'V-HPBS.2' ? parseShpbPrice(editDraft.currM2) : row.currM2,
      reason: editDraft.reason.trim(),
      updatedAt: new Date().toISOString(),
    };
    await onUpsertAdjustment(adj);
    setEditingRowKey(null);
    onNotify('success', `Adjustment harga ${row.responden} disimpan & RH dihitung ulang.`);
  };

  const handleCopyRecap = async () => {
    const adjusted = effectiveRows.filter((r) => r.isAdjusted);
    if (adjusted.length === 0) {
      onNotify('info', 'Belum ada baris yang di-adjust pada bulan ini.');
      return;
    }
    const lines = [
      `Rekap Adjustment RH SHPB — ${MONTH_NAMES_ID[bulan - 1]} ${tahun}`,
      'Kab/Kota\tResponden\tKomoditas\tRH Asli\tRH Aktif\tPerubahan (%)\tAlasan',
      ...adjusted.map((r) =>
        [
          `${r.kodeKab} ${r.kabupaten}`,
          `${r.responden} (${r.kodeResp})`,
          r.komoditas,
          formatRh(r.origRh),
          formatRh(r.effRh),
          r.effRh !== null ? formatSignedPct(r.effRh - 100) : '-',
          r.reason || '-',
        ].join('\t')
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('success', `${adjusted.length} baris rekap adjustment berhasil disalin.`);
    } catch {
      onNotify('error', 'Browser menolak akses clipboard.');
    }
  };

  const adjustedCountThisMonth = useMemo(
    () => effectiveRows.filter((r) => r.isAdjusted).length,
    [effectiveRows]
  );

  if (!hasActiveMonth) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Data SHPB bulan {MONTH_NAMES_ID[bulan - 1]} {tahun} belum tersedia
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
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          {onBackToKalbarSummary && (returnKodeKom || filterKom) && (
            <button
              type="button"
              onClick={() => onBackToKalbarSummary(filterKom || returnKodeKom || undefined)}
              className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-950 hover:bg-teal-100 transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Ringkasan Kab/Kota (RH Kalbar)
            </button>
          )}
          <p className="text-sm font-medium text-slate-700">
            Analisis RH SHPB · {MONTH_NAMES_ID[bulan - 1]} {tahun}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <strong className="text-slate-950">{filteredAndSortedRows.length}</strong> baris tampil ({adjustedCountThisMonth} di-adjust bulan ini)
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Detail Responden & Adjust RH
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyRecap}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Copy className="h-4 w-4" />
            Salin Rekap
          </button>
          <button
            type="button"
            disabled={adjustedCountThisMonth === 0}
            onClick={() => setConfirmResetAll(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3.5 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Semua
          </button>
          <button
            type="button"
            onClick={() => exportShpbRespondentsExcel(filteredAndSortedRows, tahun, bulan)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportShpbRespondentsPdf(
                filteredAndSortedRows.slice(0, 250),
                tahun,
                bulan,
                tolerance,
                `${filterKom ? 'Komoditas Terpilih' : 'Semua'} · ${filterKab || 'Semua Kab/Kota'}`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Live Real-Time Calculation Strip */}
      {liveSummary?.komSummary && (
        <div className="grid grid-cols-1 gap-4 border-b border-slate-300 pb-4 lg:grid-cols-2 lg:divide-x lg:divide-slate-200">
          <div className="lg:pr-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-teal-950">
                Kalkulasi Live Kalbar (6100) · {liveSummary.komSummary.komoditas}
              </div>
              <ShpbDirectionPill direction={liveSummary.komSummary.direction} compact />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
              <div>
                <div className="text-xs font-semibold text-slate-700">Gm. Prev</div>
                <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                  {formatRupiah(liveSummary.komSummary.effGeomeanPrev)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">Gm. Curr</div>
                <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                  {formatRupiah(liveSummary.komSummary.effGeomeanCurr)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">RH Aktif</div>
                <div className="font-mono font-bold text-teal-900 tabular-nums mt-0.5">
                  {formatRh(liveSummary.komSummary.effRh)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">Perubahan</div>
                <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                  {formatSignedPct(liveSummary.komSummary.changePct)}
                </div>
              </div>
            </div>
          </div>

          {liveSummary.kabCell ? (
            <div className="lg:pl-5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-950">
                  Kalkulasi Live · {liveSummary.kabCell.kodeKab} {liveSummary.kabCell.kabupaten}
                </div>
                <ShpbDirectionPill direction={liveSummary.kabCell.eff.direction} compact />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
                <div>
                  <div className="text-xs font-semibold text-slate-700">Gm. Prev</div>
                  <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                    {formatRupiah(liveSummary.kabCell.eff.geomeanPrev)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">Gm. Curr</div>
                  <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                    {formatRupiah(liveSummary.kabCell.eff.geomeanCurr)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">RH Aktif</div>
                  <div className="font-mono font-bold text-teal-900 tabular-nums mt-0.5">
                    {formatRh(liveSummary.kabCell.eff.rh)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">Obs Valid</div>
                  <div className="font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                    {liveSummary.kabCell.validRows}/{liveSummary.kabCell.totalRows}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center lg:pl-5 text-sm font-medium text-slate-700">
              Pilih satu Kabupaten/Kota pada filter di bawah untuk melihat kalkulasi RH khusus wilayah tersebut.
            </div>
          )}

          {/* Inline Synced Catatan untuk Komoditas / Kab-Kota yang sedang dicek */}
          {onSaveNote && (
            <div className="lg:col-span-2 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <PencilLine className="h-3.5 w-3.5 text-teal-800" />
                Catatan{' '}
                {liveSummary.kabCell
                  ? `${liveSummary.kabCell.kodeKab} ${liveSummary.kabCell.kabupaten}`
                  : 'Kalbar (6100)'}
                :
              </span>
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSaveScopeNote();
                  }
                }}
                placeholder={
                  liveSummary.kabCell
                    ? `Tulis catatan temuan untuk ${liveSummary.kabCell.kabupaten}...`
                    : 'Tulis catatan evaluasi komoditas level Kalbar...'
                }
                className="flex-1 min-w-[220px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
              />
              <button
                type="button"
                disabled={
                  savingScopeNote ||
                  (noteDraft.trim() === savedScopeNote.trim() &&
                    !noteDraft.trim() &&
                    !savedScopeNote)
                }
                onClick={() => void handleSaveScopeNote()}
                className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  noteDraft.trim() !== savedScopeNote.trim()
                    ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed'
                }`}
              >
                <Save className="h-3.5 w-3.5" />
                {savingScopeNote ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Seamless Filter Bar */}
      <div className="space-y-2.5 border-b border-slate-200 pb-3.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={filterKom}
            onChange={(e) => {
              onChangeFilterKom(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950"
          >
            <option value="">Semua Komoditas</option>
            {commodityOptions.map(([kode, nama]) => (
              <option key={kode} value={kode}>
                {nama} ({kode})
              </option>
            ))}
          </select>

          <select
            value={filterKab}
            onChange={(e) => {
              onChangeFilterKab(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950"
          >
            <option value="">Semua Kab/Kota (14)</option>
            {REGENCY_REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code} — {r.name}
              </option>
            ))}
          </select>

          <select
            value={filterKues}
            onChange={(e) => {
              setFilterKues(e.target.value as 'ALL' | 'V-HPBS.1' | 'V-HPBS.2');
              setPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950"
          >
            <option value="ALL">Semua Kuesioner</option>
            <option value="V-HPBS.1">V-HPBS.1 (Bulanan)</option>
            <option value="V-HPBS.2">V-HPBS.2 (Dua-mingguan)</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Cari responden / kualitas / catatan..."
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                setQuickFilter(chip.id);
                setPage(1);
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                quickFilter === chip.id
                  ? 'border-teal-800 bg-teal-800 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Respondents Table — Seamless Full-Window, High Contrast, Tanpa Shading Baris, Tanpa Exclude, 3 Kolom Kiri Terkunci */}
      <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="bg-slate-100">
            <tr>
              {/* Sticky 1: Kab/Kota */}
              <th className="sticky left-0 z-20 border-b border-r border-slate-300 bg-slate-100 px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 w-[114px] min-w-[114px] max-w-[114px]">
                <button
                  type="button"
                  onClick={() => toggleSort('kabupaten')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Kab/Kota
                  <SortIndicator active={sortKey === 'kabupaten'} asc={sortAsc} />
                </button>
              </th>
              {/* Sticky 2: Responden */}
              <th className="sticky left-[114px] z-20 border-b border-r border-slate-300 bg-slate-100 px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 w-[150px] min-w-[150px] max-w-[150px]">
                <button
                  type="button"
                  onClick={() => toggleSort('responden')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Responden
                  <SortIndicator active={sortKey === 'responden'} asc={sortAsc} />
                </button>
              </th>
              {/* Sticky 3: Komoditas & Kualitas */}
              <th className="sticky left-[264px] z-20 border-b border-r border-slate-400 bg-slate-100 px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 w-[190px] min-w-[190px] max-w-[190px] shadow-[3px_0_6px_-4px_rgba(15,23,42,0.18)]">
                <button
                  type="button"
                  onClick={() => toggleSort('komoditas')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Komoditas
                  <SortIndicator active={sortKey === 'komoditas'} asc={sortAsc} />
                </button>
              </th>

              <th className="border-b border-slate-300 px-1.5 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('kuesioner')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                >
                  Kues
                  <SortIndicator active={sortKey === 'kuesioner'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effPrevM1')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Prev M1
                  <SortIndicator active={sortKey === 'effPrevM1'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effPrevM2')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Prev M2
                  <SortIndicator active={sortKey === 'effPrevM2'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effCurrM1')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Curr M1
                  <SortIndicator active={sortKey === 'effCurrM1'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effCurrM2')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Curr M2
                  <SortIndicator active={sortKey === 'effCurrM2'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-950 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('effRh')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  RH
                  <SortIndicator active={sortKey === 'effRh'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-right text-xs font-bold uppercase text-slate-950 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('changePct')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900 ml-auto"
                >
                  Δ%
                  <SortIndicator active={sortKey === 'changePct'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2.5 py-3 text-left text-xs font-bold uppercase text-slate-900 max-w-[160px]">
                <button
                  type="button"
                  onClick={() => toggleSort('catatan')}
                  className="inline-flex items-center gap-0.5 cursor-pointer hover:text-teal-900"
                >
                  Catatan
                  <SortIndicator active={sortKey === 'catatan'} asc={sortAsc} />
                </button>
              </th>
              <th className="border-b border-slate-300 px-2 py-3 text-center text-xs font-bold uppercase text-slate-900 whitespace-nowrap">
                Adjust
              </th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-12 text-center text-sm font-medium text-slate-700">
                  Tidak ada baris responden yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              pagedRows.map((row, rowIdx) => {
                const isEditing = editingRowKey === row.rowKey;
                const pct = row.effRh !== null ? row.effRh - 100 : null;
                const pctColorClass =
                  row.direction === 'NAIK'
                    ? 'text-rose-800 font-bold'
                    : row.direction === 'TURUN'
                    ? 'text-emerald-800 font-bold'
                    : row.direction === 'STABIL'
                    ? 'text-sky-900 font-bold'
                    : 'text-slate-600';

                return (
                  <tr
                    key={`${row.rowKey}::${rowIdx}`}
                    className="group align-top bg-white hover:bg-slate-50 transition-colors"
                  >
                    {/* Sticky 1: Kab/Kota */}
                    <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white group-hover:bg-slate-50 px-2.5 py-2.5 w-[114px] min-w-[114px] max-w-[114px]">
                      <div className="truncate font-bold text-slate-950" title={row.kabupaten}>
                        {row.kabupaten}
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        {row.kodeKab}
                      </div>
                    </td>

                    {/* Sticky 2: Responden */}
                    <td className="sticky left-[114px] z-10 border-b border-r border-slate-200 bg-white group-hover:bg-slate-50 px-2.5 py-2.5 w-[150px] min-w-[150px] max-w-[150px]">
                      <div className="truncate font-bold text-slate-950" title={row.responden}>
                        {row.responden}
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        {row.kodeResp}
                      </div>
                    </td>

                    {/* Sticky 3: Komoditas & Kualitas */}
                    <td className="sticky left-[264px] z-10 border-b border-r border-slate-400 bg-white group-hover:bg-slate-50 px-2.5 py-2.5 w-[190px] min-w-[190px] max-w-[190px] shadow-[3px_0_6px_-4px_rgba(15,23,42,0.12)]">
                      <div className="truncate font-bold text-slate-950" title={row.komoditas}>
                        {row.komoditas}
                      </div>
                      <div
                        className="truncate text-xs font-medium text-slate-700 mt-0.5"
                        title={`${row.kualitas} · ${row.satuanStandar}`}
                      >
                        {row.kualitas}
                      </div>
                    </td>

                    <td className="border-b border-slate-200 px-1.5 py-2.5 text-center font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {row.kuesioner.replace('V-HPBS.', 'K')}
                    </td>

                    {/* Prev M1 */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.prevM1}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, prevM1: e.target.value }))
                          }
                          placeholder="M1"
                          className="w-24 rounded border border-teal-700 bg-white px-2 py-1 text-right text-xs font-semibold text-slate-950"
                        />
                      ) : (
                        <span className="font-medium text-slate-800">
                          {formatRupiah(row.effPrevM1)}
                        </span>
                      )}
                    </td>

                    {/* Prev M2 */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {isEditing && row.kuesioner === 'V-HPBS.2' ? (
                        <input
                          type="text"
                          value={editDraft.prevM2}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, prevM2: e.target.value }))
                          }
                          placeholder="M2"
                          className="w-24 rounded border border-teal-700 bg-white px-2 py-1 text-right text-xs font-semibold text-slate-950"
                        />
                      ) : row.kuesioner === 'V-HPBS.2' ? (
                        <span className="font-medium text-slate-800">
                          {formatRupiah(row.effPrevM2)}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>

                    {/* Curr M1 */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.currM1}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, currM1: e.target.value }))
                          }
                          placeholder="M1"
                          className="w-24 rounded border border-teal-700 bg-white px-2 py-1 text-right text-xs font-semibold text-slate-950"
                        />
                      ) : (
                        <span className="font-bold text-slate-950">
                          {formatRupiah(row.effCurrM1)}
                        </span>
                      )}
                    </td>

                    {/* Curr M2 */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {isEditing && row.kuesioner === 'V-HPBS.2' ? (
                        <input
                          type="text"
                          value={editDraft.currM2}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, currM2: e.target.value }))
                          }
                          placeholder="M2"
                          className="w-24 rounded border border-teal-700 bg-white px-2 py-1 text-right text-xs font-semibold text-slate-950"
                        />
                      ) : row.kuesioner === 'V-HPBS.2' ? (
                        <span className="font-bold text-slate-950">
                          {formatRupiah(row.effCurrM2)}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>

                    {/* Single Active RH */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-950">
                        {formatRh(row.effRh)}
                      </div>
                      {row.isAdjusted && (
                        <div className="text-[11px] font-sans font-bold text-violet-900">
                          Adjusted
                        </div>
                      )}
                    </td>

                    {/* Persen Perubahan (Δ%) */}
                    <td
                      className={`border-b border-slate-200 px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${pctColorClass}`}
                    >
                      {pct !== null ? formatSignedPct(pct) : '—'}
                    </td>

                    {/* Catatan / Alasan */}
                    <td className="border-b border-slate-200 px-2.5 py-2.5 text-xs font-medium text-slate-800 max-w-[160px]">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.reason}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, reason: e.target.value }))
                          }
                          placeholder="Alasan..."
                          className="w-full rounded border border-teal-700 bg-white px-2 py-1 text-xs font-medium text-slate-950"
                        />
                      ) : (
                        <>
                          {(row.catatanM1 || row.catatanM2) && (
                            <div
                              className="truncate text-slate-800"
                              title={[row.catatanM1, row.catatanM2].filter(Boolean).join(' · ')}
                            >
                              {[row.catatanM1, row.catatanM2].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {row.reason && (
                            <div
                              className="truncate font-bold text-violet-900 mt-0.5"
                              title={row.reason}
                            >
                              {row.reason}
                            </div>
                          )}
                          {!row.catatanM1 && !row.catatanM2 && !row.reason && (
                            <span className="text-slate-500">—</span>
                          )}
                        </>
                      )}
                    </td>

                    {/* Adjust Actions — Edit & Reset saja (tanpa Exclude) */}
                    <td className="border-b border-slate-200 px-2 py-2.5 text-center whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void commitEdit(row)}
                            className="inline-flex items-center gap-1 rounded bg-teal-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-teal-900 cursor-pointer"
                          >
                            <Save className="h-3.5 w-3.5" />
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRowKey(null)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:border-teal-700 hover:text-teal-900 cursor-pointer"
                          >
                            Edit
                          </button>
                          {row.isAdjusted && (
                            <button
                              type="button"
                              onClick={() => void onResetRowAdjustment(row.rowKey)}
                              title="Reset baris ke nilai asli"
                              className="rounded border border-rose-300 bg-white px-1.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-50 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm font-medium text-slate-800">
        <div className="flex items-center gap-2">
          <span>Baris per halaman:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-sm font-bold text-slate-950"
          >
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
          <span className="ml-2 tabular-nums">
            Halaman <strong className="text-slate-950">{currentPage}</strong> dari{' '}
            <strong className="text-slate-950">{totalPages}</strong> ({filteredAndSortedRows.length} baris)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            Berikutnya
          </button>
        </div>
      </div>

      {/* Confirm Reset All Adjustments */}
      <ConfirmDialog
        open={confirmResetAll}
        title="Reset Semua Adjust Bulan Ini?"
        message={`Seluruh ${adjustedCountThisMonth} adjustment harga pada periode ${MONTH_NAMES_ID[bulan - 1]} ${tahun} akan dikembalikan ke nilai asli file.`}
        confirmLabel="Reset Semua"
        destructive
        onCancel={() => setConfirmResetAll(false)}
        onConfirm={async () => {
          setConfirmResetAll(false);
          await onResetAllAdjustments();
        }}
      />
    </div>
  );
};
