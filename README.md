# StockLite

Aplikasi web inventori ringan untuk UMKM. Mencatat produk berfoto, memantau stok, dan merekap transaksi bulanan, dengan **Google Sheets** sebagai database dan **Google Drive** sebagai penyimpanan foto. Tanpa server atau biaya tambahan.

> Proyek praktikum mandiri (Google Apps Script, Sheets, dan Drive). Skenario penggunaan masih simulasi dan belum diuji dengan UMKM nyata.

**Demo:** `[tempel URL web app /exec di sini]`
*Jika muncul "Sorry, unable to open the file", buka link lewat jendela incognito.*

## Tampilan

| Dashboard | Inventori | Rekap |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Inventori](docs/screenshots/inventori.png) | ![Rekap](docs/screenshots/rekap.png) |

## Skenario

Dirancang untuk kafe atau toko roti kecil yang masih mencatat stok di buku tulis. Pemilik sering tidak tahu produk mana yang hampir habis, berapa yang terjual, dan berapa yang rusak. StockLite menjawabnya dengan dashboard stok, peringatan stok rendah, dan rekap bulanan.

## Fitur

- **Dashboard:** total produk, kuantitas stok, nilai inventaris, stok rendah dan habis, distribusi kategori, serta produk yang perlu perhatian.
- **Manajemen produk:** tambah, ubah, hapus, cari, filter (kategori, status, kondisi stok), dan urutkan.
- **Upload foto** ke Google Drive dengan validasi jenis (JPG, PNG, WebP) dan ukuran (maks. 2 MB), termasuk drag-and-drop.
- **Penyesuaian stok:** tombol +/− cepat dan dialog "Catat stok" dengan jumlah, alasan (Terjual, Rusak/Kadaluarsa, Retur, Lainnya), dan catatan.
- **Rekap bulanan:** stok masuk, terjual, rusak/lainnya, dan estimasi penjualan. Hanya stok berstatus *Terjual* yang dihitung sebagai penjualan.
- **Responsif** untuk laptop dan HP.

## Teknologi

Google Apps Script (backend), Google Sheets (database), Google Drive (foto), HTML, CSS, dan JavaScript murni. Tanpa framework dan tanpa build tool.

## Struktur

```
src/
  Code.gs          backend: CRUD, upload, stok, rekap
  Index.html       kerangka halaman
  Styles.html      gaya
  JavaScript.html  logika frontend (google.script.run)
  appsscript.json  manifest (opsional, untuk clasp)
docs/screenshots/  tangkapan layar
```

## Cara pasang

1. Buka [script.google.com](https://script.google.com) dan buat project baru.
2. Salin `Code.gs`, lalu buat tiga file HTML bernama persis `Index`, `Styles`, dan `JavaScript`, dan isi dari file di folder `src/`.
3. Jalankan fungsi `setupInitialize()` sekali dan setujui izin. Fungsi ini membuat spreadsheet **StockLite Database** (sheet `Products`) dan folder Drive **StockLite Images**, lalu menyimpan ID-nya di Script Properties. Tidak ada ID yang di-hardcode.
4. Klik **Deploy → New deployment → Web app**. Isi *Execute as*: **Me** dan *Who has access*: **Anyone**.
5. Buka URL yang berakhiran `/exec`. Sheet `Transactions` dibuat otomatis saat transaksi pertama.

Untuk memakai spreadsheet atau folder yang sudah ada, isi `SPREADSHEET_ID` dan `DRIVE_FOLDER_ID` pada objek `CONFIG` di `Code.gs` sebelum menjalankan `setupInitialize()`.

## Struktur data

**Products:** `ID | Created_At | Product_Name | Category | Stock | Price | Image_URL | Status`
**Transactions:** `ID | Tanggal | Product_ID | Product_Name | Tipe | Jumlah | Harga | Catatan | Alasan`

## Keterbatasan

- **Belum ada login.** Siapa pun yang memiliki link bisa mengubah data. Ini sesuai ketentuan praktikum, tetapi perlu diperbaiki sebelum dipakai klien nyata.
- Stok minimal masih sama untuk semua produk (5), belum ada satuan, dan nilai inventaris memakai harga jual, bukan harga modal.
- Estimasi penjualan memakai harga produk saat transaksi dicatat.

## Rencana pengembangan

- [ ] Stok minimal per produk
- [ ] Kolom satuan (kg, pcs, pack)
- [ ] Harga modal dan perhitungan laba
- [ ] Login atau PIN, dan pemasangan di akun Google milik klien
- [ ] Pencatat pengguna pada setiap transaksi
