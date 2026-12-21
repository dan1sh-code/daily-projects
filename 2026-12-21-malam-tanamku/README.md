# 🌱 TanamKu — Perencana Kebun & Petak Tanam

Aplikasi web offline untuk merencanakan kebun rumahan / lahan kecil secara
terukur: berapa tanaman yang muat di petakmu, berapa liter air yang dibutuhkan
hari ini, kapan pupuk susulan, dan kapan panennya — bukan sekadar menebak.

## Masalah yang diselesaikan

Berkebun sering gagal bukan karena malas, tapi karena perencanaan yang kabur:
jarak tanam terlalu rapat, penyiraman tidak konsisten, pupuk susulan terlewat,
dan panen kelewat sampai busuk. TanamKu mengubah ukuran petak + jenis tanaman +
tanggal tanam menjadi angka dan jadwal yang konkret, lalu mengingatkan lewat
daftar tugas perawatan otomatis.

## Fitur

- **Katalog 12 tanaman** (cabai, tomat, kangkung, bayam, sawi, terong, timun,
  wortel, jagung, kacang panjang, bawang merah, selada) dengan data jarak
  tanam, umur panen, kebutuhan air, hasil per tanaman, rentang suhu, kebutuhan
  sinar, dosis pupuk, dan tanah yang cocok.
- **Layout petak visual (SVG)** — denah titik tanaman sesuai jarak tanam
  sebenarnya (baris × kolom, kepadatan per m²), termasuk peringatan bila petak
  terlalu kecil untuk satu tanaman pun.
- **Kebutuhan air harian** dalam liter: `mm/hari × luas m²`, disesuaikan jenis
  tanah (pasir lebih boros, liat menahan air), fase tumbuh (perkecambahan →
  vegetatif → generatif → siap panen), dan dikurangi hujan hari ini.
- **Skor kecocokan lahan 0–100** dari jam sinar, suhu hari ini, dan jenis tanah,
  lengkap dengan alasan per faktor; estimasi hasil panen (kg) diskalakan skor ini.
- **Jadwal panen & fase tumbuh** — tanggal perkiraan panen, sisa hari, progres,
  status belum tanam / tumbuh / siap panen / lewat panen.
- **Rencana pupuk** 3 aplikasi (dasar + 2 susulan) dengan gram per aplikasi.
- **Tugas perawatan otomatis 14 hari ke depan** (siram berkala sesuai tanah,
  pupuk, penyiangan, cek perkecambahan, panen) dengan centang selesai yang
  tersimpan.
- **CRUD petak** (tambah/ubah/duplikat/hapus) + cari, filter tanaman & status,
  urutkan (panen terdekat, nama, luas, air); pratinjau perhitungan langsung di
  formulir sebelum disimpan.
- **Visualisasi**: grafik batang kebutuhan air per petak, linimasa tanam→panen
  dengan penanda hari ini, rekap per tanaman, statistik ringkasan kebun.
- **Impor/ekspor JSON** (tervalidasi, baris rusak dilewati dengan laporan) dan
  **ekspor CSV**; data contoh siap pakai; semua tersimpan di `localStorage`.
- Tanpa akun, tanpa API key, tanpa server — cukup buka file-nya.

## Cara menjalankan

Buka `index.html` langsung di browser, atau jalankan server statis:

```bash
npm start          # http://localhost:4173 (npx serve)
# atau: python3 -m http.server 8000
```

## Cara menjalankan test

Logika inti (`js/core.js`) murni tanpa DOM dan diuji dengan test runner bawaan
Node (≥ 18), tanpa dependensi:

```bash
npm test           # node --test tests/core.test.js
```

16 unit test mencakup layout jarak tanam, fase tumbuh, perhitungan air
(termasuk hujan & jenis tanah), jadwal panen, skor kecocokan, estimasi hasil,
rencana pupuk, generator tugas, ringkasan, filter, validasi, impor JSON, dan
ekspor CSV.

## Struktur folder

```
2026-12-21-malam-tanamku/
├── index.html        # struktur halaman + dialog formulir petak
├── css/style.css     # tema hijau, kartu petak, panel, responsif
├── js/
│   ├── core.js       # logika murni: katalog, layout, air, panen, skor, tugas, CSV/JSON
│   └── app.js        # render UI, state localStorage, event, grafik & linimasa
├── tests/core.test.js
├── package.json
└── README.md
```

## Catatan data

Angka jarak tanam, umur panen, kebutuhan air, dan dosis pupuk adalah nilai
acuan umum untuk perencanaan kebun rumahan. Hasil sebenarnya bergantung pada
varietas, musim, dan kondisi lahan — sesuaikan dengan pengalaman di lapangan.

## Ide pengembangan lanjutan

- Prakiraan cuaca (Open-Meteo, gratis tanpa key) untuk mengisi suhu & hujan otomatis.
- Rotasi tanaman: peringatan menanam famili yang sama berturut-turut di petak yang sama.
- Catatan panen aktual vs estimasi untuk kalibrasi hasil per tanaman.
- Pengingat notifikasi browser untuk tugas hari ini dan panen yang mendekat.
- Mode hidroponik: kebutuhan nutrisi (ppm/EC) dan jadwal ganti larutan.
