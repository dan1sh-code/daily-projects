# LatihKu 🏋️ — Jurnal Latihan Beban & Analitik Progres

Aplikasi web offline untuk mencatat sesi latihan beban dan mengubah catatan
mentah (beban × repetisi) menjadi keputusan: kapan naik beban, otot apa yang
terabaikan, dan apakah kekuatanmu benar-benar naik atau stagnan.

## Masalah yang diselesaikan

Catatan latihan di notes HP biasanya berhenti sebagai daftar angka. LatihKu
menghitung hal-hal yang sulit dilihat dari daftar itu:

- **Estimasi 1RM** per set (rata-rata formula Epley & Brzycki) supaya set
  60 kg × 10 dan 70 kg × 5 bisa dibandingkan secara adil.
- **Deteksi personal record** otomatis (beban terberat & e1RM terbaik per
  latihan), dibandingkan hanya dengan riwayat *sebelum* tanggal sesi.
- **Saran progressive overload** double progression 8–12 repetisi: semua set
  mencapai 12 → naik beban sesuai increment latihan; gagal jauh di bawah 8 →
  deload 10%; di tengah → target repetisi berikutnya.
- **Keseimbangan otot** 28 hari: set/minggu per kelompok otot vs patokan
  ≥10 set/minggu, dengan status Cukup/Kurang/Terabaikan.
- **Tren & proyeksi e1RM** via regresi linear (kemiringan kg/minggu, R²,
  proyeksi 4 minggu) per latihan.
- **Konsistensi**: heatmap 12 minggu, volume mingguan 8 minggu, streak
  minggu dengan ≥2 sesi.
- **Kalkulator plat barbell**: susunan plat per sisi untuk target beban.

## Fitur

- CRUD sesi lengkap: tanggal, judul, durasi, catatan, dan baris set dinamis
  (latihan dari katalog 18 gerakan / 6 kelompok otot, beban, repetisi, RPE)
  dengan pratinjau volume & e1RM saat mengetik.
- Riwayat sesi dengan pencarian, filter otot, dan urutan (terbaru/terlama/
  volume), lencana 🏆 PR baru per sesi.
- Dashboard: total sesi, total volume, sesi 28 hari, streak, e1RM bench.
- Grafik canvas tanpa library: volume mingguan + tren e1RM per latihan.
- Data contoh 6 minggu (pola push/pull/legs dengan progres beban realistis)
  untuk langsung mencoba semua analitik.
- Tersimpan di `localStorage`; ekspor/impor JSON tervalidasi (sesi rusak
  dilewati dengan laporan) dan ekspor CSV satu baris per set.
- 100% offline, tanpa API key, tanpa akun, responsif.

## Cara menjalankan

Buka `index.html` langsung di browser, atau jalankan server statis:

```bash
npm start          # http://localhost:4173
# atau: python3 -m http.server 4173
```

Klik **Muat data contoh** untuk melihat dashboard terisi, lalu catat sesimu
sendiri lewat **+ Catat sesi**.

## Cara menjalankan test

```bash
npm test           # node --test tests/*.test.js — 20 unit test
```

Test mencakup estimasi 1RM, statistik sesi, PR & deteksi PR baru, pengelompokan
minggu (Senin), streak, keseimbangan otot, aturan progressive overload
(naik/deload/tambah repetisi), regresi tren, kalkulator plat, validasi
impor, dan ekspor CSV.

## Struktur folder

```
2026-12-22-pagi-latihku/
├── index.html        # struktur halaman & dialog form sesi
├── css/styles.css    # tema gelap oranye, responsif
├── js/core.js        # logika murni: katalog, e1RM, PR, tren, saran, plat, CSV
├── js/app.js         # UI, localStorage, grafik canvas, data contoh
├── tests/core.test.js# 20 unit test (node:test)
└── package.json
```

`js/core.js` tidak menyentuh DOM sehingga bisa diuji di Node dan dipakai ulang
di browser lewat `window.LatihKuCore`.

## Ide pengembangan lanjutan

- Program template (5×5, PPL, upper/lower) dengan penjadwalan otomatis.
- Timer istirahat antar set + notifikasi.
- Rasio kekuatan terhadap berat badan & standar level (pemula–elite).
- Sinkronisasi multi-perangkat / ekspor ke Google Sheets.
- Catatan per set (gagal di repetisi terakhir, nyeri, dsb.) dan tag sesi.

> Catatan keamanan: estimasi 1RM adalah panduan statistik, bukan patokan
> mutlak. Utamakan teknik, pemanasan, dan spotter untuk beban mendekati maksimal.
