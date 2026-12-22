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
} from 'lucide-react';
import {
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  ParsedExcelPreview,
  PeriodDataset,
  SURVEY_LEVELS,
  WEEK_LABELS,
  WeekLabel,
} from '../types/price';
import { makePeriodId, parseExcelFile } from '../utils/excelParser';
import { downloadBackupJson, exportAnnualRecapExcel } from '../utils/exportExcel';
import { dataRepository } from '../services/dataRepository';
import { ChunkProgressInfo } from '../lib/supabaseClient';
import { ConfirmDialog } from './ConfirmDialog';

interface UploadManageViewProps {
  datasets: PeriodDataset[];
  selectedYear: number;
  cloudConfigured: boolean;
  cloudPeriodIds: string[];
  isSyncing: boolean;
  uploadProgress: ChunkProgressInfo | null;
  onSaveDatasets: (items: PeriodDataset[]) => Promise<void>;
  onDeleteDataset: (id: string) => Promise<void>;
  onSyncFromCloud: () => Promise<void>;
  onMigrateLocalToCloud: () => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onResetAll: () => Promise<void>;
  onViewPeriodInDashboard: (year: number, month: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const UploadManageView: React.FC<UploadManageViewProps> = ({
  datasets,
  selectedYear,
  cloudConfigured,
  cloudPeriodIds,
  isSyncing,
  uploadProgress,
  onSaveDatasets,
  onDeleteDataset,
  onSyncFromCloud,
  onMigrateLocalToCloud,
  onLoadDemo,
  onResetAll,
  onViewPeriodInDashboard,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [previews, setPreviews] = useState<ParsedExcelPreview[]>([]);
  const [pendingDelete, setPendingDelete] = useState<PeriodDataset | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const existingIds = useMemo(() => new Set(datasets.map((d) => d.id)), [datasets]);
  const cloudIdSet = useMemo(() => new Set(cloudPeriodIds), [cloudPeriodIds]);
  const localOnlyCount = useMemo(
    () => datasets.filter((d) => !d.isSimulated && !cloudIdSet.has(d.id)).length,
    [datasets, cloudIdSet]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<number>(datasets.map((d) => d.year));
    yrs.add(selectedYear);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [datasets, selectedYear]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const xlsxFiles = Array.from(fileList).filter((f) =>
      /\.(xlsx|xls)$/i.test(f.name)
    );
    if (xlsxFiles.length === 0) {
      onNotify('error', 'Harap pilih file berekstensi .xlsx atau .xls.');
      return;
    }

    setIsParsing(true);
    try {
      const results: ParsedExcelPreview[] = [];
      for (const file of xlsxFiles) {
        const preview = await parseExcelFile(file, existingIds);
        results.push(preview);
      }
      setPreviews((prev) => [...prev, ...results]);
      onNotify(
        'info',
        `${results.length} file berhasil dibaca. Periksa konfirmasi periode sebelum menyimpan.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
      onNotify('error', msg);
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updatePreviewPeriod = (
    tempId: string,
    patch: Partial<Pick<ParsedExcelPreview, 'confirmYear' | 'confirmMonth' | 'confirmWeek'>>
  ) => {
    setPreviews((prev) =>
      prev.map((item) => {
        if (item.tempId !== tempId) return item;
        const confirmYear = patch.confirmYear ?? item.confirmYear;
        const confirmMonth = patch.confirmMonth ?? item.confirmMonth;
        const confirmWeek = patch.confirmWeek ?? item.confirmWeek;
        const nextId = makePeriodId(confirmYear, confirmMonth, confirmWeek);
        return {
          ...item,
          confirmYear,
          confirmMonth,
          confirmWeek,
          isOverwrite: existingIds.has(nextId),
        };
      })
    );
  };

  const removePreview = (tempId: string) => {
    setPreviews((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleSaveAllPreviews = async () => {
    if (previews.length === 0) return;

    const prepared: PeriodDataset[] = previews.map((p) => {
      const id = makePeriodId(p.confirmYear, p.confirmMonth, p.confirmWeek);
      return {
        ...p.dataset,
        id,
        year: p.confirmYear,
        month: p.confirmMonth,
        weekLabel: p.confirmWeek,
        titleText:
          p.detectedTitle ||
          `ARAH PERUBAHAN HARGA ${MONTH_NAMES_ID[p.confirmMonth - 1].toUpperCase()} ${p.confirmYear}`,
        uploadedAt: new Date().toISOString(),
        isSimulated: false,
      };
    });

    try {
      await onSaveDatasets(prepared);
      setPreviews([]);
    } catch {
      // Error already surfaced honestly by App handler
    }
  };

  const handleImportBackupJson = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const text = await fileList[0].text();
      const restored = dataRepository.parseBackupJson(text);
      await onSaveDatasets(restored);
      onNotify('success', `Backup JSON dipulihkan (${restored.length} periode).`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca file backup JSON.'
      );
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Format standar 5 sheet wajib (HK, HPB, SHP, HD, HKD) · Upsert otomatis per periode
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Upload & Kelola Data Bulanan
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudConfigured && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onSyncFromCloud()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/70 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Migrasi Data Lokal → Supabase ({localOnlyCount})
            </button>
          )}
          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            Muat Simulasi 2026
          </button>
          <button
            type="button"
            disabled={datasets.length === 0}
            onClick={() => downloadBackupJson(datasets)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Backup .JSON
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            Import .JSON
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => handleImportBackupJson(e.target.files)}
          />
          <button
            type="button"
            disabled={datasets.length === 0}
            onClick={() => {
              exportAnnualRecapExcel(datasets, selectedYear);
              onNotify('success', `Rekap tahunan ${selectedYear} berhasil diekspor.`);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Rekap {selectedYear} (.xlsx)
          </button>
        </div>
      </div>

      {/* Progress Bar Nyata saat Upload / Sync */}
      {uploadProgress && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-teal-950">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
              {uploadProgress.message ||
                `Mengunggah ke ${uploadProgress.table} (${uploadProgress.done} / ${uploadProgress.total})...`}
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

      {/* Dropzone Multi-File */}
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
          accept=".xlsx,.xls"
          multiple
          className="hidden"
          onChange={(e) => void handleFilesSelected(e.target.files)}
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 border border-teal-100">
          <UploadCloud className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">
          {isParsing
            ? 'Membaca struktur file Excel...'
            : 'Tarik & lepas file .xlsx di sini, atau klik untuk memilih'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-xl mx-auto">
          Mendukung unggah 1 file rutin per bulan maupun 12 file sekaligus untuk 1 tahun. Kolom wilayah dibaca berdasarkan nama header (aman untuk urutan kolom <span className="font-mono text-slate-700">SHP</span> yang berbeda).
        </p>
      </div>

      {/* Preview Table Sebelum Simpan */}
      {previews.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-teal-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 bg-teal-50/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Preview Sebelum Simpan ({previews.length} file)
              </h2>
              <p className="text-xs text-slate-600">
                Konfirmasi Tahun, Bulan, dan Label Minggu. Periode yang sudah ada akan diperbarui (tanpa duplikat).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviews([])}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Bersihkan
              </button>
              <button
                type="button"
                onClick={handleSaveAllPreviews}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Simpan Semua ({previews.length})
              </button>
            </div>
          </div>

          <div className="matrix-scroll overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">File & Deteksi</th>
                  <th className="px-3 py-3 text-left font-semibold text-slate-600">Konfirmasi Periode</th>
                  <th className="px-3 py-3 text-center font-semibold text-slate-600">Status</th>
                  {SURVEY_LEVELS.map((lvl) => (
                    <th key={lvl} className="px-2 py-3 text-center font-mono font-semibold text-slate-600">
                      {lvl}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-semibold text-slate-600">Alias Cocok</th>
                  <th className="px-3 py-3 text-right font-semibold text-slate-600">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previews.map((p) => (
                  <tr key={p.tempId} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 min-w-[220px]">
                      <p className="font-semibold text-slate-900 break-all">{p.fileName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {p.detectedTitle || 'Judul A1 tidak ditemukan'}
                      </p>
                      {p.warnings.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-700">
                          {p.warnings.slice(0, 2).map((w, i) => (
                            <li key={i} className="flex items-start gap-1">
                              <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                              <span>{w}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="number"
                          min={2020}
                          max={2040}
                          value={p.confirmYear}
                          onChange={(e) =>
                            updatePreviewPeriod(p.tempId, {
                              confirmYear: Number(e.target.value) || p.detectedYear,
                            })
                          }
                          aria-label="Tahun"
                          className="w-[74px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono tabular-nums"
                        />
                        <select
                          value={p.confirmMonth}
                          onChange={(e) =>
                            updatePreviewPeriod(p.tempId, {
                              confirmMonth: Number(e.target.value),
                            })
                          }
                          aria-label="Bulan"
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          {MONTH_NAMES_ID.map((name, idx) => (
                            <option key={name} value={idx + 1}>
                              {idx + 1} - {name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={p.confirmWeek}
                          onChange={(e) =>
                            updatePreviewPeriod(p.tempId, {
                              confirmWeek: e.target.value as WeekLabel,
                            })
                          }
                          aria-label="Label minggu"
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          {(Object.keys(WEEK_LABELS) as WeekLabel[]).map((wk) => (
                            <option key={wk} value={wk}>
                              {WEEK_LABELS[wk]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      {p.isOverwrite ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold">
                          Menimpa Data Lama
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200 px-2.5 py-0.5 text-[11px] font-semibold">
                          Baru
                        </span>
                      )}
                    </td>

                    {SURVEY_LEVELS.map((lvl) => {
                      const s = p.dataset.sheetSummaries[lvl];
                      return (
                        <td
                          key={lvl}
                          className="px-2 py-3 text-center font-mono tabular-nums"
                        >
                          {s.found ? (
                            <span className="text-slate-800 font-semibold">{s.rowCount}</span>
                          ) : (
                            <span className="text-rose-600 font-semibold">—</span>
                          )}
                        </td>
                      );
                    })}

                    <td className="px-3 py-3 text-center font-mono tabular-nums font-semibold text-teal-700">
                      {p.dataset.aliasMatchCount}
                    </td>

                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => removePreview(p.tempId)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        aria-label="Hapus dari daftar preview"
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

      {/* Daftar Periode Tersimpan per Tahun */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Periode Tersimpan ({datasets.length})
          </h2>
          {datasets.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset ke Data Kosong
            </button>
          )}
        </div>

        {datasets.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada periode yang tersimpan di perangkat ini.
          </div>
        ) : (
          availableYears.map((yr) => {
            const yearItems = datasets
              .filter((d) => d.year === yr)
              .sort((a, b) => a.month - b.month || b.weekLabel.localeCompare(a.weekLabel));
            if (yearItems.length === 0) return null;

            const filledMonthsSet = new Set(yearItems.map((i) => i.month));

            return (
              <div
                key={yr}
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white"
              >
                <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
                      Tahun {yr}
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-slate-500 font-medium">
                        {filledMonthsSet.size}/12 bulan lengkap
                      </span>
                    </h3>
                  </div>

                  {/* Mini strip Jan–Des */}
                  <div className="flex flex-wrap items-center gap-1">
                    {MONTH_SHORT_ID.map((mName, idx) => {
                      const m = idx + 1;
                      const filled = filledMonthsSet.has(m);
                      return (
                        <button
                          key={mName}
                          type="button"
                          disabled={!filled}
                          onClick={() => onViewPeriodInDashboard(yr, m)}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                            filled
                              ? 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 cursor-pointer'
                              : 'bg-slate-50 text-slate-300 border border-slate-200/70 cursor-default'
                          }`}
                        >
                          {mName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="matrix-scroll overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70">
                        <th className="px-5 py-2.5 text-left font-semibold text-slate-600">Periode</th>
                        <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Sumber File</th>
                        <th className="px-3 py-2.5 text-center font-semibold text-slate-600">
                          Baris / Level
                        </th>
                        <th className="px-3 py-2.5 text-left font-semibold text-slate-600">
                          Diunggah
                        </th>
                        <th className="px-5 py-2.5 text-right font-semibold text-slate-600">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {yearItems.map((ds) => (
                        <tr key={ds.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            {MONTH_NAMES_ID[ds.month - 1]} {ds.year}
                            <span className="ml-2 font-mono text-[11px] font-medium text-slate-500">
                              {ds.weekLabel}
                            </span>
                            {ds.isSimulated && (
                              <span className="ml-2 text-[11px] font-medium text-teal-700">
                                · Simulasi
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-600 max-w-[260px] truncate" title={ds.sourceFileName}>
                            {ds.sourceFileName}
                          </td>
                          <td className="px-3 py-3 text-center font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                            {SURVEY_LEVELS.map((l) => `${l}:${ds.sheetSummaries[l]?.rowCount ?? 0}`).join(' · ')}
                          </td>
                          <td className="px-3 py-3 text-slate-500 whitespace-nowrap tabular-nums">
                            {new Date(ds.uploadedAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onViewPeriodInDashboard(ds.year, ds.month)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Lihat di Dashboard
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

      {/* Delete Period Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Hapus Periode Data?"
        message={
          pendingDelete
            ? `Data ${MONTH_NAMES_ID[pendingDelete.month - 1]} ${pendingDelete.year} (${pendingDelete.weekLabel}) akan dihapus permanen${
                cloudConfigured && !pendingDelete.isSimulated
                  ? ' dari database Supabase (entries, notes, periods) dan cache lokal browser.'
                  : ' dari penyimpanan lokal browser.'
              }`
            : ''
        }
        confirmLabel="Hapus Periode"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) {
            const target = pendingDelete;
            setPendingDelete(null);
            await onDeleteDataset(target.id);
          }
        }}
      />

      {/* Reset All Dialog */}
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset ke Data Kosong?"
        message="Seluruh data simulasi dan file yang tersimpan di penyimpanan lokal browser akan dihapus. Pastikan Anda sudah melakukan backup .json jika diperlukan."
        confirmLabel="Reset Semua Data"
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
