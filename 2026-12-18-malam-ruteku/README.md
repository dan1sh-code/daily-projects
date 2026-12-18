# 🛵 RuteKu — Optimizer Rute Kurir & Pengiriman

Kurir dan UMKM sering mengantar paket mengikuti urutan daftar masuk, bukan urutan
geografis — hasilnya bolak-balik, boros bensin, dan telat. RuteKu menyusun urutan
kunjungan **paling pendek dari depot** secara offline di browser, lengkap dengan
jadwal tiba per titik dan estimasi biaya perjalanan.

## Fitur

- **Optimizer rute (TSP heuristik)**: multi-start nearest-neighbor (tiap titik
  dicoba sebagai awal) lalu diperbaiki dengan **2-opt** dan **or-opt**; untuk
  ≤ 9 titik hasilnya dibandingkan dengan **optimal eksak brute-force** dan
  selisihnya ditampilkan jujur.
- **Perbandingan strategi**: urutan input apa adanya vs nearest-neighbor vs
  RuteKu vs optimal — terlihat berapa persen jarak yang dihemat.
- **Peta rute canvas** (proyeksi equirectangular, tanpa tile/API key): depot ★,
  nomor urutan kunjungan, garis rute pulang-pergi.
- **Jadwal tiba per titik**: jam berangkat, kecepatan rata-rata, waktu layanan,
  jendela waktu penerima (tunggu bila kepagian, badge **telat** bila lewat batas),
  perkiraan jam selesai.
- **Estimasi BBM & emisi**: liter, biaya rupiah, kg CO₂ dari konsumsi kendaraan.
- **Kelola titik antar**: tambah/edit/hapus, prioritas 1–3, catatan, tandai sudah
  diantar (keluar dari rute), cari & filter.
- **Impor/ekspor CSV & JSON** dengan laporan baris rusak; data contoh 8 titik di
  Bandar Lampung; tersimpan otomatis di `localStorage`; tema terang/gelap;
  responsif. Tanpa API key, tanpa server.

> Jarak dihitung garis lurus (haversine). Untuk navigasi jalan sebenarnya,
> gunakan urutannya di aplikasi peta favoritmu.

## Menjalankan

Buka `index.html` di browser — selesai. Atau sajikan folder ini:

```bash
python3 -m http.server 8000   # lalu buka http://localhost:8000
```

## Test

```bash
node --test tests/core.test.js   # atau: npm test
```

18 unit test untuk logika inti: haversine/bearing, validasi titik, matriks jarak,
nearest-neighbor, 2-opt, jaminan optimizer tidak lebih buruk dari baseline,
gap terhadap optimal eksak, jadwal tunggu/telat, estimasi BBM, CSV round-trip,
sanitasi impor, pencarian, dan proyeksi peta.

## Struktur

```
index.html          halaman utama
css/styles.css      tema terang/gelap, layout responsif
js/core.js          logika murni: jarak, optimizer, jadwal, CSV (tanpa DOM)
js/app.js           UI: CRUD, peta canvas, localStorage, impor/ekspor
tests/core.test.js  unit test (node:test)
sample-data.csv     contoh titik antar untuk diimpor
```

## Ide pengembangan

- Jarak jalan asli via OSRM/OpenRouteService (dengan fallback haversine offline).
- Banyak kurir sekaligus: bagi titik ke beberapa rute (vehicle routing sederhana).
- Kapasitas kendaraan (berat/volume paket) dan batas jam kerja.
- Klik peta untuk menambah titik; geocoding nama tempat.
- Mode "antar sekarang": urutkan ulang sisa titik dari posisi GPS saat ini.
