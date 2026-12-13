# ArusKas — Dashboard Keuangan Pribadi 💸

Dashboard keuangan pribadi yang jalan sepenuhnya di browser: catat pemasukan
dan pengeluaran, pantau anggaran per kategori, lihat grafik arus kas, dan
dapatkan insight otomatis — tanpa akun, tanpa server, tanpa library eksternal.

## Masalah yang diselesaikan

Mencatat keuangan di spreadsheet itu fleksibel tapi melelahkan: tidak ada
peringatan anggaran, tidak ada grafik yang langsung terbaca, dan ringkasan
bulanan harus dihitung manual. Aplikasi keuangan komersial menyelesaikan itu,
tapi data harus diserahkan ke server pihak ketiga.

ArusKas mengambil jalan tengah: pengalaman dashboard modern dengan data yang
**tetap lokal** di browser pengguna (localStorage), plus impor/ekspor CSV
supaya data tidak terkunci di satu aplikasi.

## Fitur

- **Perbandingan 6 bulan terakhir** — grafik batang pemasukan vs pengeluaran
  per bulan plus daftar surplus tiap bulan.
- **Target tabungan** — isi tabungan saat ini + target, ArusKas memproyeksi
  kapan tercapai dari rata-rata surplus bulananmu (tersimpan di localStorage).

- **CRUD transaksi** — tanggal, keterangan, kategori, tipe masuk/keluar,
  nominal; validasi di sisi klien, tersimpan di `localStorage`.
- **Data contoh realistis** dua bulan saat pertama dibuka (termasuk gaji,
  freelance, belanja, tagihan) supaya dashboard langsung terasa hidup.
- **Filter** per bulan, kategori, tipe, dan pencarian keterangan.
- **Ringkasan bulan ini** — pemasukan, pengeluaran, saldo, rata-rata
  pengeluaran harian, dan savings rate.
- **Grafik arus kas harian** (canvas, digambar manual tanpa library):
  batang masuk/keluar per hari + garis saldo kumulatif.
- **Grafik pengeluaran per kategori** (donat canvas) dengan legenda persen.
- **Anggaran per kategori** — atur batas bulanan, progress bar berubah
  kuning saat ≥80% dan merah + peringatan saat lewat anggaran.
- **Insight otomatis** — kategori pengeluaran terbesar, tren pengeluaran
  vs bulan sebelumnya, hari terboros, dan status saldo/savings rate.
- **Impor CSV** dengan validasi per baris: baris yang rusak dilaporkan
  (nomor baris + alasan) tanpa membatalkan baris yang valid.
- **Ekspor CSV** seluruh transaksi, format yang sama dengan impor
  (round-trip aman, termasuk keterangan berkoma).
- **Format Rupiah** (`Rp1.250.000`), responsif untuk layar kecil,
  dan empty state yang jelas saat tidak ada data.

## Cara menjalankan

Tidak perlu build. Pilih salah satu:

```bash
# Opsi 1: buka langsung
open index.html            # atau klik dua kali file-nya

# Opsi 2: server statis lokal (disarankan)
npx serve .
# lalu buka http://localhost:3000
```

## Cara test

Logika inti (`assets/finance.js`) adalah fungsi murni dan diuji dengan
test runner bawaan Node — tanpa dependensi apa pun:

```bash
node --test
```

Test mencakup format Rupiah, parsing nominal format Indonesia, validasi
transaksi, parse CSV (termasuk baris gagal dan header Inggris), round-trip
ekspor→impor, ringkasan bulanan, pengelompokan kategori, deret harian +
saldo kumulatif, status anggaran (lewat/mendekati batas), dan insight
(tren, hari terboros, bulan tanpa pembanding).

## Struktur folder

```
2026-12-13-bonus-aruskas/
├── index.html            # struktur halaman dashboard
├── assets/
│   ├── styles.css        # tampilan (responsif, tanpa framework)
│   ├── finance.js        # logika inti murni: CSV, agregasi, anggaran, insight
│   └── app.js            # state, localStorage, render, grafik canvas
├── tests/
│   └── finance.test.js   # unit test (node --test)
├── sample-data.csv       # contoh file impor
└── README.md
```

Pemisahan `finance.js` (murni, teruji) dari `app.js` (UI) membuat logika
keuangan bisa dipakai ulang — misalnya untuk versi CLI atau backend —
tanpa menyentuh DOM.

## Format CSV

Header Bahasa Indonesia (header Inggris `date,description,category,type,amount`
juga diterima):

```csv
tanggal,keterangan,kategori,tipe,nominal
2026-12-01,Gaji bulanan,Gaji,masuk,6500000
2026-12-04,Makan siang kantor,Makanan,keluar,45000
2026-12-08,"Makan malam, keluarga",Makanan,keluar,Rp385.000
```

- `tanggal`: `YYYY-MM-DD`
- `tipe`: `masuk` / `keluar` (alias `income` / `expense` diterima)
- `nominal`: angka rupiah; format `Rp385.000` juga diterima
- Keterangan berkoma harus diapit tanda kutip, seperti CSV standar

Lihat `sample-data.csv` untuk contoh lengkap yang siap diimpor.

## Ide lanjutan

- Transaksi berulang (gaji, langganan) yang dibuat otomatis tiap bulan.
- Ekspor laporan PDF.
- Sinkronisasi opsional terenkripsi antar-perangkat.
- Kategori kustom dengan ikon dan warna sendiri.
