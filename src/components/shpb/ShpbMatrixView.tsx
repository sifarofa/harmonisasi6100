import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import { MONTH_NAMES_ID } from '../../types/price';
import {
  ShpbDirection,
  ShpbKalbarCommoditySummary,
  ShpbMatrixDisplayMode,
} from '../../types/shpb';
import { REGENCY_REGIONS } from '../../constants/regions';
import { exportShpbMatrixExcel } from '../../utils/exportExcel';
import { exportShpbMatrixPdf } from '../../utils/exportPdf';

interface ShpbMatrixViewProps {
  tahun: number;
  bulan: number;
  hasActiveMonth: boolean;
  summaries: ShpbKalbarCommoditySummary[];
  tolerance: number;
  onSelectCell: (kodeKom: string, kodeKab: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onGoToUpload: () => void;
}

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

function getCellColorClass(dir: ShpbDirection): string {
  if (dir === 'NAIK') return 'bg-rose-100 text-rose-900 border border-rose-300 hover:bg-rose-200/70';
  if (dir === 'TURUN') return 'bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200/70';
  if (dir === 'STABIL') return 'bg-sky-100 text-sky-950 border border-sky-300 hover:bg-sky-200/70';
  return 'bg-slate-100 text-slate-500 border border-slate-200';
}

function formatMatrixCellText(
  rh: number | null,
  dir: ShpbDirection,
  mode: ShpbMatrixDisplayMode
): string {
  if (rh === null || dir === 'KOSONG') return '—';
  if (mode === 'NUMBER') return rh.toFixed(2);
  if (mode === 'DIRECTION') {
    return dir === 'NAIK' ? 'Naik' : dir === 'TURUN' ? 'Turun' : 'Stabil';
  }
  const sym = dir === 'NAIK' ? '↑' : dir === 'TURUN' ? '↓' : '→';
  return `${sym} ${rh.toFixed(2)}`;
}

export const ShpbMatrixView: React.FC<ShpbMatrixViewProps> = ({
  tahun,
  bulan,
  hasActiveMonth,
  summaries,
  tolerance,
  onSelectCell,
  onNotify,
  onGoToUpload,
}) => {
  const [displayMode, setDisplayMode] = useState<ShpbMatrixDisplayMode>('DIRECTION');
  const [onlyHpb, setOnlyHpb] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [onlyExtreme, setOnlyExtreme] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<string>('komoditas'); // 'komoditas' | '6100' | reg.code
  const [sortAsc, setSortAsc] = useState(true);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortAsc((p) => !p);
    else {
      setSortKey(key);
      setSortAsc(key === 'komoditas');
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summaries.filter((s) => {
      if (onlyHpb && !s.isHpbHarmonisasi) return false;
      if (onlyChanged && s.direction === 'STABIL') {
        const anyRegionChanged = REGENCY_REGIONS.some((reg) => {
          const c = s.byRegion[reg.code];
          return c && c.eff.direction !== 'STABIL' && c.eff.direction !== 'KOSONG';
        });
        if (!anyRegionChanged) return false;
      }
      if (onlyExtreme && s.extremeCount === 0) return false;
      if (q) {
        if (
          !s.komoditas.toLowerCase().includes(q) &&
          !s.kodeKom.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'komoditas') {
        const cmp = a.komoditas.localeCompare(b.komoditas);
        return sortAsc ? cmp : -cmp;
      }
      const valA =
        sortKey === '6100' ? a.effRh : a.byRegion[sortKey]?.eff.rh ?? null;
      const valB =
        sortKey === '6100' ? b.effRh : b.byRegion[sortKey]?.eff.rh ?? null;
      if (valA === null && valB === null) return 0;
      if (valA === null) return 1;
      if (valB === null) return -1;
      return sortAsc ? valA - valB : valB - valA;
    });
  }, [summaries, onlyHpb, onlyChanged, onlyExtreme, searchQuery, sortKey, sortAsc]);

  const handleCopyTsv = async () => {
    const header = [
      'Kode Komoditas',
      'Komoditas',
      '6100 Kalbar',
      ...REGENCY_REGIONS.map((r) => `${r.code} ${r.shortName}`),
    ].join('\t');

    const body = filtered.map((s) => {
      const cells = [
        s.kodeKom,
        s.komoditas,
        s.effRh !== null
          ? formatMatrixCellText(s.effRh, s.direction, displayMode)
          : '',
        ...REGENCY_REGIONS.map((reg) => {
          const cell = s.byRegion[reg.code];
          return cell && cell.eff.rh !== null
            ? formatMatrixCellText(cell.eff.rh, cell.eff.direction, displayMode)
            : '';
        }),
      ];
      return cells.join('\t');
    });

    try {
      await navigator.clipboard.writeText([header, ...body].join('\n'));
      onNotify(
        'success',
        `Matriks (${filtered.length} komoditas) berhasil disalin format TSV untuk ditempel ke Excel HPB.`
      );
    } catch {
      onNotify('error', 'Browser menolak akses clipboard.');
    }
  };

  if (!hasActiveMonth) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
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
          <p className="text-sm font-medium text-slate-700">
            Alat Bantu Isi Harmonisasi HPB · {MONTH_NAMES_ID[bulan - 1]} {tahun}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Klik sel mana pun untuk meninjau responden & adjust RH
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Matriks RH 14 Kab/Kota
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyTsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-100 px-3.5 py-2 text-sm font-bold text-teal-950 hover:bg-teal-200 cursor-pointer whitespace-nowrap"
          >
            <Copy className="h-4 w-4" />
            Salin Matriks (TSV)
          </button>
          <button
            type="button"
            onClick={() => exportShpbMatrixExcel(filtered, tahun, bulan, displayMode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportShpbMatrixPdf(filtered, tahun, bulan, displayMode, tolerance)
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Seamless Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-1">
            {(
              [
                { id: 'NUMBER', label: 'Angka RH' },
                { id: 'DIR_NUMBER', label: 'Arah + RH' },
                { id: 'DIRECTION', label: 'Hanya Arah' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDisplayMode(opt.id)}
                className={`rounded px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === opt.id
                    ? 'bg-teal-800 text-white'
                    : 'text-slate-800 hover:bg-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyHpb((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
              onlyHpb
                ? 'border-teal-800 bg-teal-800 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            Hanya Komoditas Harmonisasi HPB
          </button>
          <button
            type="button"
            onClick={() => setOnlyChanged((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
              onlyChanged
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            Ada Perubahan
          </button>
          <button
            type="button"
            onClick={() => setOnlyExtreme((v) => !v)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
              onlyExtreme
                ? 'border-rose-700 bg-rose-700 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            Ada Ekstrem
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari komoditas..."
            className="w-full sm:w-56 rounded-md border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
          />
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-violet-700" />
          Dipengaruhi adjustment
        </span>
        <span className="inline-flex items-center gap-1">
          <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
          Memuat responden ekstrem (&gt;10%)
        </span>
        <span className="ml-auto tabular-nums text-slate-900">
          Menampilkan <strong>{filtered.length}</strong> komoditas
        </span>
      </div>

      {/* Matrix Table — Seamless Full-Window & High Contrast */}
      <div className="matrix-scroll overflow-x-auto border-y border-slate-300">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className="bg-slate-100">
            <tr>
              <th className="sticky left-0 z-20 border-b border-r border-slate-300 bg-slate-100 px-2.5 py-2.5 text-left font-bold uppercase text-slate-900 w-[180px] min-w-[180px] max-w-[180px]">
                <button
                  type="button"
                  onClick={() => toggleSort('komoditas')}
                  className="inline-flex items-center gap-1 cursor-pointer hover:text-teal-900"
                >
                  Komoditas
                  <SortIndicator active={sortKey === 'komoditas'} asc={sortAsc} />
                </button>
              </th>
              <th className="sticky left-[180px] z-20 border-b border-r border-teal-400 bg-teal-100 px-1.5 py-2.5 text-center font-bold text-teal-950 w-[76px] min-w-[76px] shadow-[2px_0_6px_-4px_rgba(15,23,42,0.16)]">
                <button
                  type="button"
                  onClick={() => toggleSort('6100')}
                  className="inline-flex flex-col items-center cursor-pointer hover:text-teal-900"
                >
                  <span className="inline-flex items-center gap-0.5 font-mono text-[11px]">
                    6100
                    <SortIndicator active={sortKey === '6100'} asc={sortAsc} />
                  </span>
                  <span className="text-[11px] font-bold text-teal-950">Kalbar</span>
                </button>
              </th>
              {REGENCY_REGIONS.map((reg) => (
                <th
                  key={reg.code}
                  className="border-b border-r border-slate-200 px-1 py-2.5 text-center font-bold text-slate-900 min-w-[66px]"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(reg.code)}
                    className="inline-flex flex-col items-center cursor-pointer hover:text-teal-900 w-full"
                  >
                    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-slate-700">
                      {reg.code}
                      <SortIndicator active={sortKey === reg.code} asc={sortAsc} />
                    </span>
                    <span className="truncate max-w-[64px] text-[11px]" title={reg.name}>
                      {reg.shortName}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={16} className="px-4 py-12 text-center text-sm font-medium text-slate-700">
                  Tidak ada komoditas yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.kodeKom} className="bg-white">
                  <td className="sticky left-0 z-10 border-b border-r border-slate-300 bg-white px-2.5 py-2 w-[180px] min-w-[180px] max-w-[180px]">
                    <div className="text-[13px] font-bold text-slate-950 truncate max-w-[162px]" title={s.komoditas}>
                      {s.komoditas}
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-700">{s.kodeKom}</div>
                  </td>

                  {/* Kalbar 6100 Sticky */}
                  <td className="sticky left-[180px] z-10 border-b border-r border-teal-400 bg-teal-50 p-1 w-[76px] min-w-[76px] shadow-[2px_0_6px_-4px_rgba(15,23,42,0.12)]">
                    <button
                      type="button"
                      onClick={() => onSelectCell(s.kodeKom, '')}
                      className={`relative flex w-full items-center justify-center rounded px-1.5 py-2 font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer ${getCellColorClass(
                        s.direction
                      )}`}
                      title={`Kalbar (6100) · RH: ${s.effRh?.toFixed(2) ?? '—'} · Obs: ${s.validObsCount}`}
                    >
                      {formatMatrixCellText(s.effRh, s.direction, displayMode)}
                      {s.adjustedRowCount > 0 && (
                        <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-violet-700" />
                      )}
                    </button>
                  </td>

                  {/* 14 Kab/Kota */}
                  {REGENCY_REGIONS.map((reg) => {
                    const cell = s.byRegion[reg.code];
                    const dir = cell?.eff.direction ?? 'KOSONG';
                    const rh = cell?.eff.rh ?? null;
                    return (
                      <td key={reg.code} className="border-b border-r border-slate-100 p-1">
                        <button
                          type="button"
                          disabled={!cell}
                          onClick={() => onSelectCell(s.kodeKom, reg.code)}
                          title={
                            cell
                              ? `${reg.name} (${reg.code}) · RH: ${rh?.toFixed(2) ?? '—'} · Obs: ${cell.validRows}/${cell.totalRows}${
                                  cell.extremeCount > 0 ? ` · ${cell.extremeCount} ekstrem` : ''
                                }`
                              : `${reg.name}: Tidak ada data`
                          }
                          className={`relative flex w-full items-center justify-center gap-0.5 rounded px-1 py-2 font-mono text-xs font-bold tabular-nums transition-colors ${
                            cell ? 'cursor-pointer' : 'cursor-default'
                          } ${getCellColorClass(dir)}`}
                        >
                          <span>{formatMatrixCellText(rh, dir, displayMode)}</span>
                          {cell && cell.extremeCount > 0 && (
                            <AlertTriangle className="h-3 w-3 text-rose-800 shrink-0" />
                          )}
                          {cell && cell.hasAdjusted && (
                            <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-violet-700" />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
