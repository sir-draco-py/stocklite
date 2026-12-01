/**
 * StockLite - Backend (Google Apps Script)
 * Konfigurasi: isi SPREADSHEET_ID / DRIVE_FOLDER_ID di bawah, atau kosongkan
 * lalu jalankan setupInitialize() sekali agar dibuat otomatis
 * (ID disimpan di Script Properties, tidak di-hardcode di tempat lain).
 */
const CONFIG = {
  SPREADSHEET_ID: '',
  DRIVE_FOLDER_ID: '',
  SHEET_NAME: 'Products',
  LOW_STOCK_THRESHOLD: 5,
  MAX_IMAGE_BYTES: 2 * 1024 * 1024,
  IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  HEADERS: ['ID', 'Created_At', 'Product_Name', 'Category', 'Stock', 'Price', 'Image_URL', 'Status'],
  TX_SHEET: 'Transactions',
  TX_HEADERS: ['ID', 'Tanggal', 'Product_ID', 'Product_Name', 'Tipe', 'Jumlah', 'Harga', 'Catatan', 'Alasan'],
  REASONS_OUT: ['Terjual', 'Rusak/Kadaluarsa', 'Lainnya'],
  REASONS_IN: ['Barang datang', 'Retur', 'Lainnya']
};

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('StockLite')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ---------- Setup ---------- */

function setupInitialize() {
  const props = PropertiesService.getScriptProperties();

  let ssId = CONFIG.SPREADSHEET_ID || props.getProperty('SPREADSHEET_ID');
  const ss = ssId ? SpreadsheetApp.openById(ssId) : SpreadsheetApp.create('StockLite Database');
  props.setProperty('SPREADSHEET_ID', ss.getId());

  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) {
    const first = ss.getSheets()[0];
    sh = ss.getSheets().length === 1 && first.getLastRow() === 0 ? first.setName(CONFIG.SHEET_NAME) : ss.insertSheet(CONFIG.SHEET_NAME);
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, CONFIG.HEADERS.length).setValues([CONFIG.HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }

  let folderId = CONFIG.DRIVE_FOLDER_ID || props.getProperty('DRIVE_FOLDER_ID');
  if (!folderId) folderId = DriveApp.createFolder('StockLite Images').getId();
  DriveApp.getFolderById(folderId); // validasi akses
  props.setProperty('DRIVE_FOLDER_ID', folderId);

  Logger.log('Spreadsheet: ' + ss.getUrl());
  Logger.log('Folder Drive: https://drive.google.com/drive/folders/' + folderId);
  return 'OK';
}

/* ---------- Helpers ---------- */

function getSheet_() {
  const id = CONFIG.SPREADSHEET_ID || PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Belum diinisialisasi. Jalankan setupInitialize() dari editor Apps Script.');
  const sh = SpreadsheetApp.openById(id).getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) throw new Error('Sheet "' + CONFIG.SHEET_NAME + '" tidak ditemukan. Jalankan setupInitialize().');
  return sh;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function toObj_(r) {
  return {
    id: String(r[0]),
    createdAt: r[1] instanceof Date ? r[1].toISOString() : String(r[1]),
    name: String(r[2]),
    category: String(r[3]),
    stock: Number(r[4]) || 0,
    price: Number(r[5]) || 0,
    imageUrl: String(r[6] || ''),
    status: r[7] === 'Inactive' ? 'Inactive' : 'Active'
  };
}

function readAll_() {
  const sh = getSheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, CONFIG.HEADERS.length).getValues().map(toObj_);
}

function findRow_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return -1;
  const idx = sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }).indexOf(String(id));
  return idx === -1 ? -1 : idx + 2;
}

// Cegah formula injection di Sheets
function safe_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }

function validate_(p) {
  if (!p || typeof p !== 'object') throw new Error('Data produk tidak valid.');
  const name = String(p.name || '').trim();
  const category = String(p.category || '').trim();
  const stock = Number(p.stock);
  const price = Number(p.price);
  const status = p.status === 'Inactive' ? 'Inactive' : 'Active';
  const imageUrl = String(p.imageUrl || '').trim();
  if (!name || name.length > 100) throw new Error('Nama produk wajib diisi (maks. 100 karakter).');
  if (!category || category.length > 50) throw new Error('Kategori wajib diisi (maks. 50 karakter).');
  if (!Number.isInteger(stock) || stock < 0) throw new Error('Stok harus bilangan bulat 0 atau lebih.');
  if (!isFinite(price) || price < 0) throw new Error('Harga harus 0 atau lebih.');
  if (imageUrl && imageUrl.indexOf('https://drive.google.com/thumbnail?id=') !== 0) throw new Error('URL gambar tidak valid.');
  return { name: name, category: category, stock: stock, price: price, status: status, imageUrl: imageUrl };
}

function newId_(sh) {
  const last = sh.getLastRow();
  const existing = last < 2 ? [] : sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); });
  let id;
  do { id = 'P-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(); } while (existing.indexOf(id) !== -1);
  return id;
}

/* ---------- API untuk frontend ---------- */

function getProducts() {
  return readAll_();
}

function getDashboardStats(products) {
  const list = products || readAll_();
  const low = CONFIG.LOW_STOCK_THRESHOLD;
  const active = list.filter(function (p) { return p.status === 'Active'; });
  const cats = {};
  list.forEach(function (p) { cats[p.category] = true; });
  return {
    totalProducts: list.length,
    totalQuantity: list.reduce(function (s, p) { return s + p.stock; }, 0),
    totalCategories: Object.keys(cats).length,
    lowStock: active.filter(function (p) { return p.stock > 0 && p.stock <= low; }).length,
    outOfStock: active.filter(function (p) { return p.stock === 0; }).length,
    available: active.filter(function (p) { return p.stock > low; }).length,
    recent: list.slice().sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); }).slice(0, 5)
  };
}

// Satu panggilan = satu pembacaan sheet (hemat quota)
function getAppData() {
  const products = readAll_();
  return { products: products, stats: getDashboardStats(products), lowThreshold: CONFIG.LOW_STOCK_THRESHOLD };
}

function addProduct(payload) {
  const v = validate_(payload);
  return withLock_(function () {
    const sh = getSheet_();
    const id = newId_(sh);
    const now = new Date();
    sh.appendRow([id, now, safe_(v.name), safe_(v.category), v.stock, v.price, v.imageUrl, v.status]);
    if (v.stock > 0) logTx_(id, v.name, 'Masuk', v.stock, v.price, '', 'Stok awal');
    return toObj_([id, now, v.name, v.category, v.stock, v.price, v.imageUrl, v.status]);
  });
}

function updateProduct(payload) {
  const v = validate_(payload);
  return withLock_(function () {
    const sh = getSheet_();
    const row = findRow_(sh, payload.id);
    if (row === -1) throw new Error('Produk tidak ditemukan. Muat ulang halaman.');
    const created = sh.getRange(row, 2).getValue();
    const oldStock = Number(sh.getRange(row, 5).getValue()) || 0;
    sh.getRange(row, 3, 1, 6).setValues([[safe_(v.name), safe_(v.category), v.stock, v.price, v.imageUrl, v.status]]);
    if (v.stock !== oldStock) logTx_(payload.id, v.name, v.stock > oldStock ? 'Masuk' : 'Keluar', Math.abs(v.stock - oldStock), v.price, 'Lewat form edit produk', 'Koreksi');
    return toObj_([payload.id, created, v.name, v.category, v.stock, v.price, v.imageUrl, v.status]);
  });
}

/** reason/note opsional. Tanpa reason: Keluar = 'Terjual', Masuk = 'Barang datang'. Mengembalikan stok akhir. */
function adjustStock(id, delta, reason, note) {
  delta = Number(delta);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) throw new Error('Perubahan stok tidak valid.');
  const options = delta > 0 ? CONFIG.REASONS_IN : CONFIG.REASONS_OUT;
  reason = reason ? String(reason) : options[0];
  if (options.indexOf(reason) === -1) throw new Error('Alasan tidak valid.');
  note = String(note || '').trim().slice(0, 100);
  return withLock_(function () {
    const sh = getSheet_();
    const row = findRow_(sh, id);
    if (row === -1) throw new Error('Produk tidak ditemukan.');
    const cell = sh.getRange(row, 5);
    const cur = Number(cell.getValue()) || 0;
    if (cur + delta < 0) throw new Error('Stok tidak cukup (tersedia ' + cur + ').');
    const next = cur + delta;
    cell.setValue(next);
    const info = sh.getRange(row, 3, 1, 4).getValues()[0]; // nama, kategori, stok, harga
    logTx_(id, info[0], delta > 0 ? 'Masuk' : 'Keluar', Math.abs(delta), Number(info[3]) || 0, note, reason);
    return next;
  });
}

function deleteProduct(id) {
  return withLock_(function () {
    const sh = getSheet_();
    const row = findRow_(sh, id);
    if (row === -1) throw new Error('Produk tidak ditemukan.');
    sh.deleteRow(row);
    return true;
  });
}

/** payload: { name, type, data(base64 tanpa prefix) } -> URL gambar */
function uploadImage(payload) {
  if (!payload || !payload.data) throw new Error('File gambar kosong.');
  if (CONFIG.IMAGE_TYPES.indexOf(payload.type) === -1) throw new Error('Format harus JPG, PNG, atau WebP.');
  const bytes = Utilities.base64Decode(payload.data);
  if (bytes.length > CONFIG.MAX_IMAGE_BYTES) throw new Error('Ukuran gambar maksimal 2 MB.');

  const folderId = CONFIG.DRIVE_FOLDER_ID || PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID');
  if (!folderId) throw new Error('Folder Drive belum diatur. Jalankan setupInitialize().');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[payload.type];
  const base = String(payload.name || 'product').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 40);
  const blob = Utilities.newBlob(bytes, payload.type, Date.now() + '_' + base + '.' + ext);
  const file = DriveApp.getFolderById(folderId).createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w400';
}

/* ---------- Transaksi & rekap bulanan ---------- */

// Sheet Transactions dibuat otomatis saat pertama dipakai
function getTxSheet_() {
  const id = CONFIG.SPREADSHEET_ID || PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Belum diinisialisasi. Jalankan setupInitialize().');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(CONFIG.TX_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.TX_SHEET);
    sh.getRange(1, 1, 1, CONFIG.TX_HEADERS.length).setValues([CONFIG.TX_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < CONFIG.TX_HEADERS.length) {
    sh.getRange(1, CONFIG.TX_HEADERS.length).setValue('Alasan').setFontWeight('bold'); // migrasi sheet lama
  }
  return sh;
}

function logTx_(productId, name, type, qty, price, note, reason) {
  getTxSheet_().appendRow(['T-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(), new Date(), productId, safe_(String(name)), type, qty, price, safe_(note || ''), reason || '']);
}

// Baris lama (sebelum ada kolom Alasan)
function legacyReason_(r) {
  const note = String(r[7] || '');
  if (note === 'Stok awal') return 'Stok awal';
  if (note === 'Koreksi lewat edit produk') return 'Koreksi';
  return r[4] === 'Masuk' ? 'Barang datang' : 'Terjual';
}

/** month: 'YYYY-MM'. Penjualan = stok keluar berstatus 'Terjual'; Rusak/Lainnya/Koreksi tidak dihitung sebagai penjualan. */
function getRecap(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw new Error('Format bulan tidak valid.');
  const sh = getTxSheet_(), last = sh.getLastRow(), tz = Session.getScriptTimeZone();
  const all = last < 2 ? [] : sh.getRange(2, 1, last - 1, CONFIG.TX_HEADERS.length).getValues();
  const rows = [], per = {};
  let masuk = 0, terjual = 0, lain = 0, omzet = 0;
  all.forEach(function (r) {
    const d = r[1] instanceof Date ? r[1] : new Date(r[1]);
    if (isNaN(d) || Utilities.formatDate(d, tz, 'yyyy-MM') !== month) return;
    const qty = Number(r[5]) || 0, price = Number(r[6]) || 0, isIn = r[4] === 'Masuk';
    const reason = String(r[8] || '') || legacyReason_(r);
    const p = per[r[3]] || (per[r[3]] = { name: String(r[3]), masuk: 0, terjual: 0, lain: 0 });
    if (isIn) { masuk += qty; p.masuk += qty; }
    else if (reason === 'Terjual') { terjual += qty; p.terjual += qty; omzet += qty * price; }
    else { lain += qty; p.lain += qty; }
    rows.push({ date: Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm'), name: String(r[3]), type: String(r[4]), qty: qty, reason: reason, note: String(r[7] || '') });
  });
  rows.reverse(); // terbaru di atas
  return {
    month: month, masuk: masuk, terjual: terjual, lain: lain, omzet: omzet, count: rows.length,
    perProduct: Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return b.terjual - a.terjual; }),
    rows: rows.slice(0, 200)
  };
}
