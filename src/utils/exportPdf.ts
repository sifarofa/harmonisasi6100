import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  HarmonizationRow,
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  TimeSeriesSummary,
} from '../types/price';
import {
  HARMONIZATION_STATUS_META,
  STABILITY_PATTERN_META,
} from './analytics';
import {
  SHPB_STABILITY_META,
  ShpbEffectiveRow,
  ShpbKalbarCommoditySummary,
  ShpbMatrixDisplayMode,
  ShpbSeriesSummary,
} from '../types/shpb';
import { REGENCY_REGIONS } from '../constants/regions';
import { formatRh, formatRupiah, formatSignedPct } from './shpbAnalytics';

const TEAL_DARK: [number, number, number] = [15, 118, 110];
const SLATE_TEXT: [number, number, number] = [15, 23, 42];
const SLATE_MUTED: [number, number, number] = [100, 116, 139];

function applyPdfChrome(
  doc: jsPDF,
  title: string,
  subtitle: string,
  methodLine?: string
) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEAL_DARK);
    doc.text('BPS PROVINSI KALIMANTAN BARAT (6100)', 14, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`Dicetak: ${printDate}`, pageWidth - 14, 11, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(title, 14, 17);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(subtitle, 14, 22);

    if (methodLine) {
      doc.setFontSize(7.5);
      doc.text(methodLine, 14, 26.2);
    }

    // Thin divider line
    doc.setDrawColor(226, 232, 240);
    doc.line(14, methodLine ? 28.5 : 24.5, pageWidth - 14, methodLine ? 28.5 : 24.5);

    // Footer
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Harmonisasi Harga & Analisis RH SHPB Kalbar (6100)`,
      14,
      pageHeight - 7
    );
    doc.text(
      `Halaman ${i} dari ${pageCount}`,
      pageWidth - 14,
      pageHeight - 7,
      { align: 'right' }
    );
  }
}

const SHPB_METHOD_TEXT =
  'Metode: Geomean Harga Bulan Berjalan ÷ Geomean Harga Bulan Sebelum × 100 (kolom RH file diabaikan)';

/* ============================================================
 * MODUL 1: HARMONISASI HARGA (PDF)
 * ============================================================ */

export function exportHarmonizationDashboardPdf(
  year: number,
  month: number,
  kpiLines: Array<[string, string]>,
  levelDist: Array<{ level: string; Naik: number; Stabil: number; Turun: number }>,
  priorityRows: HarmonizationRow[]
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  autoTable(doc, {
    startY: 30,
    head: [['Indikator Ringkasan', 'Nilai']],
    body: kpiLines,
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    margin: { left: 14, right: 14 },
  });

  const afterKpi = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: afterKpi,
    head: [['Level Survei', 'Naik', 'Stabil', 'Turun']],
    body: levelDist.map((d) => [d.level, d.Naik, d.Stabil, d.Turun]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 8.5 },
    styles: { fontSize: 8.5, halign: 'center' },
    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
    margin: { left: 14, right: 14 },
  });

  const afterDist = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: afterDist,
    head: [['Komoditas', 'Wilayah', 'Status', 'Naik', 'Stabil', 'Turun']],
    body: priorityRows.slice(0, 25).map((r) => [
      r.commodityName,
      `${r.regionCode} ${r.regionName}`,
      HARMONIZATION_STATUS_META[r.status].label,
      r.naikCount,
      r.stabilCount,
      r.turunCount,
    ]),
    theme: 'striped',
    headStyles: { fillColor: TEAL_DARK, fontSize: 8 },
    styles: { fontSize: 7.5 },
    margin: { left: 14, right: 14, bottom: 14 },
  });

  applyPdfChrome(
    doc,
    'Ringkasan Harmonisasi Harga Lintas Survei',
    `Periode: ${MONTH_NAMES_ID[month - 1]} ${year} · Provinsi Kalimantan Barat (6100)`
  );
  doc.save(`Dashboard-Harmonisasi-Kalbar-${year}-${String(month).padStart(2, '0')}.pdf`);
}

export function exportHarmonizationMatrixPdf(
  rows: HarmonizationRow[],
  year: number,
  month: number
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const provRows = rows.filter((r) => r.isProvince);

  autoTable(doc, {
    startY: 30,
    head: [['No', 'Komoditas', 'Status Keselarasan', 'HK', 'HPB', 'SHP', 'HD', 'HKD', 'Catatan']],
    body: provRows.map((r) => [
      r.commodityId,
      r.commodityName,
      HARMONIZATION_STATUS_META[r.status].label,
      r.levels.HK.covered ? r.levels.HK.direction ?? '-' : 'N/A',
      r.levels.HPB.covered ? r.levels.HPB.direction ?? '-' : 'N/A',
      r.levels.SHP.covered ? r.levels.SHP.direction ?? '-' : 'N/A',
      r.levels.HD.covered ? r.levels.HD.direction ?? '-' : 'N/A',
      r.levels.HKD.covered ? r.levels.HKD.direction ?? '-' : 'N/A',
      r.customNote || r.combinedNotes[0] || '',
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 55 },
      2: { halign: 'center', cellWidth: 28 },
      8: { cellWidth: 70 },
    },
    margin: { left: 14, right: 14, bottom: 14 },
  });

  applyPdfChrome(
    doc,
    'Matriks Harmonisasi Harga Kalbar (6100)',
    `Periode: ${MONTH_NAMES_ID[month - 1]} ${year} · Ringkasan 5 Level Survei (HK, HPB, SHP, HD, HKD)`
  );
  doc.save(`Matriks-Harmonisasi-Kalbar-${year}-${String(month).padStart(2, '0')}.pdf`);
}

export function exportHarmonizationSeriesPdf(
  series: TimeSeriesSummary[],
  year: number,
  level: string,
  regionName: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  autoTable(doc, {
    startY: 30,
    head: [['No', 'Komoditas', ...MONTH_SHORT_ID, 'N/S/T', 'Pola Stabilitas']],
    body: series.map((s) => [
      s.commodityId,
      s.commodityName,
      ...s.months.map((m) => m.direction ?? '-'),
      `${s.naikCount}/${s.stabilCount}/${s.turunCount}`,
      STABILITY_PATTERN_META[s.pattern].shortLabel,
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 6.5, halign: 'center' },
    styles: { fontSize: 6.2, cellPadding: 1.5, halign: 'center' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { halign: 'left', cellWidth: 48 },
      14: { cellWidth: 16 },
      15: { cellWidth: 26 },
    },
    margin: { left: 14, right: 14, bottom: 14 },
  });

  applyPdfChrome(
    doc,
    `Matriks Stabilitas Time-Series ${level} (${year})`,
    `Wilayah: ${regionName} · Periode Januari–Desember ${year}`
  );
  doc.save(`Stabilitas-${level}-${year}.pdf`);
}

/* ============================================================
 * MODUL 2: ANALISIS RH SHPB (PDF)
 * ============================================================ */

export function exportShpbKalbarPdf(
  rows: ShpbKalbarCommoditySummary[],
  tahun: number,
  bulan: number,
  tolerance: number
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  autoTable(doc, {
    startY: 32,
    head: [[
      'Kode',
      'Komoditas',
      'Obs',
      'Kab/Kota',
      'Geomean Prev',
      'Geomean Curr',
      'RH Asli',
      'RH Adjusted',
      'Δ%',
      'Arah',
      'Min–Max RH',
      'Ekstrem',
    ]],
    body: rows.map((r) => [
      r.kodeKom,
      r.komoditas,
      `${r.validObsCount}/${r.totalRowCount}`,
      `${r.coveredKabCount}/14`,
      formatRupiah(r.effGeomeanPrev),
      formatRupiah(r.effGeomeanCurr),
      formatRh(r.origRh),
      formatRh(r.effRh),
      formatSignedPct(r.changePct),
      r.direction,
      r.minRespRh !== null && r.maxRespRh !== null
        ? `${r.minRespRh.toFixed(1)}–${r.maxRespRh.toFixed(1)}`
        : '-',
      r.extremeCount > 0 ? String(r.extremeCount) : '-',
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 6.8, halign: 'center' },
    styles: { fontSize: 6.5, cellPadding: 1.6, halign: 'right' },
    columnStyles: {
      0: { halign: 'left', cellWidth: 20 },
      1: { halign: 'left', cellWidth: 48 },
      2: { halign: 'center', cellWidth: 16 },
      3: { halign: 'center', cellWidth: 14 },
      9: { halign: 'center', cellWidth: 16 },
      10: { halign: 'center', cellWidth: 24 },
      11: { halign: 'center', cellWidth: 14 },
    },
    margin: { left: 12, right: 12, bottom: 14 },
  });

  applyPdfChrome(
    doc,
    'Analisis RH SHPB Level Kalbar (6100)',
    `Periode: ${MONTH_NAMES_ID[bulan - 1]} ${tahun} · Toleransi Stabil: ±${tolerance.toFixed(3)}`,
    SHPB_METHOD_TEXT
  );
  doc.save(`RH-SHPB-Kalbar-${tahun}-${String(bulan).padStart(2, '0')}.pdf`);
}

export function exportShpbRespondentsPdf(
  rows: ShpbEffectiveRow[],
  tahun: number,
  bulan: number,
  tolerance: number,
  filterLabel: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  autoTable(doc, {
    startY: 32,
    head: [[
      'Kab/Kota',
      'Responden',
      'Komoditas / Kualitas',
      'Kues',
      'Prev M1/M2',
      'Curr M1/M2',
      'RH Asli',
      'RH Aktif',
      'Status',
      'Alasan Adjust',
    ]],
    body: rows.map((r) => [
      `${r.kodeKab} ${r.kabupaten}`,
      `${r.responden}\n(${r.kodeResp})`,
      `${r.komoditas}\n${r.kualitas}`,
      r.kuesioner,
      `${formatRupiah(r.effPrevM1)}${r.kuesioner === 'V-HPBS.2' ? `\n${formatRupiah(r.effPrevM2)}` : ''}`,
      `${formatRupiah(r.effCurrM1)}${r.kuesioner === 'V-HPBS.2' ? `\n${formatRupiah(r.effCurrM2)}` : ''}`,
      formatRh(r.origRh),
      formatRh(r.effRh),
      r.isExcluded
        ? 'Excluded'
        : r.isExtremeEff
        ? `Ekstrem ${r.extremeKind === 'NAIK' ? 'Naik' : 'Turun'}`
        : r.isAdjusted
        ? 'Adjusted'
        : r.isZeroOrEmpty
        ? 'Harga 0'
        : r.direction,
      r.reason || r.catatanM1 || r.catatanM2 || '',
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 6.5, halign: 'center' },
    styles: { fontSize: 5.9, cellPadding: 1.4, overflow: 'linebreak' },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const row = rows[data.row.index];
        if (!row) return;
        if (row.isExcluded) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.textColor = [100, 116, 139];
        } else if (row.isExtremeEff && row.extremeKind === 'NAIK') {
          data.cell.styles.fillColor = [255, 241, 242];
        } else if (row.isExtremeEff && row.extremeKind === 'TURUN') {
          data.cell.styles.fillColor = [236, 253, 245];
        } else if (row.isAdjusted) {
          data.cell.styles.fillColor = [245, 243, 255];
        }
      }
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 34 },
      2: { cellWidth: 44 },
      3: { cellWidth: 15, halign: 'center' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 14, halign: 'right' },
      7: { cellWidth: 14, halign: 'right' },
      8: { cellWidth: 20, halign: 'center' },
      9: { cellWidth: 36 },
    },
    margin: { left: 10, right: 10, bottom: 14 },
  });

  applyPdfChrome(
    doc,
    'Detail Responden & Adjustment RH SHPB',
    `Periode: ${MONTH_NAMES_ID[bulan - 1]} ${tahun} · Filter: ${filterLabel} · Toleransi: ±${tolerance.toFixed(3)}`,
    SHPB_METHOD_TEXT
  );
  doc.save(`Detail-Responden-SHPB-${tahun}-${String(bulan).padStart(2, '0')}.pdf`);
}

export function exportShpbMatrixPdf(
  rows: ShpbKalbarCommoditySummary[],
  tahun: number,
  bulan: number,
  displayMode: ShpbMatrixDisplayMode,
  tolerance: number
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const fmtCell = (rh: number | null, dir: string): string => {
    if (rh === null || dir === 'KOSONG') return '-';
    if (displayMode === 'NUMBER') return rh.toFixed(2);
    if (displayMode === 'DIRECTION') {
      return dir === 'NAIK' ? 'Naik' : dir === 'TURUN' ? 'Turun' : 'Stabil';
    }
    const sym = dir === 'NAIK' ? '↑' : dir === 'TURUN' ? '↓' : '→';
    return `${sym}${rh.toFixed(1)}`;
  };

  autoTable(doc, {
    startY: 32,
    head: [['Komoditas', '6100', ...REGENCY_REGIONS.map((r) => r.code)]],
    body: rows.map((r) => [
      r.komoditas,
      fmtCell(r.effRh, r.direction),
      ...REGENCY_REGIONS.map((reg) => {
        const cell = r.byRegion[reg.code];
        return cell ? fmtCell(cell.eff.rh, cell.eff.direction) : '-';
      }),
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 5.8, halign: 'center', cellPadding: 1.2 },
    styles: { fontSize: 5.4, halign: 'center', cellPadding: 1.1 },
    columnStyles: {
      0: { halign: 'left', cellWidth: 42 },
      1: { fontStyle: 'bold', fillColor: [240, 253, 250] },
    },
    margin: { left: 8, right: 8, bottom: 13 },
  });

  applyPdfChrome(
    doc,
    'Matriks RH SHPB 14 Kab/Kota (Alat Bantu HPB)',
    `Periode: ${MONTH_NAMES_ID[bulan - 1]} ${tahun} · Mode: ${
      displayMode === 'NUMBER'
        ? 'Angka RH'
        : displayMode === 'DIRECTION'
        ? 'Hanya Arah'
        : 'Arah + RH'
    } · Toleransi: ±${tolerance.toFixed(3)}`,
    SHPB_METHOD_TEXT
  );
  doc.save(`Matriks-RH-SHPB-14Kab-${tahun}-${String(bulan).padStart(2, '0')}.pdf`);
}

export function exportShpbSeriesPdf(
  series: ShpbSeriesSummary[],
  tahun: number,
  regionName: string,
  useAdjusted: boolean,
  tolerance: number
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  autoTable(doc, {
    startY: 32,
    head: [[
      'Komoditas',
      ...MONTH_SHORT_ID,
      'N/S/T',
      'YTD',
      'StdDev',
      'Pola Stabilitas',
    ]],
    body: series.map((s) => [
      s.komoditas,
      ...s.months.map((m) => (m.rh !== null ? m.rh.toFixed(1) : '-')),
      `${s.naikCount}/${s.stabilCount}/${s.turunCount}`,
      s.ytdChainedIndex !== null ? s.ytdChainedIndex.toFixed(2) : '-',
      s.stdDevRh !== null ? s.stdDevRh.toFixed(2) : '-',
      SHPB_STABILITY_META[s.pattern].shortLabel,
    ]),
    theme: 'grid',
    headStyles: { fillColor: TEAL_DARK, fontSize: 6.2, halign: 'center' },
    styles: { fontSize: 5.8, halign: 'center', cellPadding: 1.3 },
    columnStyles: {
      0: { halign: 'left', cellWidth: 44 },
      13: { cellWidth: 15 },
      14: { cellWidth: 14 },
      15: { cellWidth: 12 },
      16: { cellWidth: 24 },
    },
    margin: { left: 10, right: 10, bottom: 13 },
  });

  applyPdfChrome(
    doc,
    `Series & Stabilitas RH SHPB Jan–Des ${tahun}`,
    `Wilayah: ${regionName} · Sumber: ${useAdjusted ? 'Data Adjusted' : 'Data Asli File'} · Toleransi: ±${tolerance.toFixed(3)}`,
    SHPB_METHOD_TEXT
  );
  doc.save(`Series-RH-SHPB-${tahun}.pdf`);
}
