import type {
  CatalogItemDef,
  ChildParcel,
  FormLevel,
  LineItemGroup,
  LiveInventoryDoc,
  Order,
  OrderLineItem,
  SkuItem,
  SystemSettings,
} from "./types";

export const OPERATING_SCHEDULE = [
  { date: "21 Dis 2026 (Isnin)", zh: "中四 & 中五", ms: "Tingkatan 4 & 5", closed: false },
  { date: "22 Dis 2026 (Selasa)", zh: "中三", ms: "Tingkatan 3", closed: false },
  { date: "23 Dis 2026 (Rabu)", zh: "中二", ms: "Tingkatan 2", closed: false },
  { date: "24 Dis 2026 (Khamis)", zh: "中一 & 预备班", ms: "Tingkatan 1 & KP", closed: false },
  { date: "25 Dis 2026 (Jumaat)", zh: "公共假期休息", ms: "Tutup Cuti AM", closed: true },
  { date: "26 Dis 2026 (Sabtu)", zh: "所有年级", ms: "Semua Tingkatan", closed: false },
  { date: "28 Dis 2026 (Isnin)", zh: "中四 & 中五", ms: "Tingkatan 4 & 5", closed: false },
  { date: "29 Dis 2026 (Selasa)", zh: "中三", ms: "Tingkatan 3", closed: false },
  { date: "30 Dis 2026 (Rabu)", zh: "中二", ms: "Tingkatan 2", closed: false },
  { date: "31 Dis 2026 (Khamis)", zh: "中一 & 预备班", ms: "Tingkatan 1 & KP", closed: false },
  { date: "01 Jan 2027 (Jumaat)", zh: "公共假期休息", ms: "Tutup Cuti AM", closed: true },
  { date: "02 Jan 2027 (Sabtu)", zh: "所有年级", ms: "Semua Tingkatan", closed: false },
] as const;

export const DEFAULT_SETTINGS: SystemSettings = {
  ordersPaused: false,
  bannerZh:
    "请在线选书排号，打包完成后我们将通过 WhatsApp 通知您凭编号到校付款领书（请以 WhatsApp 通知为准）。",
  bannerMs:
    "Sila buat pesanan dalam talian. Kami akan menghantar WhatsApp setelah buku siap dibungkus untuk pengambilan di sekolah.",
  koperasiName: "Koperasi SMK Air Putih (Kuantan)",
  koperasiWhatsapp: process.env.NEXT_PUBLIC_KOPERASI_WHATSAPP || "60120000000",
  operatingHoursZh: "9:30 上午 – 4:00 下午",
  operatingHoursMs: "9.30 pagi – 4.00 petang sahaja",
};

export function resolveAssetUrl(relPath?: string): string | undefined {
  if (!relPath) return undefined;
  if (relPath.startsWith("http://") || relPath.startsWith("https://")) {
    return relPath;
  }
  const base = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");
  const clean = relPath.replace(/^\/+/, "");
  return `${base}/${clean}`;
}

/**
 * Fallback static item catalog matching public/items.json (used during SSR / offline fallback).
 * Permanent short codes (BT01, ACC01, F1BM...) never shift even if you reorder rows!
 */
export const FALLBACK_CATALOG_ITEMS: CatalogItemDef[] = [
  // Shared Buku Tulis (A) — with GitHub images
  { id: "BT01", nameMs: "Buku Garis Satu", nameZh: "单线练习簿 (Single Line)", category: "buku_tulis", price: 1.2, initialStock: 2500, shared: true, image: "images/BT01.svg", sortOrder: 1 },
  { id: "BT02", nameMs: "Buku Petak Kecil", nameZh: "小方格练习簿", category: "buku_tulis", price: 1.2, initialStock: 1500, shared: true, image: "images/BT02.svg", sortOrder: 2 },
  { id: "BT03", nameMs: "Buku Panjang Lestari Madani Pahang - MPSM", nameZh: "长练习簿 (Madani Pahang)", category: "buku_tulis", price: 2.8, initialStock: 2000, shared: true, image: "images/BT03.svg", sortOrder: 3 },
  { id: "BT04", nameMs: "Buku Nota Sains", nameZh: "科学笔记簿", category: "buku_tulis", price: 2.8, initialStock: 1200, shared: true, image: "images/BT04.svg", sortOrder: 4 },
  { id: "BT05", nameMs: "Buku Foolscap Logo Sekolah", nameZh: "校徽大本簿 (Foolscap)", category: "buku_tulis", price: 6.9, initialStock: 800, shared: true, image: "images/BT05.svg", sortOrder: 5 },
  { id: "BT06", nameMs: "Kertas Kajang (Test Pad)", nameZh: "考试纸 (Test Pad)", category: "buku_tulis", price: 4.5, initialStock: 600, shared: true, image: "images/BT06.svg", sortOrder: 6 },

  // Options / Pilihan — with GitHub images
  { id: "ACC01", nameMs: "Malaysia Name Badge Magnet", nameZh: "马来西亚磁铁名牌", category: "pilihan", price: 3.9, initialStock: 400, shared: true, image: "images/ACC01.svg", sortOrder: 10 },
  { id: "ACC02", nameMs: "Calculator 570MS2 (Casio)", nameZh: "计算器 570MS2 (Casio)", category: "pilihan", price: 79.0, initialStock: 100, shared: false, level: "F1", image: "images/ACC02.svg", sortOrder: 11 },
  { id: "ACC03", nameMs: "Calculator 570MS2 (Gaintech)", nameZh: "计算器 570MS2 (Gaintech)", category: "pilihan", price: 69.9, initialStock: 100, shared: false, level: "F1", image: "images/ACC03.svg", sortOrder: 12 },
  { id: "ACC04", nameMs: "Geometri Set", nameZh: "几何尺套装", category: "pilihan", price: 9.9, initialStock: 200, shared: false, level: "F1", image: "images/ACC04.svg", sortOrder: 13 },

  // Peralihan (KP)
  { id: "KPBC", nameMs: "Modul Aktiviti - Bahasa Cina (Peralihan)", nameZh: "预备班 华文作业", category: "modul", price: 10.6, initialStock: 150, shared: false, level: "KP", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", image: "images/OPT_BC.svg", sortOrder: 20 },

  // Tingkatan 1
  { id: "F1BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T1)", nameZh: "中一 国文作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 30 },
  { id: "F1BI", nameMs: "Modul Aktiviti - English (T1)", nameZh: "中一 英文作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 31 },
  { id: "F1SN", nameMs: "Modul Aktiviti - Sains (T1)", nameZh: "中一 科学作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 32 },
  { id: "F1MT", nameMs: "Modul Aktiviti - Matematik (T1)", nameZh: "中一 数学作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 33 },
  { id: "F1SJ", nameMs: "Modul Aktiviti - Sejarah (T1)", nameZh: "中一 历史作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 34 },
  { id: "F1GEO", nameMs: "Modul Aktiviti - Geografi (T1)", nameZh: "中一 地理作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 35 },
  { id: "F1PSV", nameMs: "Modul Aktiviti - Pendidikan Seni Visual (T1)", nameZh: "中一 美术作业", category: "modul", price: 14.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 36 },
  { id: "F1PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T1)", nameZh: "中一 体育作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F1", classHint: "Semua Kelas", sortOrder: 37 },
  { id: "F1PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T1)", nameZh: "中一 道德教育作业", category: "modul", price: 11.9, initialStock: 200, shared: false, level: "F1", classHint: "Semua Kelas", noteMs: "Pelajar ambil P.Moral sahaja", noteZh: "仅限选修道德教育学生", image: "images/OPT_PM.svg", sortOrder: 38 },
  { id: "F1BC", nameMs: "Modul Aktiviti - Bahasa Cina (T1)", nameZh: "中一 华文作业", category: "modul", price: 10.6, initialStock: 200, shared: false, level: "F1", classHint: "Semua Kelas", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", image: "images/OPT_BC.svg", sortOrder: 39 },

  // Tingkatan 2
  { id: "F2BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T2)", nameZh: "中二 国文作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 50 },
  { id: "F2BI", nameMs: "Modul Aktiviti - English (T2)", nameZh: "中二 英文作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 51 },
  { id: "F2SN", nameMs: "Modul Aktiviti - Sains (T2)", nameZh: "中二 科学作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 52 },
  { id: "F2MT", nameMs: "Modul Aktiviti - Matematik (T2)", nameZh: "中二 数学作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 53 },
  { id: "F2SJ", nameMs: "Modul Aktiviti - Sejarah (T2)", nameZh: "中二 历史作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 54 },
  { id: "F2GEO", nameMs: "Modul Aktiviti - Geografi (T2)", nameZh: "中二 地理作业", category: "modul", price: 10.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 55 },
  { id: "F2PSV", nameMs: "Modul Aktiviti - Pendidikan Seni Visual (T2)", nameZh: "中二 美术作业", category: "modul", price: 14.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 56 },
  { id: "F2PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T2)", nameZh: "中二 体育作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F2", classHint: "Semua Kelas", sortOrder: 57 },
  { id: "F2PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T2)", nameZh: "中二 道德教育作业", category: "modul", price: 10.9, initialStock: 200, shared: false, level: "F2", classHint: "Semua Kelas", noteMs: "Pelajar ambil P.Moral sahaja", noteZh: "仅限选修道德教育学生", image: "images/OPT_PM.svg", sortOrder: 58 },
  { id: "F2BC", nameMs: "Modul Aktiviti - Bahasa Cina (T2)", nameZh: "中二 华文作业", category: "modul", price: 10.6, initialStock: 200, shared: false, level: "F2", classHint: "Semua Kelas", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", image: "images/OPT_BC.svg", sortOrder: 59 },
  { id: "F2RBT", nameMs: "Modul Aktiviti - Reka Bentuk Teknologi (T2)", nameZh: "中二 设计与工艺 RBT 作业", category: "modul", price: 11.9, initialStock: 200, shared: false, level: "F2", classHint: "Semua Kelas (kecuali ASK)", noteMs: "Pelajar ambil RBT sahaja (kecuali ambil ASK)", noteZh: "仅限选修 RBT 学生（修 ASK 免买）", image: "images/OPT_RBT.svg", sortOrder: 60 },

  // Tingkatan 3
  { id: "F3BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T3)", nameZh: "中三 国文作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 70 },
  { id: "F3BI", nameMs: "Modul Aktiviti - English (T3)", nameZh: "中三 英文作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 71 },
  { id: "F3SN", nameMs: "Modul Aktiviti - Sains (T3)", nameZh: "中三 科学作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 72 },
  { id: "F3MT", nameMs: "Modul Aktiviti - Matematik (T3)", nameZh: "中三 数学作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 73 },
  { id: "F3SJ", nameMs: "Modul Aktiviti - Sejarah (T3)", nameZh: "中三 历史作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 74 },
  { id: "F3GEO", nameMs: "Modul Aktiviti - Geografi (T3)", nameZh: "中三 地理作业", category: "modul", price: 10.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 75 },
  { id: "F3PSV", nameMs: "Modul Aktiviti - Pendidikan Seni Visual (T3)", nameZh: "中三 美术作业", category: "modul", price: 14.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 76 },
  { id: "F3PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T3)", nameZh: "中三 体育作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F3", classHint: "Semua Kelas", sortOrder: 77 },
  { id: "F3PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T3)", nameZh: "中三 道德教育作业", category: "modul", price: 10.9, initialStock: 200, shared: false, level: "F3", classHint: "Semua Kelas", noteMs: "Pelajar ambil P.Moral sahaja", noteZh: "仅限选修道德教育学生", image: "images/OPT_PM.svg", sortOrder: 78 },
  { id: "F3BC", nameMs: "Modul Aktiviti - Bahasa Cina (T3)", nameZh: "中三 华文作业", category: "modul", price: 10.6, initialStock: 200, shared: false, level: "F3", classHint: "Semua Kelas", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", image: "images/OPT_BC.svg", sortOrder: 79 },
  { id: "F3RBT", nameMs: "Modul Aktiviti - Reka Bentuk Teknologi (T3)", nameZh: "中三 设计与工艺 RBT 作业", category: "modul", price: 11.9, initialStock: 200, shared: false, level: "F3", classHint: "Semua Kelas (kecuali ASK)", noteMs: "Pelajar ambil RBT sahaja (kecuali ambil ASK)", noteZh: "仅限选修 RBT 学生（修 ASK 免买）", image: "images/OPT_RBT.svg", sortOrder: 80 },

  // Tingkatan 4
  { id: "F4BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T4)", nameZh: "中四 国文作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F4", classHint: "Semua Kelas", sortOrder: 90 },
  { id: "F4BI", nameMs: "Modul Aktiviti - English (T4)", nameZh: "中四 英文作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F4", classHint: "Semua Kelas", sortOrder: 91 },
  { id: "F4MT", nameMs: "Modul Aktiviti - Matematik (T4)", nameZh: "中四 数学作业", category: "modul", price: 14.9, initialStock: 250, shared: false, level: "F4", classHint: "Semua Kelas", sortOrder: 92 },
  { id: "F4PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T4)", nameZh: "中四 体育作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F4", classHint: "Semua Kelas", sortOrder: 93 },
  { id: "F4PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T4)", nameZh: "中四 道德教育作业", category: "modul", price: 11.9, initialStock: 200, shared: false, level: "F4", classHint: "Semua Kelas", noteMs: "Pelajar ambil P.Moral sahaja", noteZh: "仅限选修道德教育学生", sortOrder: 94 },
  { id: "F4SN", nameMs: "Modul Aktiviti - Sains (T4)", nameZh: "中四 科学作业", category: "modul", price: 15.9, initialStock: 150, shared: false, level: "F4", classHint: "4M - 4P", sortOrder: 95 },
  { id: "F4SJ", nameMs: "Modul Aktiviti - Sejarah (T4)", nameZh: "中四 历史作业", category: "modul", price: 13.9, initialStock: 250, shared: false, level: "F4", classHint: "4SM - 4U", sortOrder: 96 },
  { id: "F4PSV", nameMs: "Modul Aktiviti - P. Seni Visual (T4)", nameZh: "中四 美术作业", category: "modul", price: 15.9, initialStock: 80, shared: false, level: "F4", classHint: "4U", noteMs: "Pelajar ambil P.Seni sahaja", noteZh: "仅限选修美术学生", sortOrder: 97 },
  { id: "F4BC", nameMs: "Modul Aktiviti - Bahasa Cina (T4)", nameZh: "中四 华文作业", category: "modul", price: 11.3, initialStock: 180, shared: false, level: "F4", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", sortOrder: 98 },
  { id: "F4KIM", nameMs: "Modul Aktiviti - Kimia (T4)", nameZh: "中四 化学作业", category: "modul", price: 16.9, initialStock: 120, shared: false, level: "F4", classHint: "4SM 4SV 4E", sortOrder: 99 },
  { id: "F4FIZ", nameMs: "Modul Aktiviti - Fizik (T4)", nameZh: "中四 物理作业", category: "modul", price: 13.9, initialStock: 120, shared: false, level: "F4", classHint: "4SM 4SV 4E", sortOrder: 100 },
  { id: "F4PA", nameMs: "Modul Aktiviti - Prinsip Perakaunan (T4)", nameZh: "中四 会计原理作业", category: "modul", price: 15.5, initialStock: 100, shared: false, level: "F4", classHint: "4J", sortOrder: 101 },
  { id: "F4AM1", nameMs: "Modul Aktiviti - Matematik Tambahan (1) (T4)", nameZh: "中四 高级数学作业 (1) RM13.90", category: "modul", price: 13.9, initialStock: 120, shared: false, level: "F4", classHint: "4SM 4SV 4E", sortOrder: 102 },
  { id: "F4AM2", nameMs: "Modul Aktiviti - Matematik Tambahan (2) (T4)", nameZh: "中四 高级数学作业 (2) RM16.90", category: "modul", price: 16.9, initialStock: 120, shared: false, level: "F4", classHint: "4SM 4SV 4E", sortOrder: 103 },
  { id: "F4PNI", nameMs: "Modul Aktiviti - Perniagaan (T4)", nameZh: "中四 商业学作业", category: "modul", price: 9.9, initialStock: 100, shared: false, level: "F4", sortOrder: 104 },
  { id: "F4GEO", nameMs: "Modul Aktiviti - Geografi (T4)", nameZh: "中四 地理作业", category: "modul", price: 7.9, initialStock: 100, shared: false, level: "F4", classHint: "4J", sortOrder: 105 },

  // Tingkatan 5
  { id: "F5BM", nameMs: "Modul Aktiviti - Bahasa Melayu (T5)", nameZh: "中五 国文作业", category: "modul", price: 15.9, initialStock: 250, shared: false, level: "F5", classHint: "Semua Kelas", sortOrder: 120 },
  { id: "F5BI", nameMs: "Modul Aktiviti - English (T5)", nameZh: "中五 英文作业", category: "modul", price: 12.9, initialStock: 250, shared: false, level: "F5", classHint: "Semua Kelas", sortOrder: 121 },
  { id: "F5MT", nameMs: "Modul Aktiviti - Matematik (T5)", nameZh: "中五 数学作业", category: "modul", price: 14.9, initialStock: 250, shared: false, level: "F5", classHint: "Semua Kelas", sortOrder: 122 },
  { id: "F5PJ", nameMs: "Modul Aktiviti - Pendidikan Jasmani (T5)", nameZh: "中五 体育作业", category: "modul", price: 11.9, initialStock: 250, shared: false, level: "F5", classHint: "Semua Kelas", sortOrder: 123 },
  { id: "F5PM", nameMs: "Modul Aktiviti - Pendidikan Moral (T5)", nameZh: "中五 道德教育作业", category: "modul", price: 11.9, initialStock: 200, shared: false, level: "F5", classHint: "Semua Kelas", noteMs: "Pelajar ambil P.Moral sahaja", noteZh: "仅限选修道德教育学生", sortOrder: 124 },
  { id: "F5SN", nameMs: "Modul Aktiviti - Sains (T5)", nameZh: "中五 科学作业", category: "modul", price: 15.9, initialStock: 150, shared: false, level: "F5", classHint: "5M - 5P", sortOrder: 125 },
  { id: "F5SJ", nameMs: "Modul Aktiviti - Sejarah (T5)", nameZh: "中五 历史作业", category: "modul", price: 13.9, initialStock: 250, shared: false, level: "F5", classHint: "5SM - 5U", sortOrder: 126 },
  { id: "F5PSV", nameMs: "Modul Aktiviti - P. Seni Visual (T5)", nameZh: "中五 美术作业", category: "modul", price: 15.9, initialStock: 80, shared: false, level: "F5", classHint: "5U", noteMs: "Pelajar ambil P.Seni sahaja", noteZh: "仅限选修美术学生", sortOrder: 127 },
  { id: "F5BC", nameMs: "Modul Aktiviti - Bahasa Cina (T5)", nameZh: "中五 华文作业", category: "modul", price: 11.3, initialStock: 180, shared: false, level: "F5", noteMs: "Pelajar ambil B.Cina sahaja", noteZh: "仅限选修华文学生", sortOrder: 128 },
  { id: "F5AM1", nameMs: "Modul Aktiviti - Matematik Tambahan (1) (T5)", nameZh: "中五 高级数学作业 (1) RM13.90", category: "modul", price: 13.9, initialStock: 120, shared: false, level: "F5", classHint: "5SM 5SV 5E", sortOrder: 129 },
  { id: "F5AM2", nameMs: "Modul Aktiviti - Matematik Tambahan (2) (T5)", nameZh: "中五 高级数学作业 (2) RM16.90", category: "modul", price: 16.9, initialStock: 120, shared: false, level: "F5", classHint: "5SM 5SV 5E", sortOrder: 130 },
  { id: "F5PA", nameMs: "Modul Aktiviti - Prinsip Perakaunan (T5)", nameZh: "中五 会计原理作业", category: "modul", price: 15.5, initialStock: 120, shared: false, level: "F5", classHint: "5M 5J 5SM 5SV", sortOrder: 131 },
  { id: "F5PNI", nameMs: "Modul Aktiviti - Perniagaan (T5)", nameZh: "中五 商业学作业", category: "modul", price: 10.9, initialStock: 100, shared: false, level: "F5", classHint: "5 Saturn", sortOrder: 132 },
  { id: "F5KIM", nameMs: "Modul Aktiviti - Kimia (T5)", nameZh: "中五 化学作业", category: "modul", price: 16.9, initialStock: 120, shared: false, level: "F5", classHint: "5SM 5SV 5E", sortOrder: 133 },
  { id: "F5FIZ", nameMs: "Modul Aktiviti - Fizik (T5)", nameZh: "中五 物理作业", category: "modul", price: 11.55, initialStock: 120, shared: false, level: "F5", classHint: "5SM 5SV 5E", sortOrder: 134 },
  { id: "F5GEO", nameMs: "Modul Aktiviti - Geografi (T5)", nameZh: "中五 地理作业", category: "modul", price: 7.9, initialStock: 100, shared: false, level: "F5", classHint: "5J", sortOrder: 135 },
];

export function buildDefaultInventoryDoc(
  items: CatalogItemDef[] = FALLBACK_CATALOG_ITEMS
): LiveInventoryDoc {
  const stock: Record<string, number> = {};
  for (const item of items) {
    stock[item.id] = item.initialStock;
  }
  return {
    stock,
    inactive: {},
    ordersPaused: DEFAULT_SETTINGS.ordersPaused,
    bannerZh: DEFAULT_SETTINGS.bannerZh,
    bannerMs: DEFAULT_SETTINGS.bannerMs,
    updatedAt: Date.now(),
  };
}

/**
 * Fetch the latest public/items.json with cache-busting query string on every page open.
 */
export async function fetchLatestItemsJson(): Promise<{
  version: string;
  items: CatalogItemDef[];
}> {
  try {
    const url = `${resolveAssetUrl("items.json")}?v=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to load items.json");
    const data = await res.json();
    if (Array.isArray(data.items) && data.items.length > 0) {
      return {
        version: String(data.version || "2027-v1"),
        items: data.items as CatalogItemDef[],
      };
    }
  } catch {
    // Graceful fallback if offline or during SSR
  }
  return { version: "2027-fallback", items: FALLBACK_CATALOG_ITEMS };
}

export function mergeCatalogWithInventory(
  items: CatalogItemDef[],
  inv: LiveInventoryDoc
): SkuItem[] {
  return [...items]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({
      ...item,
      stock:
        typeof inv.stock[item.id] === "number"
          ? inv.stock[item.id]
          : item.initialStock,
      active: !inv.inactive?.[item.id],
    }));
}

export interface SetComponent {
  skuId: string;
  qty: number;
}

export interface FormCatalogRule {
  level: FormLevel;
  labelMs: string;
  labelZh: string;
  mode: "fixed_ab" | "split_ab" | "custom";
  setA: SetComponent[];
  setB: SetComponent[];
  options: string[];
  customModulIds?: string[];
}

export const FORM_RULES: Record<FormLevel, FormCatalogRule> = {
  KP: {
    level: "KP",
    labelMs: "Peralihan (KP)",
    labelZh: "预备班 (Peralihan)",
    mode: "fixed_ab",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT03", qty: 6 },
      { skuId: "BT05", qty: 2 },
      { skuId: "BT06", qty: 1 },
    ],
    setB: [],
    options: ["KPBC", "ACC01"],
  },
  F1: {
    level: "F1",
    labelMs: "Tingkatan 1 (F1)",
    labelZh: "中一 (Tingkatan 1)",
    mode: "fixed_ab",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT02", qty: 8 },
      { skuId: "BT03", qty: 10 },
      { skuId: "BT04", qty: 5 },
      { skuId: "BT05", qty: 3 },
      { skuId: "BT06", qty: 2 },
    ],
    setB: [
      { skuId: "F1BM", qty: 1 },
      { skuId: "F1BI", qty: 1 },
      { skuId: "F1SN", qty: 1 },
      { skuId: "F1MT", qty: 1 },
      { skuId: "F1SJ", qty: 1 },
      { skuId: "F1GEO", qty: 1 },
      { skuId: "F1PSV", qty: 1 },
      { skuId: "F1PJ", qty: 1 },
    ],
    options: ["F1PM", "F1BC", "ACC01", "ACC02", "ACC03", "ACC04"],
  },
  F2: {
    level: "F2",
    labelMs: "Tingkatan 2 (F2)",
    labelZh: "中二 (Tingkatan 2)",
    mode: "split_ab",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT02", qty: 6 },
      { skuId: "BT03", qty: 8 },
      { skuId: "BT04", qty: 5 },
      { skuId: "BT05", qty: 3 },
      { skuId: "BT06", qty: 2 },
    ],
    setB: [
      { skuId: "F2BM", qty: 1 },
      { skuId: "F2BI", qty: 1 },
      { skuId: "F2SN", qty: 1 },
      { skuId: "F2MT", qty: 1 },
      { skuId: "F2SJ", qty: 1 },
      { skuId: "F2GEO", qty: 1 },
      { skuId: "F2PSV", qty: 1 },
      { skuId: "F2PJ", qty: 1 },
    ],
    options: ["F2PM", "F2BC", "F2RBT"],
  },
  F3: {
    level: "F3",
    labelMs: "Tingkatan 3 (F3)",
    labelZh: "中三 (Tingkatan 3)",
    mode: "split_ab",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT02", qty: 6 },
      { skuId: "BT03", qty: 8 },
      { skuId: "BT04", qty: 5 },
      { skuId: "BT05", qty: 3 },
      { skuId: "BT06", qty: 2 },
    ],
    setB: [
      { skuId: "F3BM", qty: 1 },
      { skuId: "F3BI", qty: 1 },
      { skuId: "F3SN", qty: 1 },
      { skuId: "F3MT", qty: 1 },
      { skuId: "F3SJ", qty: 1 },
      { skuId: "F3GEO", qty: 1 },
      { skuId: "F3PSV", qty: 1 },
      { skuId: "F3PJ", qty: 1 },
    ],
    options: ["F3PM", "F3BC", "F3RBT"],
  },
  F4: {
    level: "F4",
    labelMs: "Tingkatan 4 (F4)",
    labelZh: "中四 (Tingkatan 4)",
    mode: "custom",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT02", qty: 6 },
      { skuId: "BT03", qty: 12 },
      { skuId: "BT04", qty: 4 },
      { skuId: "BT05", qty: 4 },
      { skuId: "BT06", qty: 2 },
    ],
    setB: [],
    options: [],
    customModulIds: [
      "F4BM", "F4BI", "F4MT", "F4PJ", "F4PM", "F4SN", "F4SJ", "F4PSV",
      "F4BC", "F4KIM", "F4FIZ", "F4PA", "F4AM1", "F4AM2", "F4PNI", "F4GEO",
    ],
  },
  F5: {
    level: "F5",
    labelMs: "Tingkatan 5 (F5)",
    labelZh: "中五 (Tingkatan 5)",
    mode: "custom",
    setA: [
      { skuId: "BT01", qty: 12 },
      { skuId: "BT02", qty: 6 },
      { skuId: "BT03", qty: 12 },
      { skuId: "BT04", qty: 4 },
      { skuId: "BT05", qty: 4 },
      { skuId: "BT06", qty: 2 },
    ],
    setB: [],
    options: [],
    customModulIds: [
      "F5BM", "F5BI", "F5MT", "F5PJ", "F5PM", "F5SN", "F5SJ", "F5PSV",
      "F5BC", "F5AM1", "F5AM2", "F5PA", "F5PNI", "F5KIM", "F5FIZ", "F5GEO",
    ],
  },
};

export const FORM_LEVELS: FormLevel[] = ["KP", "F1", "F2", "F3", "F4", "F5"];

export function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

export function calcComponentsTotal(
  components: SetComponent[],
  skuMap: Map<string, SkuItem>
): number {
  return roundMoney(
    components.reduce((sum, c) => {
      const sku = skuMap.get(c.skuId);
      if (!sku || !sku.active) return sum;
      return sum + sku.price * c.qty;
    }, 0)
  );
}

export function getBundleAvailability(
  components: SetComponent[],
  skuMap: Map<string, SkuItem>
): { available: boolean; shortages: Array<{ sku: SkuItem; needed: number }> } {
  const shortages: Array<{ sku: SkuItem; needed: number }> = [];
  for (const c of components) {
    const sku = skuMap.get(c.skuId);
    if (!sku) continue;
    if (!sku.active || sku.stock < c.qty) {
      shortages.push({ sku, needed: c.qty });
    }
  }
  return { available: shortages.length === 0, shortages };
}

export function buildLineItemFromSku(
  sku: SkuItem,
  qty: number,
  group: LineItemGroup
): OrderLineItem {
  return {
    skuId: sku.id,
    nameMs: sku.nameMs,
    nameZh: sku.nameZh,
    unitPrice: sku.price,
    orderedQty: qty,
    packedQty: qty,
    group,
  };
}

export function computeParcelTotals(parcel: ChildParcel): {
  ordered: number;
  packed: number;
  hasAdjustments: boolean;
} {
  let ordered = 0;
  let packed = 0;
  let hasAdjustments = false;
  for (const item of parcel.items) {
    ordered += item.unitPrice * item.orderedQty;
    packed += item.unitPrice * item.packedQty;
    if (item.packedQty !== item.orderedQty) {
      hasAdjustments = true;
    }
  }
  return {
    ordered: roundMoney(ordered),
    packed: roundMoney(packed),
    hasAdjustments,
  };
}

export function computeOrderTotals(parcels: ChildParcel[]): {
  totalOrdered: number;
  totalPacked: number;
  hasAdjustments: boolean;
} {
  let totalOrdered = 0;
  let totalPacked = 0;
  let hasAdjustments = false;
  for (const p of parcels) {
    const t = computeParcelTotals(p);
    totalOrdered += t.ordered;
    totalPacked += t.packed;
    if (t.hasAdjustments) hasAdjustments = true;
  }
  return {
    totalOrdered: roundMoney(totalOrdered),
    totalPacked: roundMoney(totalPacked),
    hasAdjustments,
  };
}

export function aggregateOrderSkuMap(
  parcels: ChildParcel[],
  field: "orderedQty" | "packedQty"
): Map<string, number> {
  const map = new Map<string, number>();
  for (const parcel of parcels) {
    for (const item of parcel.items) {
      const qty = item[field];
      if (qty > 0) {
        map.set(item.skuId, (map.get(item.skuId) ?? 0) + qty);
      }
    }
  }
  return map;
}

export interface SettlementSummary {
  packedOrderCount: number;
  completedOrderCount: number;
  readyOrderCount: number;
  acceptedOrderCount: number;
  pendingOrderCount: number;
  unpackOrderCount: number;
  totalPackedAmount: number;
  totalCompletedAmount: number;
  totalReadyUnpaidAmount: number;
  cashAmount: number;
  qrAmount: number;
  cardAmount: number;
  skuPackedCounts: Map<string, { packed: number; pendingUnpack: number; revenue: number }>;
}

export function computeSettlement(orders: Order[]): SettlementSummary {
  const summary: SettlementSummary = {
    packedOrderCount: 0,
    completedOrderCount: 0,
    readyOrderCount: 0,
    acceptedOrderCount: 0,
    pendingOrderCount: 0,
    unpackOrderCount: 0,
    totalPackedAmount: 0,
    totalCompletedAmount: 0,
    totalReadyUnpaidAmount: 0,
    cashAmount: 0,
    qrAmount: 0,
    cardAmount: 0,
    skuPackedCounts: new Map(),
  };

  for (const order of orders) {
    if (order.status === "pending") {
      summary.pendingOrderCount += 1;
      continue;
    }

    if (order.status === "cancelled") {
      if (order.needsUnpack && !order.stockReturned) {
        summary.unpackOrderCount += 1;
        for (const p of order.parcels) {
          for (const item of p.items) {
            if (item.packedQty > 0) {
              const curr = summary.skuPackedCounts.get(item.skuId) ?? {
                packed: 0,
                pendingUnpack: 0,
                revenue: 0,
              };
              curr.pendingUnpack += item.packedQty;
              summary.skuPackedCounts.set(item.skuId, curr);
            }
          }
        }
      }
      continue;
    }

    summary.packedOrderCount += 1;
    summary.totalPackedAmount = roundMoney(
      summary.totalPackedAmount + order.totalPacked
    );

    if (order.status === "accepted") summary.acceptedOrderCount += 1;
    if (order.status === "ready") {
      summary.readyOrderCount += 1;
      summary.totalReadyUnpaidAmount = roundMoney(
        summary.totalReadyUnpaidAmount + order.totalPacked
      );
    }
    if (order.status === "completed") {
      summary.completedOrderCount += 1;
      summary.totalCompletedAmount = roundMoney(
        summary.totalCompletedAmount + order.totalPacked
      );
      if (order.paymentMethod === "cash") {
        summary.cashAmount = roundMoney(summary.cashAmount + order.totalPacked);
      } else if (order.paymentMethod === "qr") {
        summary.qrAmount = roundMoney(summary.qrAmount + order.totalPacked);
      } else if (order.paymentMethod === "card") {
        summary.cardAmount = roundMoney(summary.cardAmount + order.totalPacked);
      }
    }

    for (const p of order.parcels) {
      for (const item of p.items) {
        if (item.packedQty > 0) {
          const curr = summary.skuPackedCounts.get(item.skuId) ?? {
            packed: 0,
            pendingUnpack: 0,
            revenue: 0,
          };
          curr.packed += item.packedQty;
          curr.revenue = roundMoney(
            curr.revenue + item.packedQty * item.unitPrice
          );
          summary.skuPackedCounts.set(item.skuId, curr);
        }
      }
    }
  }

  return summary;
}
