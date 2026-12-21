import React, { useEffect, useMemo, useState } from 'react';
import { X, FileText, History, PencilLine, Save } from 'lucide-react';
import {
  HarmonizationRow,
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  PeriodDataset,
  SURVEY_LEVELS,
  SURVEY_LEVEL_LABELS,
} from '../types/price';
import { DirectionPill, HarmonizationBadge, HeatmapCell } from './StatusBadges';

interface DetailDrawerProps {
  row: HarmonizationRow | null;
  year: number;
  activeMonth: number;
  monthlyDatasets: Record<number, PeriodDataset>;
  onClose: () => void;
  onSaveNote?: (commodityId: number, regionCode: string, note: string) => Promise<void>;
  onOpenTimeSeries?: (commodityId: number, regionCode: string) => void;
}

export const DetailDrawer: React.FC<DetailDrawerProps> = ({
  row,
  year,
  activeMonth,
  monthlyDatasets,
  onClose,
  onSaveNote,
  onOpenTimeSeries,
}) => {
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNoteDraft(row?.customNote ?? '');
  }, [row]);

  const miniHistory = useMemo(() => {
    if (!row) return [];
    return SURVEY_LEVELS.map((level) => {
      const cells = Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        const ds = monthlyDatasets[m];
        const rec = ds?.records[`${row.commodityId}:${row.regionCode}`];
        const dir = row.levels[level].covered ? rec?.levels?.[level]?.direction ?? null : null;
        return {
          month: m,
          direction: dir,
          note: rec?.customNote || rec?.notes?.[level] || rec?.levels?.[level]?.note,
        };
      });
      return { level, cells };
    });
  }, [row, monthlyDatasets]);

  if (!row) return null;

  const handleSave = async () => {
    if (!onSaveNote) return;
    setSaving(true);
    try {
      await onSaveNote(row.commodityId, row.regionCode, noteDraft.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Backdrop */}
      <button
        type="button"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px] cursor-pointer"
        aria-label="Tutup panel detail"
      />

      {/* Slide-over Panel */}
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="font-mono tabular-nums">No. {row.commodityId}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{row.regionCode}</span>
              <span aria-hidden="true">·</span>
              <span>
                {MONTH_NAMES_ID[activeMonth - 1]} {year}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900 break-words">
              {row.commodityName}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{row.regionName}</p>
            <div className="mt-3">
              <HarmonizationBadge
                status={row.status}
                uniformDirection={row.uniformDirection}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Catatan Dinamis */}
          {onSaveNote && (
            <section>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-2.5">
                <PencilLine className="h-4 w-4 text-teal-700" />
                <span>Catatan Dinamis (TPID / Wilayah)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSave();
                    }
                  }}
                  placeholder="Tulis catatan TPID/wilayah..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </section>
          )}

          {/* Status & Label Asli per Level */}
          <section>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
              <FileText className="h-4 w-4 text-teal-700" />
              <span>Arah Harga & Label Asli per Level</span>
            </div>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
              {SURVEY_LEVELS.map((level) => {
                const info = row.levels[level];
                const meta = SURVEY_LEVEL_LABELS[level];
                return (
                  <div
                    key={level}
                    className="flex items-start justify-between gap-4 px-4 py-3.5 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {meta.short}
                        </span>
                        <span className="text-xs text-slate-500">{meta.full}</span>
                      </div>
                      {info.covered ? (
                        <>
                          <p className="mt-1 text-xs text-slate-600 break-words">
                            Label asli:{' '}
                            <span className="font-medium text-slate-800">
                              {info.originalLabel || '—'}
                            </span>
                          </p>
                          {info.note && (
                            <p className="mt-1 text-xs text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200/70">
                              {info.note}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-slate-400">
                          Wilayah ini tidak termasuk cakupan survei {level}.
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 pt-0.5">
                      <DirectionPill
                        direction={info.direction}
                        covered={info.covered}
                        compact
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Riwayat Jan-Des Lintas 5 Level */}
          <section>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <History className="h-4 w-4 text-teal-700" />
                <span>Riwayat Jan–Des {year} Lintas Level</span>
              </div>
              {onOpenTimeSeries && (
                <button
                  type="button"
                  onClick={() => onOpenTimeSeries(row.commodityId, row.regionCode)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Buka Grafik Lengkap
                </button>
              )}
            </div>

            <div className="matrix-scroll overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[500px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 text-left font-semibold text-slate-600">
                      Level
                    </th>
                    {MONTH_SHORT_ID.map((mName, idx) => (
                      <th
                        key={mName}
                        className={`px-1 py-2.5 text-center font-medium tabular-nums ${
                          idx + 1 === activeMonth
                            ? 'text-teal-800 bg-teal-50/70'
                            : 'text-slate-500'
                        }`}
                      >
                        {mName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {miniHistory.map(({ level, cells }) => (
                    <tr key={level}>
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 font-mono font-semibold text-slate-800">
                        {level}
                      </td>
                      {cells.map((cell) => (
                        <td
                          key={cell.month}
                          className={`px-0.5 py-2 text-center ${
                            cell.month === activeMonth ? 'bg-teal-50/40' : ''
                          }`}
                        >
                          {row.levels[level].covered ? (
                            <HeatmapCell
                              direction={cell.direction}
                              tooltip={`${level} · ${MONTH_NAMES_ID[cell.month - 1]} ${year}: ${
                                cell.direction ?? 'Tidak ada data'
                              }${cell.note ? ` — ${cell.note}` : ''}`}
                            />
                          ) : (
                            <span className="text-[10px] text-slate-300">N/A</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
