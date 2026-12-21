import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Grid3X3,
  LayoutDashboard,
  LineChart,
  Menu,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import {
  HarmonizationRow,
  MONTH_NAMES_ID,
  NavPage,
  PeriodDataset,
} from './types/price';
import {
  KalbarGeomeanMode,
  ShpbMonthDataset,
  ShpbNavPage,
  ShpbRowAdjustment,
} from './types/shpb';
import { dataRepository } from './services/dataRepository';
import { shpbRepository } from './services/shpbRepository';
import { generateSimulatedYear2026 } from './data/mockYearData';
import { generateSimulatedShpbYear2026 } from './data/mockShpbYear';
import {
  getCommodityNameMap,
  selectPrimaryMonthlyDatasets,
} from './utils/analytics';
import {
  applyAdjustmentsToRows,
  buildKalbarCommoditySummaries,
} from './utils/shpbAnalytics';
import { makeShpbPeriodId } from './utils/shpbParser';
import { DashboardView } from './components/DashboardView';
import { HarmonizationMatrixView } from './components/HarmonizationMatrixView';
import { TimeSeriesView } from './components/TimeSeriesView';
import { UploadManageView } from './components/UploadManageView';
import { ShpbKalbarView } from './components/shpb/ShpbKalbarView';
import { ShpbRespondentsView } from './components/shpb/ShpbRespondentsView';
import { ShpbMatrixView } from './components/shpb/ShpbMatrixView';
import { ShpbSeriesView } from './components/shpb/ShpbSeriesView';
import { ShpbUploadView } from './components/shpb/ShpbUploadView';
import { DetailDrawer } from './components/DetailDrawer';
import { Toast, ToastMessage } from './components/Toast';

type ActivePage = NavPage | ShpbNavPage;

interface NavItem {
  id: ActivePage;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const HARMONIZATION_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard Ringkasan', icon: LayoutDashboard },
  { id: 'matrix', label: 'Matriks Harmonisasi', icon: GitCompareArrows },
  { id: 'timeseries', label: 'Time-Series Jan–Des', icon: Activity },
  { id: 'upload', label: 'Upload & Kelola', icon: UploadCloud },
];

const SHPB_NAV: NavItem[] = [
  { id: 'shpb-kalbar', label: 'RH Level Kalbar (6100)', icon: BarChart3 },
  { id: 'shpb-respondents', label: 'Detail Responden & Adjust RH', icon: Users },
  { id: 'shpb-matrix', label: 'Matriks RH 14 Kab/Kota', icon: Grid3X3 },
  { id: 'shpb-series', label: 'Series & Stabilitas Jan–Des', icon: LineChart },
  { id: 'shpb-upload', label: 'Upload & Kelola Data SHPB', icon: UploadCloud },
];

const ALL_NAV_ITEMS: NavItem[] = [...HARMONIZATION_NAV, ...SHPB_NAV];

function isShpbPage(page: ActivePage): page is ShpbNavPage {
  return page.startsWith('shpb-');
}

export default function App() {
  // ===== Modul 1: Harmonisasi Harga =====
  const [datasets, setDatasets] = useState<PeriodDataset[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // ===== Modul 2: Analisis RH SHPB =====
  const [shpbMonths, setShpbMonths] = useState<ShpbMonthDataset[]>([]);
  const [shpbAdjustments, setShpbAdjustments] = useState<ShpbRowAdjustment[]>([]);
  const [shpbLoading, setShpbLoading] = useState(true);
  const [shpbTolerance, setShpbTolerance] = useState(0.005);
  const [shpbExtremePct, setShpbExtremePct] = useState(10);
  const [shpbGeomeanMode, setShpbGeomeanMode] =
    useState<KalbarGeomeanMode>('OBSERVATION');
  const [shpbFilterKom, setShpbFilterKom] = useState('');
  const [shpbFilterKab, setShpbFilterKab] = useState('');

  // ===== Navigasi & Global Period =====
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openGroupHarm, setOpenGroupHarm] = useState(true);
  const [openGroupShpb, setOpenGroupShpb] = useState(true);

  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedMonth, setSelectedMonth] = useState(12);

  // Shared cross-page focus state (Modul 1)
  const [selectedCommodityId, setSelectedCommodityId] = useState(5);
  const [selectedRegionCode, setSelectedRegionCode] = useState('6100');

  const [drawerRow, setDrawerRow] = useState<HarmonizationRow | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const inShpbModule = isShpbPage(activePage);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = String(Date.now());
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  // Load Modul 1 data
  useEffect(() => {
    let active = true;
    dataRepository
      .listAll()
      .then((list) => {
        if (!active) return;
        setDatasets(list);
        if (list.length > 0) {
          setSelectedYear(list[0].year);
          setSelectedMonth(list[0].month);
        }
      })
      .catch(() => {
        if (active) notify('error', 'Gagal memuat penyimpanan lokal Modul Harmonisasi.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [notify]);

  // Load Modul 2 (SHPB) data
  useEffect(() => {
    let active = true;
    Promise.all([shpbRepository.listMonths(), shpbRepository.listAdjustments()])
      .then(([months, adjustments]) => {
        if (!active) return;
        setShpbMonths(months);
        setShpbAdjustments(adjustments);
      })
      .catch(() => {
        if (active) notify('error', 'Gagal memuat penyimpanan lokal Modul Analisis RH SHPB.');
      })
      .finally(() => {
        if (active) setShpbLoading(false);
      });
    return () => {
      active = false;
    };
  }, [notify]);

  // ===== Derived state: Shared Years =====
  const availableYears = useMemo(() => {
    const yrs = new Set<number>([
      ...datasets.map((d) => d.year),
      ...shpbMonths.map((m) => m.tahun),
      selectedYear,
      2026,
    ]);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [datasets, shpbMonths, selectedYear]);

  // ===== Derived state: Modul 1 =====
  const monthlyDatasets = useMemo(
    () => selectPrimaryMonthlyDatasets(datasets, selectedYear),
    [datasets, selectedYear]
  );

  const activeDataset = monthlyDatasets[selectedMonth] ?? null;

  const commodityNameMap = useMemo(
    () => getCommodityNameMap(datasets),
    [datasets]
  );

  const isDemoActive = useMemo(
    () => datasets.length > 0 && datasets.some((d) => d.isSimulated),
    [datasets]
  );

  // ===== Derived state: Modul 2 (SHPB) =====
  const shpbAdjByPeriod = useMemo(() => {
    const map: Record<string, Record<string, ShpbRowAdjustment>> = {};
    for (const adj of shpbAdjustments) {
      if (!map[adj.periodId]) map[adj.periodId] = {};
      map[adj.periodId][adj.rowKey] = adj;
    }
    return map;
  }, [shpbAdjustments]);

  const shpbYearDatasets = useMemo(() => {
    const map: Record<number, ShpbMonthDataset> = {};
    for (const m of shpbMonths) {
      if (m.tahun === selectedYear) {
        map[m.bulan] = m;
      }
    }
    return map;
  }, [shpbMonths, selectedYear]);

  const activeShpbPeriodId = makeShpbPeriodId(selectedYear, selectedMonth);
  const activeShpbDataset = shpbYearDatasets[selectedMonth] ?? null;

  const activeShpbEffectiveRows = useMemo(() => {
    if (!activeShpbDataset) return [];
    return applyAdjustmentsToRows(
      activeShpbDataset.rows,
      shpbAdjByPeriod[activeShpbDataset.id] ?? {},
      shpbTolerance,
      shpbExtremePct
    );
  }, [activeShpbDataset, shpbAdjByPeriod, shpbTolerance, shpbExtremePct]);

  const activeShpbSummaries = useMemo(
    () =>
      buildKalbarCommoditySummaries(
        activeShpbEffectiveRows,
        shpbTolerance,
        shpbGeomeanMode
      ),
    [activeShpbEffectiveRows, shpbTolerance, shpbGeomeanMode]
  );

  const isShpbDemoActive = useMemo(
    () => shpbMonths.length > 0 && shpbMonths.some((m) => m.isSimulated),
    [shpbMonths]
  );

  // ===== Handlers: Modul 1 =====
  const refreshDatasets = useCallback(async () => {
    const list = await dataRepository.listAll();
    setDatasets(list);
    return list;
  }, []);

  const handleSaveDatasets = useCallback(
    async (items: PeriodDataset[]) => {
      await dataRepository.upsertMany(items);
      await refreshDatasets();
      if (items.length > 0) {
        const latest = [...items].sort((a, b) =>
          b.year !== a.year ? b.year - a.year : b.month - a.month
        )[0];
        setSelectedYear(latest.year);
        setSelectedMonth(latest.month);
      }
    },
    [refreshDatasets]
  );

  const handleDeleteDataset = useCallback(
    async (id: string) => {
      await dataRepository.deleteById(id);
      await refreshDatasets();
    },
    [refreshDatasets]
  );

  const handleLoadDemo = useCallback(async () => {
    const demo = generateSimulatedYear2026();
    await dataRepository.upsertMany(demo);
    await refreshDatasets();
    setSelectedYear(2026);
    setSelectedMonth(12);
    setSelectedCommodityId(5);
    setSelectedRegionCode('6100');
    notify(
      'success',
      'Data simulasi Januari–Desember 2026 (12 bulan, 39 komoditas, 15 wilayah) berhasil dimuat.'
    );
  }, [refreshDatasets, notify]);

  const handleResetAll = useCallback(async () => {
    await dataRepository.clearAll();
    setDatasets([]);
    setDrawerRow(null);
    notify('info', 'Seluruh data lokal Harmonisasi Harga telah dikosongkan.');
  }, [notify]);

  const handleSaveNote = useCallback(
    async (commodityId: number, regionCode: string, note: string) => {
      if (!activeDataset) return;
      const key = `${commodityId}:${regionCode}`;
      const existing = activeDataset.records[key];
      const nextRecord = existing
        ? { ...existing, customNote: note }
        : {
            commodityId,
            commodityName: commodityNameMap[commodityId] || `Komoditas #${commodityId}`,
            regionCode,
            levels: {},
            notes: {},
            customNote: note,
          };

      const updated: PeriodDataset = {
        ...activeDataset,
        records: {
          ...activeDataset.records,
          [key]: nextRecord,
        },
      };

      await dataRepository.upsert(updated);
      await refreshDatasets();

      setDrawerRow((prev) =>
        prev && prev.commodityId === commodityId && prev.regionCode === regionCode
          ? { ...prev, customNote: note }
          : prev
      );

      notify('success', note ? 'Catatan berhasil disimpan.' : 'Catatan berhasil dihapus.');
    },
    [activeDataset, commodityNameMap, refreshDatasets, notify]
  );

  const handleViewPeriodInDashboard = (year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
    setActivePage('dashboard');
    setMobileMenuOpen(false);
  };

  const handleInspectConflict = (row: HarmonizationRow) => {
    setSelectedCommodityId(row.commodityId);
    setSelectedRegionCode(row.regionCode);
    setActivePage('matrix');
  };

  const handleOpenTimeSeriesFromDrawer = (commodityId: number, regionCode: string) => {
    setSelectedCommodityId(commodityId);
    setSelectedRegionCode(regionCode);
    setDrawerRow(null);
    setActivePage('timeseries');
  };

  // ===== Handlers: Modul 2 (SHPB) =====
  const refreshShpb = useCallback(async () => {
    const [months, adjustments] = await Promise.all([
      shpbRepository.listMonths(),
      shpbRepository.listAdjustments(),
    ]);
    setShpbMonths(months);
    setShpbAdjustments(adjustments);
  }, []);

  const handleShpbSaveUploads = useCallback(
    async (items: ShpbMonthDataset[], resetPeriodIds: string[]) => {
      await shpbRepository.upsertMonths(items);
      for (const pid of resetPeriodIds) {
        await shpbRepository.deleteAdjustmentsByPeriod(pid);
      }
      await refreshShpb();
      if (items.length > 0) {
        const latest = [...items].sort((a, b) =>
          b.tahun !== a.tahun ? b.tahun - a.tahun : b.bulan - a.bulan
        )[0];
        setSelectedYear(latest.tahun);
        setSelectedMonth(latest.bulan);
      }
    },
    [refreshShpb]
  );

  const handleShpbRestoreBackup = useCallback(
    async (months: ShpbMonthDataset[], adjustments: ShpbRowAdjustment[]) => {
      await shpbRepository.clearAll();
      await shpbRepository.upsertMonths(months);
      if (adjustments.length > 0) {
        await shpbRepository.upsertAdjustments(adjustments);
      }
      await refreshShpb();
      if (months.length > 0) {
        const latest = [...months].sort((a, b) =>
          b.tahun !== a.tahun ? b.tahun - a.tahun : b.bulan - a.bulan
        )[0];
        setSelectedYear(latest.tahun);
        setSelectedMonth(latest.bulan);
      }
    },
    [refreshShpb]
  );

  const handleShpbDeleteMonth = useCallback(
    async (periodId: string) => {
      await shpbRepository.deleteMonth(periodId, true);
      await refreshShpb();
    },
    [refreshShpb]
  );

  const handleShpbLoadDemo = useCallback(async () => {
    const demo = generateSimulatedShpbYear2026();
    await shpbRepository.upsertMonths(demo);
    await refreshShpb();
    setSelectedYear(2026);
    setSelectedMonth(12);
    setShpbFilterKom('');
    setShpbFilterKab('');
    notify(
      'success',
      'Data simulasi SHPB Januari–Desember 2026 (12 bulan, 14 kab/kota, 32 komoditas) berhasil dimuat.'
    );
  }, [refreshShpb, notify]);

  const handleShpbResetAll = useCallback(async () => {
    await shpbRepository.clearAll();
    setShpbMonths([]);
    setShpbAdjustments([]);
    setShpbFilterKom('');
    setShpbFilterKab('');
    notify('info', 'Seluruh data lokal Analisis RH SHPB telah dikosongkan.');
  }, [notify]);

  const handleShpbUpsertAdjustment = useCallback(
    async (adj: ShpbRowAdjustment) => {
      await shpbRepository.upsertAdjustment(adj);
      const next = await shpbRepository.listAdjustments();
      setShpbAdjustments(next);
    },
    []
  );

  const handleShpbResetRowAdjustment = useCallback(
    async (rowKey: string) => {
      const id = `${activeShpbPeriodId}::${rowKey}`;
      await shpbRepository.deleteAdjustment(id);
      const next = await shpbRepository.listAdjustments();
      setShpbAdjustments(next);
    },
    [activeShpbPeriodId]
  );

  const handleShpbResetAllAdjustments = useCallback(async () => {
    await shpbRepository.deleteAdjustmentsByPeriod(activeShpbPeriodId);
    const next = await shpbRepository.listAdjustments();
    setShpbAdjustments(next);
  }, [activeShpbPeriodId]);

  const handleShpbViewRespondents = (kodeKom: string, kodeKab = '') => {
    setShpbFilterKom(kodeKom);
    setShpbFilterKab(kodeKab);
    setActivePage('shpb-respondents');
  };

  const handleShpbSelectMatrixCell = (kodeKom: string, kodeKab: string) => {
    setShpbFilterKom(kodeKom);
    setShpbFilterKab(kodeKab);
    setActivePage('shpb-respondents');
  };

  const handleShpbOpenAnalysis = (tahun: number, bulan: number) => {
    setSelectedYear(tahun);
    setSelectedMonth(bulan);
    setActivePage('shpb-kalbar');
    setMobileMenuOpen(false);
  };

  const activeNavLabel =
    ALL_NAV_ITEMS.find((i) => i.id === activePage)?.label ?? 'Dashboard Ringkasan';
  const activeModuleLabel = inShpbModule
    ? 'Analisis RH SHPB'
    : 'Harmonisasi Harga';
  const isCurrentViewLoading = inShpbModule ? shpbLoading : isLoading;

  const renderSidebarGroup = (
    title: string,
    items: NavItem[],
    isOpen: boolean,
    onToggle: () => void,
    isMobile: boolean
  ) => (
    <div className="space-y-1">
      {(!sidebarCollapsed || isMobile) ? (
        <button
          type="button"
          onClick={onToggle}
          className="flex w-full items-center justify-between px-3 py-1.5 text-[11px] font-bold tracking-wider uppercase text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <span className="truncate">{title}</span>
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          )}
        </button>
      ) : (
        <div className="mx-3 my-2 h-px bg-slate-300" />
      )}

      {(isOpen || (sidebarCollapsed && !isMobile)) &&
        items.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActivePage(item.id);
                if (isMobile) setMobileMenuOpen(false);
              }}
              title={sidebarCollapsed && !isMobile ? `${title} · ${item.label}` : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-teal-50 text-teal-900 font-semibold border border-teal-200/80'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 border border-transparent'
              } ${sidebarCollapsed && !isMobile ? 'justify-center px-0' : ''}`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-teal-800' : 'text-slate-500'
                }`}
              />
              {(!sidebarCollapsed || isMobile) && (
                <span className="truncate">{item.label}</span>
              )}
            </button>
          );
        })}
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-white text-slate-950">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-slate-200 bg-slate-50/80 sticky top-0 h-screen shrink-0 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[258px]'
        }`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          {!sidebarCollapsed ? (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-slate-900">
                Harmonisasi Harga
              </div>
              <div className="truncate text-[11px] font-medium text-teal-700 font-mono tabular-nums">
                Kalbar · 6100
              </div>
            </div>
          ) : (
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold text-white font-mono">
              61
            </div>
          )}
        </div>

        {/* Navigation: 2 Major Collapsible Modules */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {renderSidebarGroup(
            'Harmonisasi Harga',
            HARMONIZATION_NAV,
            openGroupHarm,
            () => setOpenGroupHarm((v) => !v),
            false
          )}
          {renderSidebarGroup(
            'Analisis RH SHPB',
            SHPB_NAV,
            openGroupShpb,
            () => setOpenGroupShpb((v) => !v),
            false
          )}
        </nav>

        {/* Collapse Button */}
        <div className="border-t border-slate-200 p-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Ciutkan Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-900/35"
            aria-label="Tutup menu navigasi"
          />
          <aside className="relative z-10 flex h-full w-72 flex-col bg-white border-r border-slate-200 shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <div>
                <div className="text-sm font-bold text-slate-900">Harmonisasi Harga</div>
                <div className="text-[11px] font-medium text-teal-700 font-mono">
                  Kalbar · 6100
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-5">
              {renderSidebarGroup(
                'Harmonisasi Harga',
                HARMONIZATION_NAV,
                openGroupHarm,
                () => setOpenGroupHarm((v) => !v),
                true
              )}
              {renderSidebarGroup(
                'Analisis RH SHPB',
                SHPB_NAV,
                openGroupShpb,
                () => setOpenGroupShpb((v) => !v),
                true
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Slim Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur-xs px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden lg:inline font-medium text-slate-600 whitespace-nowrap">
                {activeModuleLabel}
              </span>
              <span className="hidden lg:inline text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="truncate font-bold text-slate-950 whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Pilih tahun aktif"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold font-mono tabular-nums text-slate-900 hover:border-teal-600 focus:border-teal-700 cursor-pointer"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              aria-label="Pilih bulan aktif"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 hover:border-teal-600 focus:border-teal-700 cursor-pointer"
            >
              {MONTH_NAMES_ID.map((name, idx) => {
                const m = idx + 1;
                const filled = inShpbModule
                  ? Boolean(shpbYearDatasets[m])
                  : Boolean(monthlyDatasets[m]);
                return (
                  <option key={name} value={m}>
                    {name}
                    {filled ? '' : ' (Kosong)'}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => setActivePage(inShpbModule ? 'shpb-upload' : 'upload')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">
                {inShpbModule ? 'Upload SHPB' : 'Upload Excel'}
              </span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </header>

        {/* Demo Mode Banner — Modul 1 */}
        {!inShpbModule && !isLoading && isDemoActive && (
          <div className="border-b border-teal-200 bg-teal-50/80 px-4 py-2 sm:px-5 lg:px-6">
            <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs font-medium">
              <div className="flex items-center gap-2 text-teal-950">
                <Sparkles className="h-3.5 w-3.5 text-teal-800 shrink-0" />
                <span>
                  Sedang menampilkan <strong>Data Simulasi Harmonisasi Jan–Des 2026</strong>. Unggah file <span className="font-mono">.xlsx</span> asli untuk mengganti atau menambah periode.
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 font-semibold text-teal-900 hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Demo
              </button>
            </div>
          </div>
        )}

        {/* Demo Mode Banner — Modul 2 (SHPB) */}
        {inShpbModule && !shpbLoading && isShpbDemoActive && (
          <div className="border-b border-teal-200 bg-teal-50/80 px-4 py-2 sm:px-5 lg:px-6">
            <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs font-medium">
              <div className="flex items-center gap-2 text-teal-950">
                <Sparkles className="h-3.5 w-3.5 text-teal-800 shrink-0" />
                <span>
                  Sedang menampilkan <strong>Data Simulasi SHPB Jan–Des 2026</strong>. Unggah file ekspor <span className="font-mono">t50</span> (<span className="font-mono">.xlsx/.csv</span>) asli untuk analisis riil.
                </span>
              </div>
              <button
                type="button"
                onClick={handleShpbResetAll}
                className="inline-flex items-center gap-1 font-semibold text-teal-900 hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Demo SHPB
              </button>
            </div>
          </div>
        )}

        {/* Active Page Viewport — Seamless Full-Window Width */}
        <main className="w-full flex-1 bg-white px-4 py-5 sm:px-5 lg:px-6">
          {isCurrentViewLoading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200/70" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : activePage === 'dashboard' ? (
            <DashboardView
              year={selectedYear}
              activeMonth={selectedMonth}
              activeDataset={activeDataset}
              monthlyDatasets={monthlyDatasets}
              commodityNameMap={commodityNameMap}
              hasAnyData={datasets.length > 0}
              onLoadDemo={handleLoadDemo}
              onGoToUpload={() => setActivePage('upload')}
              onInspectConflict={handleInspectConflict}
              onGoToMatrix={() => setActivePage('matrix')}
            />
          ) : activePage === 'matrix' ? (
            <HarmonizationMatrixView
              year={selectedYear}
              activeMonth={selectedMonth}
              activeDataset={activeDataset}
              commodityNameMap={commodityNameMap}
              selectedCommodityId={selectedCommodityId}
              selectedRegionCode={selectedRegionCode}
              onChangeCommodityId={setSelectedCommodityId}
              onChangeRegionCode={setSelectedRegionCode}
              onSelectRow={setDrawerRow}
              onSaveNote={handleSaveNote}
              onGoToUpload={() => setActivePage('upload')}
            />
          ) : activePage === 'timeseries' ? (
            <TimeSeriesView
              year={selectedYear}
              monthlyDatasets={monthlyDatasets}
              commodityNameMap={commodityNameMap}
              hasAnyData={datasets.length > 0}
              selectedCommodityId={selectedCommodityId}
              selectedRegionCode={selectedRegionCode}
              onChangeCommodityId={setSelectedCommodityId}
              onChangeRegionCode={setSelectedRegionCode}
              onGoToUpload={() => setActivePage('upload')}
            />
          ) : activePage === 'upload' ? (
            <UploadManageView
              datasets={datasets}
              selectedYear={selectedYear}
              onSaveDatasets={handleSaveDatasets}
              onDeleteDataset={handleDeleteDataset}
              onLoadDemo={handleLoadDemo}
              onResetAll={handleResetAll}
              onViewPeriodInDashboard={handleViewPeriodInDashboard}
              onNotify={notify}
            />
          ) : activePage === 'shpb-kalbar' ? (
            <ShpbKalbarView
              tahun={selectedYear}
              bulan={selectedMonth}
              hasAnyData={shpbMonths.length > 0}
              hasActiveMonth={Boolean(activeShpbDataset)}
              summaries={activeShpbSummaries}
              tolerance={shpbTolerance}
              extremePct={shpbExtremePct}
              geomeanMode={shpbGeomeanMode}
              onChangeTolerance={setShpbTolerance}
              onChangeExtremePct={setShpbExtremePct}
              onChangeGeomeanMode={setShpbGeomeanMode}
              onViewRespondents={handleShpbViewRespondents}
              onGoToUpload={() => setActivePage('shpb-upload')}
              onLoadDemo={handleShpbLoadDemo}
            />
          ) : activePage === 'shpb-respondents' ? (
            <ShpbRespondentsView
              periodId={activeShpbPeriodId}
              tahun={selectedYear}
              bulan={selectedMonth}
              hasActiveMonth={Boolean(activeShpbDataset)}
              effectiveRows={activeShpbEffectiveRows}
              filterKom={shpbFilterKom}
              filterKab={shpbFilterKab}
              tolerance={shpbTolerance}
              extremePct={shpbExtremePct}
              geomeanMode={shpbGeomeanMode}
              onChangeFilterKom={setShpbFilterKom}
              onChangeFilterKab={setShpbFilterKab}
              onUpsertAdjustment={handleShpbUpsertAdjustment}
              onResetRowAdjustment={handleShpbResetRowAdjustment}
              onResetAllAdjustments={handleShpbResetAllAdjustments}
              onNotify={notify}
              onGoToUpload={() => setActivePage('shpb-upload')}
            />
          ) : activePage === 'shpb-matrix' ? (
            <ShpbMatrixView
              tahun={selectedYear}
              bulan={selectedMonth}
              hasActiveMonth={Boolean(activeShpbDataset)}
              summaries={activeShpbSummaries}
              tolerance={shpbTolerance}
              onSelectCell={handleShpbSelectMatrixCell}
              onNotify={notify}
              onGoToUpload={() => setActivePage('shpb-upload')}
            />
          ) : activePage === 'shpb-series' ? (
            <ShpbSeriesView
              tahun={selectedYear}
              yearDatasets={shpbYearDatasets}
              adjustmentsByPeriod={shpbAdjByPeriod}
              tolerance={shpbTolerance}
              extremePct={shpbExtremePct}
              geomeanMode={shpbGeomeanMode}
              onGoToUpload={() => setActivePage('shpb-upload')}
            />
          ) : (
            <ShpbUploadView
              months={shpbMonths}
              adjustments={shpbAdjustments}
              selectedYear={selectedYear}
              tolerance={shpbTolerance}
              extremePct={shpbExtremePct}
              onSaveUploads={handleShpbSaveUploads}
              onRestoreBackup={handleShpbRestoreBackup}
              onDeleteMonth={handleShpbDeleteMonth}
              onLoadDemo={handleShpbLoadDemo}
              onResetAll={handleShpbResetAll}
              onOpenAnalysis={handleShpbOpenAnalysis}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Global Detail Drawer (Modul 1) */}
      <DetailDrawer
        row={drawerRow}
        year={selectedYear}
        activeMonth={selectedMonth}
        monthlyDatasets={monthlyDatasets}
        onClose={() => setDrawerRow(null)}
        onSaveNote={handleSaveNote}
        onOpenTimeSeries={handleOpenTimeSeriesFromDrawer}
      />

      {/* Global Toast */}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
