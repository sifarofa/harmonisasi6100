import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  Wrench,
} from 'lucide-react';
import { MONTH_NAMES_ID, MONTH_SHORT_ID } from '../../types/price';
import {
  ShpbMonthDataset,
  ShpbParsedPreview,
  ShpbRowAdjustment,
} from '../../types/shpb';
import { makeShpbPeriodId, parseShpbFile } from '../../utils/shpbParser';
import {
  applyAdjustmentsToRows,
  buildKalbarCommoditySummaries,
} from '../../utils/shpbAnalytics';
import {
  downloadShpbBackupJson,
  exportShpbAnnualWorkbookExcel,
  exportShpbKalbarExcel,
} from '../../utils/exportExcel';
import { shpbRepository } from '../../services/shpbRepository';
import { ChunkProgressInfo } from '../../lib/supabaseClient';
import { ConfirmDialog } from '../ConfirmDialog';

interface ShpbUploadViewProps {
  months: ShpbMonthDataset[];
  adjustments: ShpbRowAdjustment[];
  selectedYear: number;
  selectedMonth: number;
  tolerance: number;
  extremePct: number;
  cloudConfigured: boolean;
  cloudPeriodIds: string[];
  isSyncing: boolean;
  uploadProgress: ChunkProgressInfo | null;
  onSaveUploads: (
    datasets: ShpbMonthDataset[],
    resetPeriodIds: string[]
  ) => Promise<void>;
  onRestoreBackup: (
    months: ShpbMonthDataset[],
    adjustments: ShpbRowAdjustment[]
  ) => Promise<void>;
  onDeleteMonth: (periodId: string) => Promise<void>;
  onSyncFromCloud: () => Promise<void>;
  onMigrateLocalToCloud: () => Promise<void>;
  onRebuildSummaryMonth: (tahun: number, bulan: number) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onResetAll: () => Promise<void>;
  onOpenAnalysis: (tahun: number, bulan: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ShpbUploadView: React.FC<ShpbUploadViewProps> = ({
  months,
  adjustments,
  selectedYear,
  selectedMonth,
  tolerance,
  extremePct,
  cloudConfigured,
  cloudPeriodIds,
  isSyncing,
  uploadProgress,
  onSaveUploads,
  onRestoreBackup,
  onDeleteMonth,
  onSyncFromCloud,
  onMigrateLocalToCloud,
  onRebuildSummaryMonth,
  onLoadDemo,
  onResetAll,
  onOpenAnalysis,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [previews, setPreviews] = useState<ShpbParsedPreview[]>([]);
  const [pendingDelete, setPendingDelete] = useState<ShpbMonthDataset | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const existingIds = useMemo(() => new Set(months.map((m) => m.id)), [months]);
  const cloudIdSet = useMemo(() => new Set(cloudPeriodIds), [cloudPeriodIds]);
  const localOnlyCount = useMemo(
    () => months.filter((m) => !m.isSimulated && !cloudIdSet.has(m.id)).length,
    [months, cloudIdSet]
  );
  const activeMonthDataset = useMemo(
    () => months.find((m) => m.tahun === selectedYear && m.bulan === selectedMonth) ?? null,
    [months, selectedYear, selectedMonth]
  );
  const adjCountByPeriod = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of adjustments) {
      map[a.periodId] = (map[a.periodId] ?? 0) + 1;
    }
    return map;
  }, [adjustments]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>(months.map((m) => m.tahun));
    yrs.add(selectedYear);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [months, selectedYear]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (files.length === 0) {
      onNotify('error', 'Harap pilih file berekstensi .xlsx, .xls, atau .csv.');
      return;
    }

    setIsParsing(true);
    try {
      const results: ShpbParsedPreview[] = [];
      for (const f of files) {
        const preview = await parseShpbFile(f, existingIds, adjCountByPeriod);
        results.push(preview);
      }
      setPreviews((prev) => [...prev, ...results]);
      onNotify('info', `${results.length} file SHPB berhasil dibaca. Konfirmasi periode sebelum menyimpan.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membaca file SHPB.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updatePreview = (
    tempId: string,
    patch: Partial<Pick<ShpbParsedPreview, 'confirmTahun' | 'confirmBulan' | 'adjustmentStrategy'>>
  ) => {
    setPreviews((prev) =>
      prev.map((p) => {
        if (p.tempId !== tempId) return p;
        const confirmTahun = patch.confirmTahun ?? p.confirmTahun;
        const confirmBulan = patch.confirmBulan ?? p.confirmBulan;
        const nextId = makeShpbPeriodId(confirmTahun, confirmBulan);
        return {
          ...p,
          confirmTahun,
          confirmBulan,
          adjustmentStrategy: patch.adjustmentStrategy ?? p.adjustmentStrategy,
          isOverwrite: existingIds.has(nextId),
          existingAdjustmentCount: adjCountByPeriod[nextId] ?? 0,
        };
      })
    );
  };

  const handleSaveAll = async () => {
    if (previews.length === 0) return;
    const prepared: ShpbMonthDataset[] = [];
    const resetIds: string[] = [];

    for (const p of previews) {
      const id = makeShpbPeriodId(p.confirmTahun, p.confirmBulan);
      prepared.push({
        ...p.dataset,
        id,
        tahun: p.confirmTahun,
        bulan: p.confirmBulan,
        uploadedAt: new Date().toISOString(),
        isSimulated: false,
      });
      if (p.isOverwrite && p.adjustmentStrategy === 'RESET') {
        resetIds.push(id);
      }
    }

    try {
      await onSaveUploads(prepared, resetIds);
      setPreviews([]);
    } catch {
      // Error surfaced honestly by App handler
    }
  };

  const handleImportJson = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const text = await fileList[0].text();
      const restored = shpbRepository.parseBackupJson(text);
      await onRestoreBackup(restored.months, restored.adjustments);
      onNotify(
        'success',
        `Backup SHPB dipulihkan (${restored.months.length} bulan, ${restored.adjustments.length} adjustment).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memulihkan backup JSON SHPB.');
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const handleExportMonthQuick = (ds: ShpbMonthDataset) => {
    const adjMap: Record<string, ShpbRowAdjustment> = {};
    for (const a of adjustments) {
      if (a.periodId === ds.id) adjMap[a.rowKey] = a;
    }
    const effRows = applyAdjustmentsToRows(ds.rows, adjMap, tolerance, extremePct);
    const summaries = buildKalbarCommoditySummaries(effRows, tolerance, 'OBSERVATION');
    exportShpbKalbarExcel(summaries, ds.tahun, ds.bulan);
  };

  const yearDatasetsMap = useMemo(() => {
    const map: Record<number, ShpbMonthDataset> = {};
    for (const m of months) {
      if (m.tahun === selectedYear) map[m.bulan] = m;
    }
    return map;
  }, [months, selectedYear]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Ekspor t50 SHPB (.xlsx / .csv) · Kolom RH bawaan file (Q–R) otomatis diabaikan
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Upload & Kelola Data SHPB
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudConfigured && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onSyncFromCloud()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSyncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sinkronkan Ulang dari Supabase
            </button>
          )}
          {cloudConfigured && localOnlyCount > 0 && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onMigrateLocalToCloud()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Migrasi Data Lokal → Supabase ({localOnlyCount})
            </button>
          )}
          {cloudConfigured && activeMonthDataset && !activeMonthDataset.isSimulated && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onRebuildSummaryMonth(selectedYear, selectedMonth)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Wrench className="h-3.5 w-3.5 text-teal-700" />
              Rebuild Ringkasan Bulan Ini
            </button>
          )}
          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            Muat Simulasi SHPB 2026
          </button>
          <button
            type="button"
            disabled={months.length === 0}
            onClick={() => downloadShpbBackupJson(months, adjustments)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Backup .JSON
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            Import .JSON
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportJson(e.target.files)}
          />
          <button
            type="button"
            disabled={months.length === 0}
            onClick={() =>
              exportShpbAnnualWorkbookExcel(
                yearDatasetsMap,
                adjustments,
                selectedYear,
                tolerance,
                extremePct
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Workbook Tahunan SHPB (.xlsx)
          </button>
        </div>
      </div>

      {/* Progress Bar Nyata saat Upload / Sync / Rebuild */}
      {uploadProgress && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-teal-950">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
              {uploadProgress.message ||
                `Memproses ${uploadProgress.table} (${uploadProgress.done} / ${uploadProgress.total})...`}
            </span>
            <span className="font-mono tabular-nums">
              {uploadProgress.total > 0
                ? `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`
                : '0%'}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-teal-100">
            <div
              className="h-full rounded-full bg-teal-700 transition-all duration-150"
              style={{
                width: `${
                  uploadProgress.total > 0
                    ? Math.min(100, Math.round((uploadProgress.done / uploadProgress.total) * 100))
                    : 15
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesSelected(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-teal-600 bg-teal-50/60'
            : 'border-slate-300 bg-white hover:border-teal-600 hover:bg-slate-50/60'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          multiple
          className="hidden"
          onChange={(e) => void handleFilesSelected(e.target.files)}
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 border border-teal-100">
          <UploadCloud className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">
          {isParsing
            ? 'Membaca file t50 SHPB...'
            : 'Tarik & lepas file SHPB (.xlsx / .csv) di sini, atau klik untuk memilih'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-xl mx-auto">
          Mendukung unggah 1 file bulanan atau 12 file sekaligus. Kode dibaca sebagai teks (leading zero aman), harga diformat otomatis, dan kolom RH bawaan file (Q–R) diabaikan sepenuhnya.
        </p>
      </div>

      {/* Preview Table */}
      {previews.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-teal-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-teal-50/40 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Preview Upload SHPB ({previews.length} file)
              </h2>
              <p className="text-xs text-slate-600">
                Periksa periode dan strategi adjustment bila menimpa bulan yang sudah memiliki editan harga.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviews([])}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Bersihkan
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Simpan Semua ({previews.length})
              </button>
            </div>
          </div>

          <div className="matrix-scroll overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">File</th>
                  <th className="px-3 py-3 text-left font-semibold text-slate-600">Periode</th>
                  <th className="px-3 py-3 text-center font-semibold text-slate-600">Status</th>
                  <th className="px-2 py-3 text-center font-semibold text-slate-600">Baris</th>
                  <th className="px-2 py-3 text-center font-semibold text-slate-600">Resp / Kom</th>
                  <th className="px-2 py-3 text-center font-semibold text-slate-600">V1 / V2</th>
                  <th className="px-2 py-3 text-center font-semibold text-slate-600">Harga 0</th>
                  <th className="px-2 py-3 text-center font-semibold text-slate-600">Ekstrem</th>
                  <th className="px-3 py-3 text-right font-semibold text-slate-600">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previews.map((p) => (
                  <tr key={p.tempId} className="align-top">
                    <td className="px-4 py-3 max-w-[240px]">
                      <div className="font-semibold text-slate-900 break-all">{p.fileName}</div>
                      {p.warnings.map((w, i) => (
                        <div key={i} className="mt-1 flex items-start gap-1 text-[11px] text-amber-700">
                          <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </td>
                    <td className="px-3 py-3 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={p.confirmTahun}
                          onChange={(e) =>
                            updatePreview(p.tempId, {
                              confirmTahun: Number(e.target.value) || p.detectedTahun,
                            })
                          }
                          className="w-16 rounded border border-slate-200 px-2 py-1 font-mono text-xs"
                        />
                        <select
                          value={p.confirmBulan}
                          onChange={(e) =>
                            updatePreview(p.tempId, {
                              confirmBulan: Number(e.target.value),
                            })
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-xs"
                        >
                          {MONTH_NAMES_ID.map((name, idx) => (
                            <option key={name} value={idx + 1}>
                              {idx + 1} - {name}
                            </option>
                          ))}
                        </select>
                      </div>
                      {p.isOverwrite && p.existingAdjustmentCount > 0 && (
                        <select
                          value={p.adjustmentStrategy}
                          onChange={(e) =>
                            updatePreview(p.tempId, {
                              adjustmentStrategy: e.target.value as 'KEEP' | 'RESET',
                            })
                          }
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900"
                        >
                          <option value="KEEP">
                            Pertahankan {p.existingAdjustmentCount} adjustment
                          </option>
                          <option value="RESET">Reset adjustment lama</option>
                        </select>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      {p.isOverwrite ? (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Menimpa
                        </span>
                      ) : (
                        <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700">
                          Baru
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-3 text-center font-mono font-semibold tabular-nums">
                      {p.dataset.stats.rowCount}
                    </td>
                    <td className="px-2 py-3 text-center font-mono tabular-nums text-slate-600">
                      {p.dataset.stats.respondenCount} / {p.dataset.stats.komoditasCount}
                    </td>
                    <td className="px-2 py-3 text-center font-mono tabular-nums text-slate-600">
                      {p.dataset.stats.vhpbs1Count} / {p.dataset.stats.vhpbs2Count}
                    </td>
                    <td className="px-2 py-3 text-center font-mono tabular-nums text-slate-600">
                      {p.dataset.stats.zeroPriceCount}
                    </td>
                    <td className="px-2 py-3 text-center font-mono font-semibold tabular-nums text-rose-700">
                      {p.extremeOrigCount}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviews((prev) => prev.filter((x) => x.tempId !== p.tempId))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Arsip Bulanan */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Arsip Data SHPB ({months.length} bulan)
          </h2>
          {months.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Hapus Semua Data SHPB
            </button>
          )}
        </div>

        {months.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada arsip data SHPB tersimpan di browser ini.
          </div>
        ) : (
          availableYears.map((yr) => {
            const yrMonths = months
              .filter((m) => m.tahun === yr)
              .sort((a, b) => a.bulan - b.bulan);
            if (yrMonths.length === 0) return null;
            const filledSet = new Set(yrMonths.map((m) => m.bulan));

            return (
              <div key={yr} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                  <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
                    Tahun {yr} · {filledSet.size}/12 bulan
                  </h3>
                  <div className="flex flex-wrap items-center gap-1">
                    {MONTH_SHORT_ID.map((mName, idx) => {
                      const m = idx + 1;
                      const filled = filledSet.has(m);
                      return (
                        <button
                          key={mName}
                          type="button"
                          disabled={!filled}
                          onClick={() => onOpenAnalysis(yr, m)}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            filled
                              ? 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 cursor-pointer'
                              : 'bg-slate-50 text-slate-300 border border-slate-200/70'
                          }`}
                        >
                          {mName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="matrix-scroll overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70">
                        <th className="px-5 py-2.5 text-left font-semibold text-slate-600">Periode</th>
                        <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Sumber</th>
                        <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Baris / Kom / Resp</th>
                        <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Adjusted</th>
                        <th className="px-5 py-2.5 text-right font-semibold text-slate-600">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {yrMonths.map((ds) => (
                        <tr key={ds.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            {MONTH_NAMES_ID[ds.bulan - 1]} {ds.tahun}
                            {ds.isSimulated && (
                              <span className="ml-2 text-[11px] font-medium text-teal-700">
                                · Simulasi
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-600 truncate max-w-[260px]" title={ds.sourceFileName}>
                            {ds.sourceFileName}
                          </td>
                          <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {ds.stats.rowCount} / {ds.stats.komoditasCount} / {ds.stats.respondenCount}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-semibold text-violet-700 tabular-nums">
                            {adjCountByPeriod[ds.id] ?? 0}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenAnalysis(ds.tahun, ds.bulan)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Buka Analisis
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExportMonthQuick(ds)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Download className="h-3 w-3" />
                                Excel
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete(ds)}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Hapus Data Bulan SHPB?"
        message={
          pendingDelete
            ? `Data SHPB ${MONTH_NAMES_ID[pendingDelete.bulan - 1]} ${pendingDelete.tahun} beserta seluruh adjustment-nya akan dihapus${
                cloudConfigured && !pendingDelete.isSimulated
                  ? ' permanen dari Supabase (observations, adjustments, monthly_summary, periods) dan cache IndexedDB.'
                  : ' dari IndexedDB lokal.'
              }`
            : ''
        }
        confirmLabel="Hapus Bulan"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) {
            const target = pendingDelete;
            setPendingDelete(null);
            await onDeleteMonth(target.id);
          }
        }}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title="Hapus Semua Data SHPB?"
        message="Seluruh data simulasi, file SHPB yang diunggah, dan semua adjustment harga akan dihapus permanen."
        confirmLabel="Hapus Semua"
        destructive
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={async () => {
          setConfirmResetOpen(false);
          await onResetAll();
        }}
      />
    </div>
  );
};
