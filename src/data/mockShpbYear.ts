import {
  ShpbMonthDataset,
  ShpbQuestionnaire,
  ShpbRawRow,
} from '../types/shpb';
import { REGENCY_REGIONS } from '../constants/regions';
import { makeShpbPeriodId, makeShpbRowKey } from '../utils/shpbParser';

interface SimCommodity {
  kode: string;
  nama: string;
  kualitas: string;
  satuan: string;
  basePrice: number;
  kuesioner: ShpbQuestionnaire;
  volatility: 'STABIL' | 'NAIK' | 'TURUN' | 'VOLATIL';
}

const SIM_COMMODITIES: SimCommodity[] = [
  // 29 Komoditas Harmonisasi HPB + 3 komoditas riil dari CSV sample user
  { kode: '0123101001', nama: 'BAWANG MERAH', kualitas: 'BAWANG MERAH KERING SEDANG (1 KG)', satuan: '1 KG', basePrice: 34000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '0123101002', nama: 'BAWANG PUTIH', kualitas: 'BAWANG PUTIH KATING (1 KG)', satuan: '1 KG', basePrice: 38000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '2316101001', nama: 'BERAS BIASA', kualitas: 'BERAS MEDIUM LOKAL (1 KG)', satuan: '1 KG', basePrice: 13500, kuesioner: 'V-HPBS.2', volatility: 'NAIK' },
  { kode: '0123401001', nama: 'CABE MERAH', kualitas: 'CABAI MERAH KERITING (1 KG)', satuan: '1 KG', basePrice: 48000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '0123401002', nama: 'CABE RAWIT', kualitas: 'CABAI RAWIT MERAH (1 KG)', satuan: '1 KG', basePrice: 62000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '2112101001', nama: 'DAGING AYAM RAS', kualitas: 'DAGING AYAM RAS SEGAR (1 KG)', satuan: '1 KG', basePrice: 36000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '2111101001', nama: 'DAGING SAPI', kualitas: 'DAGING SAPI MURNI (1 KG)', satuan: '1 KG', basePrice: 138000, kuesioner: 'V-HPBS.1', volatility: 'NAIK' },
  { kode: '3342001001', nama: 'ELPIJI SUBSIDI', kualitas: 'GAS LPG 3 KG (TABUNG)', satuan: '1 TABUNG', basePrice: 18500, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '3342001002', nama: 'ELPIJI NON SUBSIDI', kualitas: 'BRIGHT GAS 12 KG (TABUNG)', satuan: '1 TABUNG', basePrice: 195000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '3331101001', nama: 'BENSIN', kualitas: 'PERTALITE (1 LITER)', satuan: '1 LITER', basePrice: 10000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '3511001001', nama: 'CAT TEMBOK', kualitas: 'CAT TEMBOK EKSTERIOR (5 KG)', satuan: '1 PAIL', basePrice: 145000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2352001001', nama: 'GULA MURNI PUTIH', kualitas: 'GULA PASIR CURAH (1 KG)', satuan: '1 KG', basePrice: 17500, kuesioner: 'V-HPBS.1', volatility: 'NAIK' },
  { kode: '0412001001', nama: 'IKAN KEMBUNG HIDUP/SEGAR/DINGIN', kualitas: 'IKAN KEMBUNG SEGAR (1 KG)', satuan: '1 KG', basePrice: 37000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '0412001002', nama: 'IKAN TONGKOL HIDUP/SEGAR/DINGIN', kualitas: 'IKAN TONGKOL SEGAR (1 KG)', satuan: '1 KG', basePrice: 31000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '0112201001', nama: 'JAGUNG', kualitas: 'JAGUNG PIPILAN KERING (1 KG)', satuan: '1 KG', basePrice: 6200, kuesioner: 'V-HPBS.1', volatility: 'TURUN' },
  { kode: '0132301001', nama: 'JERUK', kualitas: 'JERUK SIAM PONTIANAK (1 KG)', satuan: '1 KG', basePrice: 16000, kuesioner: 'V-HPBS.1', volatility: 'TURUN' },
  { kode: '0195001001', nama: 'GETAH KARET', kualitas: 'BOKAR KADAR KERING 50% (1 KG)', satuan: '1 KG', basePrice: 11800, kuesioner: 'V-HPBS.1', volatility: 'TURUN' },
  { kode: '2372101001', nama: 'MIE INSTAN', kualitas: 'MIE INSTAN GORENG (1 DUS)', satuan: '1 DUS', basePrice: 116000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2154001001', nama: 'MINYAK GORENG', kualitas: 'MINYAKITA (1 LITER)', satuan: '1 LITER', basePrice: 16500, kuesioner: 'V-HPBS.1', volatility: 'NAIK' },
  { kode: '0149101001', nama: 'KELAPA SAWIT (TBS)', kualitas: 'TBS SAWIT UMUR 10-20 TH (1 KG)', satuan: '1 KG', basePrice: 2850, kuesioner: 'V-HPBS.2', volatility: 'NAIK' },
  { kode: '3744001001', nama: 'SEMEN', kualitas: 'SEMEN PORTLAND 50 KG (ZAK)', satuan: '1 ZAK', basePrice: 71000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '4125101001', nama: 'SHEET (LEMBARAN) SENG', kualitas: 'SENG GELOMBANG BJLS 0.20 (LBR)', satuan: '1 LEMBAR', basePrice: 64000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2502001001', nama: 'SKM (ROKOK/SIGARET KRETEK MESIN)', kualitas: 'SKM 16 BATANG (BUNGKUS)', satuan: '1 BUNGKUS', basePrice: 28500, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2502001002', nama: 'SPM (ROKOK/SIGARET PUTIH MESIN)', kualitas: 'SPM 20 BATANG (BUNGKUS)', satuan: '1 BUNGKUS', basePrice: 36000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2221101001', nama: 'SUSU BUBUK', kualitas: 'SUSU BUBUK FULL CREAM (400 GR)', satuan: '1 KOTAK', basePrice: 44000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2221101002', nama: 'SUSU BUBUK UNTUK BAYI', kualitas: 'SUSU FORMULA BAYI (400 GR)', satuan: '1 KOTAK', basePrice: 82000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '0231000001', nama: 'TELUR KONSUMSI AYAM RAS', kualitas: 'TELUR AYAM RAS (1 KG)', satuan: '1 KG', basePrice: 28000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  { kode: '2311001001', nama: 'TEPUNG GANDUM/TERIGU', kualitas: 'TEPUNG TERIGU CURAH (1 KG)', satuan: '1 KG', basePrice: 12000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '0421001001', nama: 'UDANG HIDUP/SEGAR/DINGIN', kualitas: 'UDANG VANAME UK. SEDANG (1 KG)', satuan: '1 KG', basePrice: 68000, kuesioner: 'V-HPBS.2', volatility: 'VOLATIL' },
  // Tambahan komoditas non-HPB dari CSV sampel user
  { kode: '0215101000', nama: 'AYAM PEDAGING', kualitas: 'AYAM POTONG HIDUP (1 KG)', satuan: '1 KG', basePrice: 24000, kuesioner: 'V-HPBS.1', volatility: 'VOLATIL' },
  { kode: '0165101002', nama: 'BIJI LADA', kualitas: 'BIJI LADA HITAM KERING (1 KG)', satuan: '1 KG', basePrice: 85000, kuesioner: 'V-HPBS.1', volatility: 'STABIL' },
  { kode: '2392102001', nama: 'BIJI MERICA/LADA', kualitas: 'BIJI LADA PUTIH KERING (1 KG)', satuan: '1 KG', basePrice: 140000, kuesioner: 'V-HPBS.1', volatility: 'NAIK' },
];

const RESPONDEN_PREFIXES = [
  'TOKO SUMBER REZEKI',
  'UD BERKAH MANDIRI',
  'MITRA PANGAN UTAMA',
  'CV LESTARI JAYA',
  'DISTRIBUTOR HARAPAN',
  'TOKO DAMAI',
];

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function roundTo100(val: number): number {
  return Math.max(100, Math.round(val / 100) * 100);
}

/**
 * Generator data simulasi SHPB t50 Jan-Des 2026 (~1.200 baris/bulan -> ~14.400 baris/tahun).
 * Cepat, deterministik, realistis, mencakup ekstrem (>10%), harga 0, V-HPBS.1 & V-HPBS.2.
 */
export function generateSimulatedShpbYear2026(): ShpbMonthDataset[] {
  const datasets: ShpbMonthDataset[] = [];
  const runningPrices: Record<string, number> = {};

  for (let bulan = 1; bulan <= 12; bulan++) {
    const tahun = 2026;
    const id = makeShpbPeriodId(tahun, bulan);
    const rows: ShpbRawRow[] = [];
    const respSet = new Set<string>();
    const komSet = new Set<string>();
    let vhpbs1Count = 0;
    let vhpbs2Count = 0;
    let zeroPriceCount = 0;

    for (let kIdx = 0; kIdx < SIM_COMMODITIES.length; kIdx++) {
      const kom = SIM_COMMODITIES[kIdx];
      komSet.add(kom.kode);

      for (let rIdx = 0; rIdx < REGENCY_REGIONS.length; rIdx++) {
        const reg = REGENCY_REGIONS[rIdx];
        const rand = seededRandom(tahun * 997 + bulan * 191 + kIdx * 53 + rIdx * 17);

        // 1-2 responden per kab/kota agar terasa padat seperti real t50 namun tetap ringan
        const respCount =
          kom.volatility === 'VOLATIL' || kIdx < 6 ? 2 : rand() > 0.45 ? 1 : 2;

        for (let sIdx = 0; sIdx < respCount; sIdx++) {
          const respSeq = String(rIdx * 10 + sIdx + 1).padStart(3, '0');
          const kodeResp = `${reg.code}${respSeq}`;
          const responden = `${RESPONDEN_PREFIXES[(rIdx + sIdx + kIdx) % RESPONDEN_PREFIXES.length]} ${reg.shortName.toUpperCase()}`;
          const kodeKualitas = `${kom.kode}${String(sIdx + 1).padStart(3, '0')}`;
          respSet.add(kodeResp);

          const priceKey = `${kodeResp}:${kom.kode}`;
          const prevBase =
            runningPrices[priceKey] ??
            roundTo100(kom.basePrice * (0.94 + rand() * 0.14));

          let deltaFactor = 1.0;
          const r = rand();

          if (kom.volatility === 'STABIL') {
            deltaFactor = r > 0.92 ? 1.015 : r < 0.04 ? 0.985 : 1.0;
          } else if (kom.volatility === 'NAIK') {
            deltaFactor =
              r > 0.35 ? 1 + 0.015 + rand() * 0.035 : r < 0.1 ? 0.99 : 1.0;
          } else if (kom.volatility === 'TURUN') {
            deltaFactor =
              r > 0.35 ? 1 - (0.012 + rand() * 0.03) : r < 0.1 ? 1.01 : 1.0;
          } else {
            // Volatil (cabai, bawang, telur, ayam, ikan, udang)
            const wave = Math.sin((bulan + kIdx) * 1.15) * 0.045;
            deltaFactor = 1 + wave + (rand() - 0.5) * 0.09;
          }

          // Suntikkan beberapa outlier ekstrem (> ±10%) agar fitur Adjust RH langsung hidup
          let isExtremeNote = '';
          if (kom.kode === '0123401002' && rIdx === 0 && sIdx === 0 && bulan === 12) {
            deltaFactor = 1.185; // +18.5% ekstrem naik
            isExtremeNote = 'PASOKAN TERHAMBAT CUACA';
          } else if (kom.kode === '0123101001' && rIdx === 5 && sIdx === 0 && bulan === 12) {
            deltaFactor = 0.84; // -16% ekstrem turun
            isExtremeNote = 'PANEN RAYA LOKAL';
          } else if (kom.kode === '0231000001' && rIdx === 0 && sIdx === 0 && bulan === 12) {
            deltaFactor = 1.142; // +14.2% ekstrem naik
            isExtremeNote = 'MENDEKATI HARI NATAL';
          } else if (kom.volatility === 'VOLATIL' && rand() > 0.965) {
            deltaFactor = rand() > 0.5 ? 1.13 + rand() * 0.08 : 0.82 + rand() * 0.06;
            isExtremeNote =
              deltaFactor > 1 ? 'LONJAKAN PERMINTAAN' : 'STOK BERLIMPAH';
          }

          const prevM1 = prevBase;
          let currM1: number | null = roundTo100(prevBase * deltaFactor);
          let prevM2: number | null = null;
          let currM2: number | null = null;

          if (kom.kuesioner === 'V-HPBS.2') {
            prevM2 = roundTo100(prevBase * (0.985 + rand() * 0.03));
            currM2 = roundTo100(currM1 * (0.985 + rand() * 0.035));
            vhpbs2Count += 1;
          } else {
            vhpbs1Count += 1;
          }

          // Suntikkan beberapa baris harga 0 / kosong (~1.8%)
          if (rand() > 0.982 && !isExtremeNote) {
            currM1 = null;
            currM2 = null;
            zeroPriceCount += 1;
          } else if (currM1 !== null) {
            runningPrices[priceKey] = currM1;
          }

          rows.push({
            rowKey: makeShpbRowKey(reg.code, kodeResp, kom.kode, kodeKualitas),
            kodeProv: '61',
            provinsi: 'KALIMANTAN BARAT',
            kodeKab: reg.code,
            kabupaten: reg.name.toUpperCase(),
            kodeResp,
            responden,
            kodeKom: kom.kode,
            komoditas: kom.nama,
            kodeKualitas,
            kualitas: kom.kualitas,
            satuanStandar: kom.satuan,
            kuesioner: kom.kuesioner,
            prevM1,
            prevM2,
            currM1,
            currM2,
            catatanM1: isExtremeNote,
            catatanM2: kom.kuesioner === 'V-HPBS.2' ? isExtremeNote : '',
          });
        }
      }
    }

    datasets.push({
      id,
      tahun,
      bulan,
      sourceFileName: `data_t50_tahun-${tahun}_bulan-${String(bulan).padStart(2, '0')}_prov-61_kode-61 (Simulasi).xlsx`,
      uploadedAt: new Date(tahun, bulan - 1, 21, 10, 0, 0).toISOString(),
      isSimulated: true,
      rows,
      stats: {
        rowCount: rows.length,
        respondenCount: respSet.size,
        komoditasCount: komSet.size,
        vhpbs1Count,
        vhpbs2Count,
        zeroPriceCount,
      },
    });
  }

  return datasets;
}
