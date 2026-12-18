# StokKu — Manajemen Inventaris UMKM

Aplikasi inventaris offline untuk warung/toko kecil yang selama ini mencatat
stok di buku atau spreadsheet lepas: stok sering selisih, tidak tahu modal yang
tertahan di gudang, dan baru sadar barang habis saat pelanggan bertanya.

StokKu mencatat setiap barang masuk/keluar/opname, lalu menurunkan semua
angka dari **lapisan FIFO** — jadi nilai persediaan, HPP, dan margin selalu
konsisten dengan stok fisik, bukan angka ketikan yang bisa menyimpang.

## Fitur

- **CRUD produk** — SKU unik (duplikat ditolak), kategori, satuan, harga jual,
  titik pesan ulang, lead time. Cari, filter kategori/status, urut
  nama/stok/nilai/margin.
- **Transaksi stok FIFO** — barang masuk menambah lapisan berbiaya; barang
  keluar mengonsumsi lapisan tertua dan menghitung HPP otomatis; opname
  menyetel stok ke hasil hitung fisik (selisih tercatat). Keluar melebihi
  stok ditolak.
- **Dasbor** — nilai persediaan (FIFO), potensi omzet stok, stok
  menipis/habis, laba kotor tercatat, modal stok mati (tak bergerak 60 hari).
- **Klasifikasi ABC (Pareto)** — kelas A/B/C dari nilai pemakaian, supaya
  produk penyumbang omzet terbesar tidak pernah kosong.
- **Rekomendasi pesan ulang** — rata-rata keluar harian 30 hari, perkiraan
  hari kecukupan stok, saran jumlah pesan (lead time + buffer 7 hari + titik
  pesan − stok), pembanding EOQ klasik, dan estimasi biaya kulakan.
- **Insight otomatis** — stok habis/menipis, stok cukup lebih pendek dari
  lead time, margin tipis <10%, stok mati, daftar kelas A.
- **Grafik** nilai stok per kategori (canvas, tanpa library).
- **Impor/ekspor** — CSV produk (baris rusak & SKU duplikat dilaporkan,
  bukan menggagalkan semua) dan backup JSON penuh (produk + transaksi).
- **Offline & persisten** — data di `localStorage`, tanpa akun, tanpa API
  key, tanpa build step. Tema terang/gelap mengikuti sistem, responsif.
- Data contoh warung kelontong (10 produk, riwayat penjualan 14 hari)
  langsung terisi saat pertama dibuka.

## Cara menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
npx serve .
# lalu buka alamat yang ditampilkan
```

## Cara menjalankan test

Butuh Node.js ≥ 18 (test runner bawaan, tanpa dependensi):

```bash
npm test
# setara: node --test tests/core.test.js
```

17 unit test mencakup FIFO/HPP, penolakan stok minus, opname, validasi SKU,
rata-rata keluar & hari kecukupan, rekomendasi reorder + EOQ, klasifikasi
ABC, ringkasan/stok mati, insight, query/filter, roundtrip CSV beserta
baris rusak, dan sanitasi data impor.

## Struktur folder

```
2026-12-18-pagi-stokku/
├── index.html          # struktur halaman + dialog form
├── css/
│   └── styles.css      # tema, layout responsif, mode gelap
├── js/
│   ├── core.js         # logika inventaris murni (FIFO, ABC, EOQ, CSV) — dipakai browser & test
│   └── app.js          # wiring UI: render, form, localStorage, impor/ekspor, grafik canvas
├── tests/
│   └── core.test.js    # 17 unit test (node --test)
├── sample-data.csv     # contoh format impor CSV produk
└── package.json
```

## Catatan desain

- Stok **tidak** disimpan sebagai angka: stok = jumlah lapisan FIFO. Ini
  mencegah kelas bug "stok 10 tapi nilai Rp0" dan membuat HPP selalu bisa
  ditelusuri ke pembelian asalnya.
- `core.js` bebas DOM dan memakai pola UMD sederhana, sehingga logika yang
  sama persis diuji di Node dan dijalankan browser — tidak ada salinan kedua.
- Semua input dari file/storage disanitasi (`sanitizeState`,
  `importProductsCsv`): angka negatif dijepit, baris rusak dilewati dengan
  laporan, transaksi yatim dibuang.

## Ide pengembangan lanjutan

- Multi-gudang / multi-cabang dengan transfer antar lokasi.
- Barcode scanner lewat kamera (`BarcodeDetector`) untuk SKU.
- Harga jual bertingkat (grosir/eceran) dan diskon per transaksi.
- Laporan laba per periode + ekspor PDF untuk pembukuan.
- Sinkronisasi opsional (mis. file di Google Drive) untuk dipakai >1 perangkat.
