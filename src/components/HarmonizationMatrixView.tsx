import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  PencilLine,
  Printer,
  Save,
  Search,
  X,
} from 'lucide-react';
import {
  HarmonizationRow,
  MONTH_NAMES_ID,
  PeriodDataset,
  SURVEY_LEVELS,
} from '../types/price';
import { buildHarmonizationRows, getAllCommodityIds } from '../utils/analytics';
import { exportMatrixToCSV, exportMatrixToExcel } from '../utils/exportExcel';
import { exportHarmonizationMatrixPdf } from '../utils/exportPdf';
import { DirectionPill, HarmonizationBadge } from './StatusBadges';

interface HarmonizationMatrixViewProps {
  year: number;
  activeMonth: number;
  activeDataset: PeriodDataset | null;
  commodityNameMap: Record<number, string>;
  selectedCommodityId: number;
  selectedRegionCode: string;
  onChangeCommodityId: (id: number) => void;
  onChangeRegionCode: (code: string) => void;
  onSelectRow: (row: HarmonizationRow) => void;
  onSaveNote: (commodityId: number, regionCode: string, note: string) => Promise<void>;
  onGoToUpload: () => void;
}

export const HarmonizationMatrixView: React.FC<HarmonizationMatrixViewProps> = ({
  year,
  activeMonth,
  activeDataset,
  commodityNameMap,
  selectedCommodityId,
  onChangeCommodityId,
  onSelectRow,
  onSaveNote,
  onGoToUpload,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [regionSearch, setRegionSearch] = useState('');
  const [expandedCommodityId, setExpandedCommodityId] = useState<number | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const commodityIds = useMemo(() => getAllCommodityIds(activeDataset), [activeDataset]);

  // Hitung seluruh baris untuk periode aktif
  const allRows = useMemo(() => {
    if (!activeDataset) return [];
    return buildHarmonizationRows(activeDataset);
  }, [activeDataset]);

  const rowsByCommodity = useMemo(() => {
    const map: Record<number, HarmonizationRow[]> = {};
    for (const row of allRows) {
      if (!map[row.commodityId]) map[row.commodityId] = [];
      map[row.commodityId].push(row);
    }
    return map;
  }, [allRows]);

  // Buka otomatis jika user datang dari klik baris Prioritas Pengecekan di Dashboard
  useEffect(() => {
    if (selectedCommodityId && expandedCommodityId === null) {
      setExpandedCommodityId(selectedCommodityId);
    }
    // Hanya dijalankan saat selectedCommodityId berubah dari navigasi luar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCommodityId]);

  // Sinkronkan draft catatan ketika komoditas dibuka atau periode berubah
  useEffect(() => {
    if (expandedCommodityId === null) return;
    const rows = rowsByCommodity[expandedCommodityId] ?? [];
    setDraftNotes((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        const key = `${row.commodityId}:${row.regionCode}`;
        next[key] = row.customNote || '';
      }
      return next;
    });
  }, [expandedCommodityId, rowsByCommodity, activeDataset?.id]);

  const commoditySummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return commodityIds
      .map((id) => {
        const rows = rowsByCommodity[id] ?? [];
        const provinceRow = rows.find((r) => r.isProvince) ?? null;
        const comparable = rows.filter((r) => r.status !== 'KOSONG');
        const selarasCount = comparable.filter((r) => r.status === 'SELARAS').length;
        const tidakSelarasCount = comparable.filter(
          (r) => r.status === 'TIDAK_SELARAS'
        ).length;
        const pct =
          comparable.length > 0
            ? Math.round((selarasCount / comparable.length) * 100)
            : null;
        const name = commodityNameMap[id] || provinceRow?.commodityName || `Komoditas #${id}`;
        return {
          id,
          name,
          rows,
          provinceRow,
          comparableCount: comparable.length,
          selarasCount,
          tidakSelarasCount,
          pct,
        };
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) || String(item.id).includes(q)
        );
      });
  }, [commodityIds, rowsByCommodity, commodityNameMap, searchQuery]);

  const handleToggleDetail = (id: number) => {
    if (expandedCommodityId === id) {
      setExpandedCommodityId(null);
      setRegionSearch('');
    } else {
      setExpandedCommodityId(id);
      setRegionSearch('');
      onChangeCommodityId(id);
    }
  };

  const handleSaveRowNote = async (row: HarmonizationRow) => {
    const key = `${row.commodityId}:${row.regionCode}`;
    const value = draftNotes[key] ?? '';
    setSavingKey(key);
    try {
      await onSaveNote(row.commodityId, row.regionCode, value.trim());
    } finally {
      setSavingKey(null);
    }
  };

  if (!activeDataset) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            Data bulan {MONTH_NAMES_ID[activeMonth - 1]} {year} belum tersedia
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Silakan unggah file Excel untuk periode ini atau pilih bulan lain pada menu atas.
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
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-300 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-700">
            Periode {MONTH_NAMES_ID[activeMonth - 1]} {year}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Ringkasan Kalbar (6100) dengan kolom Detail Wilayah per komoditas
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Matriks Harmonisasi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari komoditas..."
              className="w-full sm:w-64 rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              exportMatrixToCSV(
                allRows,
                'semua-komoditas',
                `harmonisasi-${year}-${String(activeMonth).padStart(2, '0')}`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportMatrixToExcel(
                allRows,
                'semua-komoditas',
                `harmonisasi-${year}-${String(activeMonth).padStart(2, '0')}`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-900 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportHarmonizationMatrixPdf(allRows, year, activeMonth)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
        </div>
      </div>

      {/* Seamless Full-Window Matrix Table */}
      <div className="matrix-scroll max-h-[calc(100vh-196px)] min-h-[360px] overflow-auto border-y border-slate-300 bg-white">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-20 bg-slate-100">
            <tr>
              <th className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-900 w-12">
                No
              </th>
              <th className="sticky top-0 z-20 bg-slate-100 border-b border-r border-slate-300 px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-900">
                Komoditas
              </th>
              <th className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-900">
                Status Keselarasan
              </th>
              {SURVEY_LEVELS.map((lvl) => (
                <th
                  key={lvl}
                  className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 px-2 py-3 text-center text-xs font-bold text-slate-950 font-mono"
                >
                  {lvl}
                </th>
              ))}
              <th className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-900 whitespace-nowrap">
                Keselarasan Kab/Kota
              </th>
              <th className="sticky top-0 z-20 bg-slate-100 border-b border-slate-300 px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-900 whitespace-nowrap">
                Detail Wilayah
              </th>
            </tr>
          </thead>
          <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr:not(:last-child)>td]:border-slate-200">
            {commoditySummaries.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-sm font-medium text-slate-700">
                  Tidak ada komoditas yang cocok dengan pencarian Anda.
                </td>
              </tr>
            ) : (
              commoditySummaries.map((item) => {
                const isOpen = expandedCommodityId === item.id;
                const prov = item.provinceRow;

                const filteredDetailRows = isOpen
                  ? item.rows.filter((r) => {
                      if (r.isProvince) return false;
                      const q = regionSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        r.regionName.toLowerCase().includes(q) ||
                        r.regionCode.includes(q)
                      );
                    })
                  : [];

                const provKey = prov ? `${prov.commodityId}:${prov.regionCode}` : '';
                const provDraft = provKey ? (draftNotes[provKey] ?? '') : '';
                const provDirty = prov
                  ? provDraft.trim() !== (prov.customNote || '').trim()
                  : false;
                const provSaving = provKey ? savingKey === provKey : false;

                return (
                  <React.Fragment key={item.id}>
                    {/* Main Commodity Matrix Row */}
                    <tr
                      className={`transition-colors ${
                        isOpen ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-3 text-center text-xs font-mono font-bold text-slate-700 tabular-nums">
                        {item.id}
                      </td>

                      <td className="px-3 py-3 border-r border-slate-200 font-bold text-slate-950 text-sm">
                        {item.name}
                      </td>

                      <td className="px-3 py-3 text-center">
                        {prov ? (
                          <HarmonizationBadge
                            status={prov.status}
                            uniformDirection={prov.uniformDirection}
                            compact
                          />
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">—</span>
                        )}
                      </td>

                      {SURVEY_LEVELS.map((lvl) => {
                        const cell = prov?.levels[lvl];
                        return (
                          <td key={lvl} className="px-1.5 py-3 text-center">
                            <DirectionPill
                              direction={cell?.direction ?? null}
                              covered={cell?.covered ?? true}
                              compact
                              title={
                                cell
                                  ? `${lvl} (${cell.originalLabel || item.name}): ${
                                      cell.direction ?? 'Tidak ada data'
                                    }`
                                  : `${lvl}: Tidak ada data`
                              }
                            />
                          </td>
                        );
                      })}

                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {item.pct !== null ? (
                          <div className="inline-flex flex-col items-center">
                            <span
                              className={`font-mono text-sm font-bold tabular-nums ${
                                item.pct >= 80
                                  ? 'text-emerald-800'
                                  : 'text-amber-800'
                              }`}
                            >
                              {item.pct}%
                            </span>
                            <span className="text-xs font-medium text-slate-700 tabular-nums">
                              {item.selarasCount}/{item.comparableCount} selaras
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">—</span>
                        )}
                      </td>

                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleDetail(item.id)}
                          className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            isOpen
                              ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                              : 'border-slate-300 bg-white text-slate-900 hover:border-teal-700 hover:text-teal-900'
                          }`}
                        >
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                          {isOpen ? 'Tutup' : 'Lihat Wilayah'}
                        </button>
                      </td>
                    </tr>

                    {/* Expanded Inline Detail Wilayah Rows — Shares Single Sticky Header */}
                    {isOpen && (
                      <>
                        {/* Subtle Detail Toolbar Row (No duplicate column header) */}
                        <tr className="bg-teal-50/40">
                          <td
                            colSpan={10}
                            className="border-l-[3px] border-l-teal-700 border-b border-teal-200 px-3 py-2.5 sm:px-4"
                          >
                            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-bold tracking-wide text-teal-950 bg-teal-100 border border-teal-300 rounded px-2 py-0.5">
                                  DETAIL 14 KAB/KOTA
                                </span>
                                <span className="text-slate-800 font-medium">
                                  {item.comparableCount === 0
                                    ? 'Belum cukup data lintas level untuk membandingkan wilayah.'
                                    : item.tidakSelarasCount === 0
                                    ? `Seluruh ${item.comparableCount} wilayah selaras.`
                                    : `${item.selarasCount} selaras · ${item.tidakSelarasCount} tidak selaras.`}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {prov && (
                                  <div className="flex items-center gap-1.5">
                                    <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                                      Catatan 6100:
                                    </label>
                                    <input
                                      type="text"
                                      value={provDraft}
                                      onChange={(e) =>
                                        setDraftNotes((prev) => ({
                                          ...prev,
                                          [provKey]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleSaveRowNote(prov);
                                        }
                                      }}
                                      aria-label={`Catatan Kalbar 6100 untuk ${item.name}`}
                                      className="w-44 sm:w-52 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-950 focus:border-teal-700"
                                    />
                                    <button
                                      type="button"
                                      disabled={
                                        provSaving ||
                                        (!provDirty && !provDraft.trim() && !prov.customNote)
                                      }
                                      onClick={() => void handleSaveRowNote(prov)}
                                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                        provDirty
                                          ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed'
                                      }`}
                                    >
                                      <Save className="h-3 w-3" />
                                      {provSaving ? '...' : 'Simpan'}
                                    </button>
                                  </div>
                                )}

                                <div className="relative">
                                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
                                  <input
                                    type="text"
                                    value={regionSearch}
                                    onChange={(e) => setRegionSearch(e.target.value)}
                                    placeholder="Cari kab/kota..."
                                    className="w-40 rounded-md border border-slate-300 bg-white pl-8 pr-2.5 py-1 text-xs font-medium text-slate-950 placeholder:text-slate-500 focus:border-teal-700"
                                  />
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleToggleDetail(item.id)}
                                  className="rounded-md p-1 text-slate-700 hover:bg-teal-100 hover:text-slate-950 cursor-pointer"
                                  aria-label="Tutup detail wilayah"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>

                        {filteredDetailRows.length === 0 ? (
                          <tr className="bg-slate-50/70">
                            <td
                              colSpan={10}
                              className="border-l-[3px] border-l-teal-700 border-b-2 border-b-teal-700/35 px-4 py-6 text-center text-xs font-medium text-slate-700"
                            >
                              Tidak ada kab/kota yang cocok dengan pencarian Anda.
                            </td>
                          </tr>
                        ) : (
                          filteredDetailRows.map((row, idx) => {
                            const rowKey = `${row.commodityId}:${row.regionCode}`;
                            const draft = draftNotes[rowKey] ?? '';
                            const isDirty =
                              draft.trim() !== (row.customNote || '').trim();
                            const isSaving = savingKey === rowKey;
                            const isLast = idx === filteredDetailRows.length - 1;
                            const borderBottomClass = isLast
                              ? 'border-b-2 border-b-teal-700/35'
                              : '';

                            return (
                              <tr
                                key={rowKey}
                                className="bg-slate-50/60 hover:bg-slate-100/80 transition-colors"
                              >
                                <td
                                  className={`border-l-[3px] border-l-teal-700 px-3 py-2 text-center font-mono text-xs font-semibold text-slate-600 tabular-nums ${borderBottomClass}`}
                                >
                                  {idx + 1}
                                </td>
                                <td
                                  className={`border-r border-slate-200 px-3 py-2 pl-5 whitespace-nowrap ${borderBottomClass}`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onSelectRow(row)}
                                    className="text-left group cursor-pointer"
                                    title="Klik untuk melihat label asli & riwayat Jan–Des"
                                  >
                                    <span className="font-semibold text-slate-950 group-hover:text-teal-800 group-hover:underline underline-offset-2">
                                      {row.regionName}
                                    </span>
                                    <span className="ml-2 font-mono text-xs font-medium text-slate-600 tabular-nums">
                                      {row.regionCode}
                                    </span>
                                  </button>
                                </td>
                                <td
                                  className={`px-3 py-2 text-center ${borderBottomClass}`}
                                >
                                  <HarmonizationBadge
                                    status={row.status}
                                    uniformDirection={row.uniformDirection}
                                    compact
                                  />
                                </td>
                                {SURVEY_LEVELS.map((lvl) => {
                                  const cell = row.levels[lvl];
                                  return (
                                    <td
                                      key={lvl}
                                      className={`px-1.5 py-2 text-center ${borderBottomClass}`}
                                    >
                                      <DirectionPill
                                        direction={cell.direction}
                                        covered={cell.covered}
                                        compact
                                        title={
                                          cell.covered
                                            ? `${lvl} (${
                                                cell.originalLabel || row.commodityName
                                              }): ${cell.direction ?? 'Tidak ada data'}`
                                            : `${lvl} tidak mencakup wilayah ${row.regionName}`
                                        }
                                      />
                                    </td>
                                  );
                                })}
                                <td
                                  colSpan={2}
                                  className={`px-3 py-1.5 ${borderBottomClass}`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <PencilLine className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                    <input
                                      type="text"
                                      value={draft}
                                      onChange={(e) =>
                                        setDraftNotes((prev) => ({
                                          ...prev,
                                          [rowKey]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleSaveRowNote(row);
                                        }
                                      }}
                                      aria-label={`Catatan untuk ${row.regionName}`}
                                      className="w-full min-w-[140px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-950 focus:border-teal-700"
                                    />
                                    <button
                                      type="button"
                                      disabled={
                                        isSaving ||
                                        (!isDirty && !draft.trim() && !row.customNote)
                                      }
                                      onClick={() => void handleSaveRowNote(row)}
                                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                        isDirty
                                          ? 'border-teal-800 bg-teal-800 text-white hover:bg-teal-900'
                                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed'
                                      }`}
                                    >
                                      <Save className="h-3 w-3" />
                                      {isSaving ? '...' : 'Simpan'}
                                    </button>
                                  </div>
                                  {row.combinedNotes.length > 0 && (
                                    <p
                                      className="mt-1 pl-5 text-xs text-slate-700 line-clamp-1"
                                      title={row.combinedNotes.join('\n')}
                                    >
                                      Excel: {row.combinedNotes[0]}
                                    </p>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </>
                    )}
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
