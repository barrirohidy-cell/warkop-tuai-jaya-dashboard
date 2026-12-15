// Daftarkan plugin datalabels secara global
Chart.register(ChartDataLabels);

// URL publikasi CSV tab DATA TRANSAKSI (gid=369032610)
const RAW_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vShkQkuDr_QHLcj6T0YEq9DDjMMSpg47s9jtwqHWk9jQS56P-BIMohscNeTVPk90g/pub?gid=369032610&single=true&output=csv";

function buildCsvExportUrl(url) {
  if (!url) return "";
  const trimmed = String(url).trim();

  if (
    trimmed.includes("/pub") ||
    trimmed.includes("output=csv") ||
    trimmed.includes("format=csv")
  ) {
    return trimmed;
  }

  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    const gidMatch = trimmed.match(/[?&#]gid=([0-9]+)/);
    const gidParam = gidMatch && gidMatch[1] ? `&gid=${gidMatch[1]}` : "";
    return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv${gidParam}`;
  }

  return trimmed;
}

const SHEET_CSV_URL = buildCsvExportUrl(RAW_SHEET_URL);

/**
 * Fungsi parseNum sesuai spesifikasi:
 * 1. Menghilangkan string "Rp" dan spasi.
 * 2. Menghapus tanda koma (,) dan titik (.) pemisah ribuan.
 * 3. Mengubah hasilnya menjadi tipe data angka (Number/parseFloat).
 */
function parseNum(val) {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : 0;
  }
  if (val === null || val === undefined) return 0;

  const cleaned = String(val)
    .replace(/Rp/gi, "")
    .replace(/\s+/g, "")
    .replace(/,/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "");

  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

// Format Rupiah Indonesia penuh untuk Scorecard & Tabel
function formatRupiahFull(num) {
  const safeNum = Math.round(Number(num) || 0);
  return "Rp " + safeNum.toLocaleString("id-ID");
}

// Format angka ringkas untuk label pada Chart (Rb, Jt, M, T)
function formatCompact(num) {
  const n = Number(num) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e12) return "Rp " + (n / 1e12).toFixed(1).replace(/\.0$/, "") + " T";
  if (abs >= 1e9) return "Rp " + (n / 1e9).toFixed(1).replace(/\.0$/, "") + " M";
  if (abs >= 1e6) return "Rp " + (n / 1e6).toFixed(1).replace(/\.0$/, "") + " Jt";
  if (abs >= 1e3) return "Rp " + (n / 1e3).toFixed(0) + " Rb";
  return "Rp " + n.toLocaleString("id-ID");
}

// Escape HTML untuk keamanan render teks tabel
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Master referensi Pelanggan & Produk Warkop Tuai Jaya
const MASTER_PELANGGAN = {
  P001: { nama: "AZRIL", kota: "SUMENEP" },
  P002: { nama: "FIAA", kota: "SUMENEP" },
  P003: { nama: "NABILA", kota: "SUMENEP" },
  P004: { nama: "MILA", kota: "KANGEAN" },
  P005: { nama: "PUTRI", kota: "KANGEAN" },
  P006: { nama: "SELA", kota: "PAMEKASAN" },
  P007: { nama: "AINUR", kota: "BLUTO" },
  P008: { nama: "ERIK", kota: "BLUTO" },
  P009: { nama: "ROHMAN", kota: "PAMEKASAN" },
  P010: { nama: "NAFI", kota: "SUMENEP" },
  P011: { nama: "REZAFAN", kota: "PAMEKASAN" },
  P012: { nama: "LITA", kota: "SUMENEP" },
  P013: { nama: "ROFI", kota: "SUMENEP" },
  P014: { nama: "FIRA", kota: "SUMENEP" },
  P015: { nama: "SYAFA", kota: "PAMEKASAN" }
};

const MASTER_PRODUK = {
  AMERICANO: { kategori: "MINUMAN", hpp: 4000, harga: 12000 },
  "KOPI SUSU TUAI JAYA": { kategori: "MINUMAN", hpp: 8000, harga: 15000 },
  "KOPI SUSU BUTTESCOTCH": { kategori: "MINUMAN", hpp: 8000, harga: 15000 },
  "KOPI SUSU BUTTERSCOTCH": { kategori: "MINUMAN", hpp: 8000, harga: 15000 },
  "FRENCH FRIES": { kategori: "MAKANAN", hpp: 7000, harga: 12000 },
  "INDOMIE TELUR": { kategori: "MAKANAN", hpp: 5000, harga: 8000 }
};

const NAMA_BULAN = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
];

const BULAN_JAN_JUN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun"];

// State Aplikasi
let allRecords = [];
let selectedBulan = null;
let txActiveMonth = null; // Bulan aktif khusus tabel Rincian Transaksi ("ALL" atau "Sep", "Okt", "Nov", dll.)
let txSearchQuery = "";
let lastDisplayedTxRows = [];
let exportFeedbackTimer = null;
let charts = {
  bulanan: null,
  kategori: null,
  pieBulan: null,
  metode: null
};

// Aktifkan efek gerak asap terus-menerus pada 3 garis asap di logo kopi
function initCoffeeSteamAnimation() {
  const brandIcon = document.querySelector(".brand-icon");
  if (!brandIcon) return;

  brandIcon.classList.add("steam-active");

  const svg = brandIcon.querySelector("svg");
  if (!svg) return;

  const lines = svg.querySelectorAll("line");
  lines.forEach((line, idx) => {
    const y1 = parseFloat(line.getAttribute("y1") || "0");
    const y2 = parseFloat(line.getAttribute("y2") || "0");
    // 3 garis asap ke atas biasanya berada di area atas cangkir (y <= 5)
    if (y1 <= 5 && y2 <= 5) {
      line.classList.add("coffee-steam-line", `steam-line-${idx + 1}`);
      line.style.animationDelay = `${(idx % 3) * 0.35}s`;
    }
  });
}

// Efek kilat/pulse halus saat nilai scorecard berubah
function pulseScorecardValue(el) {
  if (!el) return;
  el.classList.remove("sc-value-pulse");
  void el.offsetWidth;
  el.classList.add("sc-value-pulse");
}

// Parse tanggal menjadi objek Date (jika valid) & label tampilan rapi "02 Sep 2026"
function parseDateInfo(rawDateOrMonth) {
  if (!rawDateOrMonth) {
    return { bulan: "Lainnya", tanggalLabel: "-", sortTime: 0 };
  }
  const str = String(rawDateOrMonth).trim();

  // Format MM/DD/YYYY (bawaan Google Sheet US/ID) atau DD/MM/YYYY
  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slashMatch) {
    let p1 = parseInt(slashMatch[1], 10);
    let p2 = parseInt(slashMatch[2], 10);
    let year = parseInt(slashMatch[3], 10);
    if (year < 100) year += 2000;

    let month = p1;
    let day = p2;
    if (p1 > 12 && p2 >= 1 && p2 <= 12) {
      day = p1;
      month = p2;
    }

    if (month >= 1 && month <= 12) {
      const bulan = NAMA_BULAN[month - 1];
      const dd = String(day).padStart(2, "0");
      const sortTime = new Date(year, month - 1, day).getTime();
      return {
        bulan,
        tanggalLabel: `${dd} ${bulan} ${year}`,
        sortTime: Number.isFinite(sortTime) ? sortTime : 0
      };
    }
  }

  // Format YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (month >= 1 && month <= 12) {
      const bulan = NAMA_BULAN[month - 1];
      const dd = String(day).padStart(2, "0");
      const sortTime = new Date(year, month - 1, day).getTime();
      return {
        bulan,
        tanggalLabel: `${dd} ${bulan} ${year}`,
        sortTime: Number.isFinite(sortTime) ? sortTime : 0
      };
    }
  }

  // Cek nama bulan langsung
  const lower = str.toLowerCase();
  const mapText = [
    ["jan", "Jan"], ["feb", "Feb"], ["mar", "Mar"], ["apr", "Apr"],
    ["mei", "Mei"], ["may", "Mei"], ["jun", "Jun"], ["jul", "Jul"],
    ["agu", "Agu"], ["aug", "Agu"], ["sep", "Sep"], ["okt", "Okt"],
    ["oct", "Okt"], ["nov", "Nov"], ["des", "Des"], ["dec", "Des"]
  ];
  for (const [prefix, label] of mapText) {
    if (lower.startsWith(prefix)) {
      return { bulan: label, tanggalLabel: str, sortTime: 0 };
    }
  }

  return { bulan: str, tanggalLabel: str, sortTime: 0 };
}

// Ambil nilai kolom berdasarkan beberapa kemungkinan nama header
function getField(row, candidates) {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const foundKey = keys.find(
      (k) => k.trim().toLowerCase() === cand.trim().toLowerCase()
    );
    if (foundKey !== undefined && row[foundKey] !== "") {
      return row[foundKey];
    }
  }
  return "";
}

// Normalisasi setiap baris CSV dari Google Sheet
function normalizeRows(rawRows) {
  const normalized = [];

  for (const row of rawRows) {
    const idTrx = String(getField(row, ["ID TRANSAKSI", "ID_TRANSAKSI", "ID"])).trim();
    const produkRaw = String(getField(row, ["PRODUK", "NAMA PRODUK", "MENU"])).trim().toUpperCase();
    const tglRaw = getField(row, ["TANGGAL", "TANGGAL TRANSAKSI", "BULAN", "DATE"]);
    const rowValuesText = Object.values(row).join(" ").toUpperCase();

    // Lewati baris header berulang, baris kosong, atau baris rekap TOTAL
    if (
      !produkRaw ||
      idTrx.toUpperCase() === "ID TRANSAKSI" ||
      String(tglRaw).toUpperCase().includes("TOTAL") ||
      rowValuesText.includes("TOTAL SEPTEMBER") ||
      rowValuesText.includes("TOTAL OKTOBER") ||
      rowValuesText.includes("TOTAL NOVEMBER") ||
      rowValuesText.includes("TOTAL DESEMBER")
    ) {
      continue;
    }

    const idPel = String(getField(row, ["ID PELANGGAN", "ID_PELANGGAN"])).trim().toUpperCase();
    const namaPelRaw = String(getField(row, ["NAMA PELANGGAN", "PELANGGAN"])).trim().toUpperCase();

    const masterPel =
      MASTER_PELANGGAN[idPel] ||
      Object.values(MASTER_PELANGGAN).find((p) => p.nama === namaPelRaw);
    const masterProd = MASTER_PRODUK[produkRaw];

    const pelanggan = namaPelRaw || (masterPel ? masterPel.nama : idPel || "-");

    const kategoriRaw = String(
      getField(row, ["KATEGORI PRODUK", "KATEGORI"])
    ).trim().toUpperCase();
    const kategori = kategoriRaw || (masterProd ? masterProd.kategori : "LAINNYA");

    const jumlahOrder =
      parseNum(getField(row, ["JUMLAH ORDER", "JUMLAH TERJUAL", "QTY", "JUMLAH"])) || 1;

    const hargaSatuan =
      parseNum(getField(row, ["HARGA SATUAN", "HARGA JUAL", "HARGA"])) ||
      (masterProd ? masterProd.harga : 0);

    let totalPenjualan = parseNum(
      getField(row, ["TOTAL PENJUALAN", "TOTAL", "OMZET"])
    );
    if (totalPenjualan === 0 && hargaSatuan > 0) {
      totalPenjualan = hargaSatuan * jumlahOrder;
    }

    let labaKotor = parseNum(
      getField(row, ["LABA KOTOR", "KEUNTUNGAN", "PROFIT"])
    );
    if (labaKotor === 0) {
      const hpp =
        parseNum(getField(row, ["HPP/MODAL", "HPP", "MODAL"])) ||
        (masterProd ? masterProd.hpp : 0);
      labaKotor = hpp > 0 ? totalPenjualan - hpp * jumlahOrder : 0;
    }

    const metodeRaw = String(
      getField(row, ["METODE PEMBELIAN", "METODE PEMBAYARAN", "METODE"])
    ).trim().toUpperCase();
    const metode = metodeRaw || "TUNAI";

    const dateInfo = parseDateInfo(tglRaw);

    normalized.push({
      idTrx,
      tanggalLabel: dateInfo.tanggalLabel,
      sortTime: dateInfo.sortTime,
      bulan: dateInfo.bulan,
      pelanggan,
      kategori,
      produk: produkRaw,
      jumlahOrder,
      totalPenjualan,
      labaKotor,
      metode
    });
  }

  return normalized;
}

// Data cadangan Warkop Tuai Jaya lengkap (Sep - Nov)
function getFallbackData() {
  const raw = [
    // September
    { "ID TRANSAKSI": "TR01", TANGGAL: "9/2/2026", "ID PELANGGAN": "P001", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "1", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR02", TANGGAL: "9/4/2026", "ID PELANGGAN": "P003", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR03", TANGGAL: "9/6/2026", "ID PELANGGAN": "P002", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR04", TANGGAL: "9/8/2026", "ID PELANGGAN": "P009", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "1", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR05", TANGGAL: "9/10/2026", "ID PELANGGAN": "P005", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR06", TANGGAL: "9/12/2026", "ID PELANGGAN": "P010", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR07", TANGGAL: "9/14/2026", "ID PELANGGAN": "P004", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "1", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR08", TANGGAL: "9/16/2026", "ID PELANGGAN": "P007", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR09", TANGGAL: "9/18/2026", "ID PELANGGAN": "P008", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR10", TANGGAL: "9/20/2026", "ID PELANGGAN": "P006", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR11", TANGGAL: "9/22/2026", "ID PELANGGAN": "P012", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR12", TANGGAL: "9/24/2026", "ID PELANGGAN": "P011", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "1", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR13", TANGGAL: "9/26/2026", "ID PELANGGAN": "P013", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR14", TANGGAL: "9/28/2026", "ID PELANGGAN": "P014", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR15", TANGGAL: "9/30/2026", "ID PELANGGAN": "P015", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "TUNAI" },
    // Oktober
    { "ID TRANSAKSI": "TR01", TANGGAL: "10/2/2026", "ID PELANGGAN": "P002", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR02", TANGGAL: "10/4/2026", "ID PELANGGAN": "P004", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR03", TANGGAL: "10/6/2026", "ID PELANGGAN": "P006", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR04", TANGGAL: "10/8/2026", "ID PELANGGAN": "P008", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR05", TANGGAL: "10/10/2026", "ID PELANGGAN": "P010", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR06", TANGGAL: "10/12/2026", "ID PELANGGAN": "P003", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR07", TANGGAL: "10/14/2026", "ID PELANGGAN": "P009", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR08", TANGGAL: "10/16/2026", "ID PELANGGAN": "P005", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "2", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR09", TANGGAL: "10/18/2026", "ID PELANGGAN": "P007", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR10", TANGGAL: "10/20/2026", "ID PELANGGAN": "P011", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR11", TANGGAL: "10/22/2026", "ID PELANGGAN": "P012", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR12", TANGGAL: "10/24/2026", "ID PELANGGAN": "P013", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR13", TANGGAL: "10/26/2026", "ID PELANGGAN": "P014", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR14", TANGGAL: "10/28/2026", "ID PELANGGAN": "P015", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR15", TANGGAL: "10/30/2026", "ID PELANGGAN": "P001", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "3", "METODE PEMBELIAN": "TUNAI" },
    // November
    { "ID TRANSAKSI": "TR01", TANGGAL: "11/2/2026", "ID PELANGGAN": "P011", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR02", TANGGAL: "11/4/2026", "ID PELANGGAN": "P015", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR03", TANGGAL: "11/6/2026", "ID PELANGGAN": "P013", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR04", TANGGAL: "11/8/2026", "ID PELANGGAN": "P003", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR05", TANGGAL: "11/10/2026", "ID PELANGGAN": "P009", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR06", TANGGAL: "11/12/2026", "ID PELANGGAN": "P007", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR07", TANGGAL: "11/14/2026", "ID PELANGGAN": "P005", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR08", TANGGAL: "11/16/2026", "ID PELANGGAN": "P002", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "5", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR09", TANGGAL: "11/18/2026", "ID PELANGGAN": "P010", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR10", TANGGAL: "11/20/2026", "ID PELANGGAN": "P004", PRODUK: "AMERICANO", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR11", TANGGAL: "11/22/2026", "ID PELANGGAN": "P008", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "5", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR12", TANGGAL: "11/24/2026", "ID PELANGGAN": "P006", PRODUK: "FRENCH FRIES", "HARGA SATUAN": "Rp 12.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "TUNAI" },
    { "ID TRANSAKSI": "TR13", TANGGAL: "11/26/2026", "ID PELANGGAN": "P012", PRODUK: "KOPI SUSU BUTTESCOTCH", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "4", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR14", TANGGAL: "11/28/2026", "ID PELANGGAN": "P014", PRODUK: "INDOMIE TELUR", "HARGA SATUAN": "Rp 8.000", "JUMLAH TERJUAL": "5", "METODE PEMBELIAN": "QRIS" },
    { "ID TRANSAKSI": "TR15", TANGGAL: "11/30/2026", "ID PELANGGAN": "P001", PRODUK: "KOPI SUSU TUAI JAYA", "HARGA SATUAN": "Rp 15.000", "JUMLAH TERJUAL": "5", "METODE PEMBELIAN": "TUNAI" }
  ];
  return normalizeRows(raw);
}

// Urutkan daftar bulan unik sesuai kalender Jan - Des
function getSortedMonths(records) {
  return [...new Set(records.map((r) => r.bulan))].sort(
    (a, b) => NAMA_BULAN.indexOf(a) - NAMA_BULAN.indexOf(b)
  );
}

// Tarik data CSV langsung dari Google Sheet dengan cache-buster
async function fetchSheetData() {
  const syncText = document.getElementById("syncText");
  const lastUpdated = document.getElementById("lastUpdated");
  const btnRefresh = document.getElementById("btnManualRefresh");
  if (btnRefresh) btnRefresh.classList.add("is-syncing");

  try {
    const separator = SHEET_CSV_URL.includes("?") ? "&" : "?";
    const cacheBuster = `${SHEET_CSV_URL}${separator}t=${Date.now()}`;
    const response = await fetch(cacheBuster);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const csvText = await response.text();
    if (csvText.trim().startsWith("<!DOCTYPE html") || csvText.includes("<html")) {
      throw new Error("Sheet belum dipublikasikan ke web (CSV)");
    }

    const lines = csvText.split(/\r?\n/);
    const headerIdx = lines.findIndex((line) =>
      line.toUpperCase().includes("ID TRANSAKSI")
    );
    const csvForParse =
      headerIdx >= 0 ? lines.slice(headerIdx).join("\n") : csvText;

    const parsed = Papa.parse(csvForParse, {
      header: true,
      skipEmptyLines: true
    });

    const records = normalizeRows(parsed.data || []);
    if (records.length === 0) {
      throw new Error("Tidak ada baris transaksi valid pada CSV");
    }

    allRecords = records;
    if (syncText) {
      syncText.textContent = `Terhubung Google Sheet (${allRecords.length} baris)`;
    }
  } catch (err) {
    console.warn("Menggunakan data cadangan lokal:", err.message);
    if (allRecords.length === 0) {
      allRecords = getFallbackData();
    }
    if (syncText) {
      syncText.textContent = "Mode Offline / Data Lokal";
    }
  } finally {
    if (btnRefresh) {
      setTimeout(() => btnRefresh.classList.remove("is-syncing"), 450);
    }
  }

  // Defaultkan rincian transaksi ke bulan pertama yang tersedia (misal: Sep) agar langsung rapi per bulan
  const availableMonths = getSortedMonths(allRecords);
  if (!txActiveMonth && availableMonths.length > 0) {
    txActiveMonth = availableMonths[0];
  }

  const now = new Date();
  if (lastUpdated) {
    lastUpdated.textContent = `Update: ${now.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    })}`;
  }

  renderSlicers();
  updateDashboard();
}

// Render tombol Slicer Bulan
function renderSlicers() {
  const bulanContainer = document.getElementById("slicerBulan");
  if (!bulanContainer) return;

  const uniqueBulan = getSortedMonths(allRecords);

  const countBulan = {};
  allRecords.forEach((r) => {
    countBulan[r.bulan] = (countBulan[r.bulan] || 0) + 1;
  });

  bulanContainer.innerHTML = uniqueBulan
    .map(
      (b) => `
      <button type="button" class="slicer-item ${selectedBulan === b ? "active" : ""}" data-bulan="${escapeHtml(b)}">
        <span>${escapeHtml(b)}</span>
        <span class="slicer-badge">${countBulan[b]}</span>
      </button>`
    )
    .join("");

  bulanContainer.querySelectorAll(".slicer-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-bulan");
      selectedBulan = selectedBulan === val ? null : val;
      if (selectedBulan) {
        txActiveMonth = selectedBulan;
      }
      renderSlicers();
      updateDashboard();
    });
  });
}

// Perbarui Scorecards, Keempat Chart, dan Rincian Transaksi Per Bulan
function updateDashboard() {
  const filtered = allRecords.filter((r) => {
    const matchBulan = !selectedBulan || r.bulan === selectedBulan;
    return matchBulan;
  });

  const summaryEl = document.getElementById("activeFilterSummary");
  if (summaryEl) {
    summaryEl.textContent = selectedBulan || "Semua Bulan";
  }

  // 1. Hitung 3 Scorecard secara akurat menggunakan parseNum
  let totalPenjualan = 0;
  let totalLabaKotor = 0;
  let totalJumlahOrder = 0;

  filtered.forEach((r) => {
    totalPenjualan += parseNum(r.totalPenjualan);
    totalLabaKotor += parseNum(r.labaKotor);
    totalJumlahOrder += parseNum(r.jumlahOrder);
  });

  const scSalesEl = document.getElementById("scTotalPenjualan");
  const scProfitEl = document.getElementById("scTotalLaba");
  const scOrdersEl = document.getElementById("scJumlahOrder");

  if (scSalesEl) {
    scSalesEl.textContent = formatRupiahFull(totalPenjualan);
    pulseScorecardValue(scSalesEl);
  }
  if (scProfitEl) {
    scProfitEl.textContent = formatRupiahFull(totalLabaKotor);
    pulseScorecardValue(scProfitEl);
  }
  if (scOrdersEl) {
    scOrdersEl.textContent = totalJumlahOrder.toLocaleString("id-ID");
    pulseScorecardValue(scOrdersEl);
  }

  const marginPct =
    totalPenjualan > 0 ? ((totalLabaKotor / totalPenjualan) * 100).toFixed(1) : "0.0";
  const marginInfoEl = document.getElementById("scMarginInfo");
  const orderSubEl = document.getElementById("scOrderSub");
  if (marginInfoEl) marginInfoEl.textContent = `Margin Laba Kotor: ${marginPct}%`;
  if (orderSubEl) orderSubEl.textContent = `Dari ${filtered.length} transaksi tercatat`;

  // 2. Data Chart 1: Column Chart Total Penjualan Setiap Bulan
  const salesByMonthMap = {};
  filtered.forEach((r) => {
    salesByMonthMap[r.bulan] = (salesByMonthMap[r.bulan] || 0) + parseNum(r.totalPenjualan);
  });

  const hasJanJunData = BULAN_JAN_JUN.some((b) => (salesByMonthMap[b] || 0) > 0);
  const colLabels = hasJanJunData
    ? BULAN_JAN_JUN
    : [
        ...BULAN_JAN_JUN,
        ...Object.keys(salesByMonthMap)
          .filter((b) => !BULAN_JAN_JUN.includes(b))
          .sort((a, b) => NAMA_BULAN.indexOf(a) - NAMA_BULAN.indexOf(b))
      ];

  const colValues = colLabels.map((b) => salesByMonthMap[b] || 0);

  // 3. Data Chart 2: Horizontal Bar Chart Top 3 Kategori Produk Terlaris
  const salesByKategori = {};
  filtered.forEach((r) => {
    salesByKategori[r.kategori] = (salesByKategori[r.kategori] || 0) + parseNum(r.totalPenjualan);
  });
  const top3Kategori = Object.entries(salesByKategori)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const katLabels = top3Kategori.map((item) => item[0]);
  const katValues = top3Kategori.map((item) => item[1]);

  // 4. Data Chart 3: Pie Chart Perbandingan Penjualan Setiap Bulan (%)
  const activeMonths = Object.entries(salesByMonthMap)
    .filter(([, val]) => val > 0)
    .sort((a, b) => NAMA_BULAN.indexOf(a[0]) - NAMA_BULAN.indexOf(b[0]));

  const pieLabels = activeMonths.map((m) => m[0]);
  const pieValues = activeMonths.map((m) => m[1]);

  // 5. Data Chart 4: Doughnut Chart Metode Pembelian Paling Banyak Dipilih Pelanggan
  const metodeMap = {};
  filtered.forEach((r) => {
    metodeMap[r.metode] = (metodeMap[r.metode] || 0) + 1;
  });
  const metodeSorted = Object.entries(metodeMap).sort((a, b) => b[1] - a[1]);
  const metodeLabels = metodeSorted.map((m) => m[0]);
  const metodeValues = metodeSorted.map((m) => m[1]);

  renderCharts({
    colLabels,
    colValues,
    katLabels,
    katValues,
    pieLabels,
    pieValues,
    metodeLabels,
    metodeValues
  });

  // 6. Render Rincian Transaksi Per Bulan (bisa digeser)
  renderTransactionsSection();
}

// Render tab bulan yang bisa digeser + baris transaksi per bulan
function renderTransactionsSection() {
  const tabsContainer = document.getElementById("txMonthTabs");
  const tableBody = document.getElementById("txTableBody");
  const monthBadge = document.getElementById("txActiveMonthBadge");
  const summaryCount = document.getElementById("txSummaryCount");
  const monthSalesEl = document.getElementById("txMonthSales");
  const monthProfitEl = document.getElementById("txMonthProfit");
  const btnPrev = document.getElementById("btnPrevMonth");
  const btnNext = document.getElementById("btnNextMonth");

  if (!tabsContainer || !tableBody) return;

  const availableMonths = getSortedMonths(allRecords);
  const tabOptions = [...availableMonths, "ALL"];

  if (!txActiveMonth || !tabOptions.includes(txActiveMonth)) {
    txActiveMonth = availableMonths.length > 0 ? availableMonths[0] : "ALL";
  }

  // Render pill bulan (misal: Sep, Okt, Nov, Semua)
  tabsContainer.innerHTML = tabOptions
    .map((m) => {
      const label = m === "ALL" ? "Semua" : m;
      const isActive = txActiveMonth === m;
      return `
        <button
          type="button"
          class="tx-month-pill ${isActive ? "active" : ""}"
          role="tab"
          aria-selected="${isActive}"
          data-tx-month="${escapeHtml(m)}"
        >${escapeHtml(label)}</button>`;
    })
    .join("");

  // Auto-scroll pill bulan aktif ke tengah saat digeser
  const activePillEl = tabsContainer.querySelector(".tx-month-pill.active");
  if (activePillEl) {
    activePillEl.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  // Pasang klik pada masing-masing pill bulan
  tabsContainer.querySelectorAll(".tx-month-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      txActiveMonth = pill.getAttribute("data-tx-month");
      renderTransactionsSection();
    });
  });

  // Atur status tombol Prev & Next untuk menggeser bulan
  const currentIndex = tabOptions.indexOf(txActiveMonth);
  if (btnPrev) btnPrev.disabled = currentIndex <= 0;
  if (btnNext) btnNext.disabled = currentIndex === -1 || currentIndex >= tabOptions.length - 1;

  // Filter data transaksi sesuai bulan aktif di Rincian Transaksi + kata kunci pencarian
  const query = txSearchQuery.trim().toLowerCase();
  const txRows = allRecords
    .filter((r) => {
      const matchMonth = txActiveMonth === "ALL" || r.bulan === txActiveMonth;
      if (!matchMonth) return false;
      if (!query) return true;

      const haystack = [
        r.tanggalLabel,
        r.idTrx,
        r.pelanggan,
        r.produk,
        r.kategori,
        r.metode
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => a.sortTime - b.sortTime);

  lastDisplayedTxRows = txRows;

  // Hitung ringkasan omzet & laba bulan yang sedang dilihat
  let monthSales = 0;
  let monthProfit = 0;
  txRows.forEach((r) => {
    monthSales += parseNum(r.totalPenjualan);
    monthProfit += parseNum(r.labaKotor);
  });

  const activeLabel =
    txActiveMonth === "ALL" ? "Semua Bulan" : `Bulan ${txActiveMonth}`;
  if (monthBadge) monthBadge.textContent = activeLabel;
  if (summaryCount) {
    const searchNote = query ? ` • Pencarian: "${txSearchQuery.trim()}"` : "";
    summaryCount.textContent = `Menampilkan ${txRows.length} transaksi (${activeLabel}${searchNote})`;
  }
  if (monthSalesEl) monthSalesEl.textContent = formatRupiahFull(monthSales);
  if (monthProfitEl) monthProfitEl.textContent = formatRupiahFull(monthProfit);

  if (txRows.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="8" class="tx-empty-state">
          Tidak ada rincian transaksi yang cocok pada ${escapeHtml(activeLabel)}.
        </td>
      </tr>`;
    return;
  }

  tableBody.innerHTML = txRows
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.tanggalLabel)}</td>
        <td><span class="tx-id-badge">${escapeHtml(r.idTrx)}</span></td>
        <td><strong>${escapeHtml(r.pelanggan)}</strong></td>
        <td>${escapeHtml(r.produk)}</td>
        <td>${escapeHtml(r.metode)}</td>
        <td class="num">${r.jumlahOrder.toLocaleString("id-ID")}</td>
        <td class="num"><strong>${formatRupiahFull(r.totalPenjualan)}</strong></td>
        <td class="num">${formatRupiahFull(r.labaKotor)}</td>
      </tr>`
    )
    .join("");
}

// Escape satu nilai sel untuk format CSV standar
function csvCell(value) {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  return `"${str.replace(/"/g, '""')}"`;
}

// Export CSV sesuai baris Rincian Transaksi yang sedang tampil (bulan aktif + pencarian)
function exportTransactionsToCsv() {
  const btnExport = document.getElementById("btnExportCsv");
  const rowsToExport = lastDisplayedTxRows || [];

  const headers = [
    "Tanggal",
    "Bulan",
    "ID Transaksi",
    "Pelanggan",
    "Produk",
    "Kategori",
    "Metode Pembelian",
    "Jumlah Order",
    "Total Penjualan",
    "Laba Kotor"
  ];

  const csvLines = [headers.map(csvCell).join(",")];

  rowsToExport.forEach((r) => {
    csvLines.push(
      [
        r.tanggalLabel,
        r.bulan,
        r.idTrx,
        r.pelanggan,
        r.produk,
        r.kategori,
        r.metode,
        parseNum(r.jumlahOrder),
        Math.round(parseNum(r.totalPenjualan)),
        Math.round(parseNum(r.labaKotor))
      ]
        .map(csvCell)
        .join(",")
    );
  });

  // Tambahkan UTF-8 BOM agar karakter & angka rapi saat dibuka di Microsoft Excel
  const bom = "\uFEFF";
  const blob = new Blob([bom + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;"
  });

  const monthSlug =
    txActiveMonth && txActiveMonth !== "ALL" ? txActiveMonth : "Semua-Bulan";
  const searchSlug = txSearchQuery.trim()
    ? `-${txSearchQuery.trim().toLowerCase().replace(/[^a-z0-9]+/gi, "-")}`
    : "";
  const fileName = `rincian-transaksi-warkop-tuai-jaya-${monthSlug}${searchSlug}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  if (btnExport) {
    const labelSpan = btnExport.querySelector("span") || btnExport;
    const originalText = btnExport.dataset.defaultText || labelSpan.textContent;
    btnExport.dataset.defaultText = originalText;

    btnExport.classList.add("is-exported");
    labelSpan.textContent = `CSV Diunduh (${rowsToExport.length})`;

    if (exportFeedbackTimer) clearTimeout(exportFeedbackTimer);
    exportFeedbackTimer = setTimeout(() => {
      btnExport.classList.remove("is-exported");
      labelSpan.textContent = originalText;
    }, 2000);
  }
}

function renderCharts(data) {
  const paletteWarm = ["#b85d34", "#d4894a", "#2e7d5b", "#c9933b", "#7f5539", "#a47148"];

  Object.keys(charts).forEach((key) => {
    if (charts[key]) {
      charts[key].destroy();
    }
  });

  // CHART 1: Column Chart Total Penjualan Setiap Bulan
  const ctx1 = document.getElementById("chartBulanan").getContext("2d");
  charts.bulanan = new Chart(ctx1, {
    type: "bar",
    data: {
      labels: data.colLabels,
      datasets: [
        {
          label: "Total Penjualan",
          data: data.colValues,
          backgroundColor: "#b85d34",
          borderRadius: 6,
          maxBarThickness: 38
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 24, right: 10, left: 4, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => " " + formatRupiahFull(ctx.raw)
          }
        },
        datalabels: {
          anchor: "end",
          align: "top",
          offset: 2,
          color: "#2c1e16",
          font: { size: 10, weight: "700" },
          formatter: (val) => (val > 0 ? formatCompact(val) : "")
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#6e5849", font: { size: 11, weight: "600" } }
        },
        y: {
          beginAtZero: true,
          grid: { color: "#efe5da" },
          ticks: {
            color: "#6e5849",
            font: { size: 10 },
            callback: (v) => formatCompact(v)
          }
        }
      }
    }
  });

  // CHART 2: Horizontal Bar Chart Top 3 Kategori Produk Terlaris
  const ctx2 = document.getElementById("chartKategori").getContext("2d");
  charts.kategori = new Chart(ctx2, {
    type: "bar",
    data: {
      labels: data.katLabels,
      datasets: [
        {
          label: "Total Penjualan",
          data: data.katValues,
          backgroundColor: ["#b85d34", "#d4894a", "#c9933b"],
          borderRadius: 6,
          maxBarThickness: 34
        }
      ]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 6, right: 64, left: 4, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => " " + formatRupiahFull(ctx.raw)
          }
        },
        datalabels: {
          anchor: "end",
          align: "right",
          offset: 6,
          color: "#2c1e16",
          font: { size: 10.5, weight: "700" },
          formatter: (val) => formatCompact(val)
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: "#efe5da" },
          ticks: {
            color: "#6e5849",
            font: { size: 10 },
            callback: (v) => formatCompact(v)
          }
        },
        y: {
          grid: { display: false },
          ticks: { color: "#2c1e16", font: { size: 11, weight: "700" } }
        }
      }
    }
  });

  // CHART 3: Pie Chart Perbandingan Penjualan Setiap Bulan (%)
  const ctx3 = document.getElementById("chartPieBulan").getContext("2d");
  charts.pieBulan = new Chart(ctx3, {
    type: "pie",
    data: {
      labels: data.pieLabels,
      datasets: [
        {
          data: data.pieValues,
          backgroundColor: paletteWarm,
          borderColor: "#ffffff",
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: 8 },
      plugins: {
        legend: {
          position: "right",
          labels: {
            boxWidth: 12,
            padding: 12,
            color: "#2c1e16",
            font: { size: 11, weight: "600" }
          }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : 0;
              return ` ${ctx.label}: ${formatRupiahFull(ctx.raw)} (${pct}%)`;
            }
          }
        },
        datalabels: {
          color: "#ffffff",
          font: { size: 11, weight: "800" },
          formatter: (val, ctx) => {
            const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
            if (!total || !val) return "";
            const pct = ((val / total) * 100).toFixed(1);
            return `${pct}%`;
          }
        }
      }
    }
  });

  // CHART 4: Doughnut Chart Metode Pembelian Paling Banyak Dipilih Pelanggan
  const ctx4 = document.getElementById("chartMetode").getContext("2d");
  charts.metode = new Chart(ctx4, {
    type: "doughnut",
    data: {
      labels: data.metodeLabels,
      datasets: [
        {
          data: data.metodeValues,
          backgroundColor: ["#2e7d5b", "#d4894a", "#b85d34", "#c9933b"],
          borderColor: "#ffffff",
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      layout: { padding: 8 },
      plugins: {
        legend: {
          position: "right",
          labels: {
            boxWidth: 12,
            padding: 12,
            color: "#2c1e16",
            font: { size: 11, weight: "600" }
          }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total > 0 ? ((ctx.raw / total) * 100).toFixed(1) : 0;
              return ` ${ctx.label}: ${ctx.raw} order (${pct}%)`;
            }
          }
        },
        datalabels: {
          color: "#ffffff",
          clamp: true,
          clip: false,
          font: { size: 10, weight: "700" },
          formatter: (val, ctx) => {
            const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
            if (!total || !val) return "";
            const pct = ((val / total) * 100).toFixed(0);
            return `${pct}%`;
          }
        }
      }
    }
  });
}

// Event listener tombol kontrol slicer & refresh
document.getElementById("clearBulan")?.addEventListener("click", () => {
  selectedBulan = null;
  renderSlicers();
  updateDashboard();
});

document.getElementById("resetAllFilters")?.addEventListener("click", () => {
  selectedBulan = null;
  txSearchQuery = "";
  const searchInput = document.getElementById("txSearchInput");
  if (searchInput) searchInput.value = "";
  const months = getSortedMonths(allRecords);
  txActiveMonth = months.length > 0 ? months[0] : "ALL";
  renderSlicers();
  updateDashboard();
});

document.getElementById("btnManualRefresh")?.addEventListener("click", () => {
  fetchSheetData();
});

// Navigasi geser bulan pada Rincian Transaksi (Prev / Next)
document.getElementById("btnPrevMonth")?.addEventListener("click", () => {
  const tabOptions = [...getSortedMonths(allRecords), "ALL"];
  const idx = tabOptions.indexOf(txActiveMonth);
  if (idx > 0) {
    txActiveMonth = tabOptions[idx - 1];
    renderTransactionsSection();
  }
});

document.getElementById("btnNextMonth")?.addEventListener("click", () => {
  const tabOptions = [...getSortedMonths(allRecords), "ALL"];
  const idx = tabOptions.indexOf(txActiveMonth);
  if (idx >= 0 && idx < tabOptions.length - 1) {
    txActiveMonth = tabOptions[idx + 1];
    renderTransactionsSection();
  }
});

// Pencarian real-time di dalam Rincian Transaksi
document.getElementById("txSearchInput")?.addEventListener("input", (e) => {
  txSearchQuery = e.target.value || "";
  renderTransactionsSection();
});

// Export CSV Rincian Transaksi sesuai bulan aktif & pencarian
document.getElementById("btnExportCsv")?.addEventListener("click", () => {
  exportTransactionsToCsv();
});

// Inisialisasi animasi asap logo kopi, data awal & polling otomatis setiap 30 detik
initCoffeeSteamAnimation();
fetchSheetData();
setInterval(fetchSheetData, 30000);
