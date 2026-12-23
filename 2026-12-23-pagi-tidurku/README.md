# TidurKu 🌙 — Analitik Tidur, Utang Tidur & Perencana Siklus

Aplikasi web offline untuk mencatat tidur dan memahami polanya: bukan sekadar
"tidur berapa jam", tapi **utang tidur** yang menumpuk, **keteraturan ritme**,
**social jetlag** akhir pekan, **kronotipe**, dan rencana jam tidur malam ini
berbasis siklus 90 menit. Semua data tersimpan di `localStorage` browser —
tanpa akun, tanpa server, tanpa API key.

## Masalah yang diselesaikan

Banyak orang (terutama mahasiswa) tidur tidak teratur: begadang di hari kuliah,
balas dendam di akhir pekan, lalu heran kenapa tetap mengantuk. Aplikasi
pencatat biasa hanya menampilkan durasi. TidurKu menjawab pertanyaan yang
lebih berguna:

- Berapa **utang tidur** saya dua minggu terakhir, dan berapa malam untuk mencicilnya?
- Seberapa **teratur** ritme saya (titik tengah tidur bergeser berapa menit)?
- Seberapa besar **social jetlag** saya (akhir pekan vs hari kerja)?
- Apakah kafein/layar benar-benar memengaruhi tidur **saya** (dari data sendiri)?
- Kalau harus bangun jam 06.00, jam berapa sebaiknya tidur malam ini?

## Fitur

- **CRUD catatan tidur** — tanggal bangun, jam tidur/bangun (sadar lewat tengah
  malam), latensi tertidur, jumlah terbangun, kualitas 1–5, tidur siang,
  faktor kafein & layar, catatan bebas. Pratinjau hitungan langsung di formulir,
  validasi lengkap, satu catatan per tanggal.
- **Dashboard analitik** — skor tidur 0–100 (durasi 40% + keteraturan 25% +
  efisiensi 20% + kualitas 15%), rata-rata tidur, utang tidur 14 hari,
  keteraturan, jam rata-rata & kronotipe, social jetlag, efisiensi, streak
  cukup tidur, tren durasi per minggu (regresi linear).
- **Model utang tidur** — defisit menumpuk penuh, surplus hanya membayar
  separuh (tidur balas dendam tidak 1:1), tidak pernah negatif; saran cicilan
  maks +1 jam/malam.
- **Statistik melingkar yang benar** — rata-rata jam tidur 23:50 dan 00:10
  adalah 00:00, bukan 12:00. Rata-rata & simpangan baku jam dinding dihitung
  dengan statistik sirkular (resultan vektor).
- **Kebutuhan tidur per usia** — dari bayi sampai lansia; ubah usia, semua
  skor & utang dihitung ulang.
- **Grafik canvas tanpa library** — batang durasi 14 hari + garis kebutuhan +
  titik kualitas; jendela tidur per malam (sumbu 18.00→18.00 supaya tidur
  malam tidak terpotong) dengan penanda titik tengah.
- **Insight otomatis dari data sendiri** — utang tidur, jetlag, keteraturan,
  efek kafein ke latensi, efek layar ke kualitas, korelasi latensi–kualitas,
  tren, efisiensi rendah.
- **Perencana malam ini** — target jam bangun → jam tidur berbasis siklus
  90 menit + latensi rata-rata pribadi + cicilan utang tidur (maks 60 menit),
  plus pilihan 3–6 siklus.
- **Cari / filter / urut** riwayat (kualitas, kafein, layar, di bawah
  kebutuhan, akhir pekan; urut tanggal/durasi/kualitas).
- **Impor/ekspor JSON & CSV** tervalidasi per baris (baris rusak dilaporkan,
  bukan menggagalkan semuanya; tanggal sama ditimpa).
- **Data contoh deterministik 28 hari** (mahasiswa: begadang hari kuliah,
  balas dendam akhir pekan) untuk langsung mencoba.

## Cara menjalankan

Buka `index.html` di browser — selesai. Tidak perlu server atau build.
(Opsional: `npx serve .` kalau mau lewat http://localhost.)

## Cara menjalankan test

```bash
node --test tests/core.test.js
# atau
npm test
```

20 unit test untuk logika inti: parsing waktu, statistik melingkar, durasi
lewat tengah malam, validasi, model utang tidur, keteraturan, social jetlag,
kronotipe, streak, tren & korelasi, perencana siklus, deret harian,
impor/ekspor CSV-JSON, data contoh, dan insight.

## Struktur folder

```
2026-12-23-pagi-tidurku/
├── index.html          # struktur halaman
├── css/styles.css      # tema malam, responsif
├── js/core.js          # logika murni (UMD: browser + Node) — semua perhitungan
├── js/charts.js        # grafik canvas (durasi & jendela tidur)
├── js/app.js           # state, render, CRUD, impor/ekspor, localStorage
├── tests/core.test.js  # 20 unit test (node --test)
└── package.json
```

## Catatan model

Skor, utang tidur, dan kronotipe adalah **estimasi edukatif** dengan kalibrasi
kasar dari literatur tidur populer (kebutuhan per usia, siklus ±90 menit,
keteraturan ala Sleep Regularity Index), bukan alat diagnosis medis.

## Ide pengembangan lanjutan

- Pengingat jam tidur (Notification API) berdasarkan rencana malam ini.
- Korelasi dengan data lain: nilai ujian, mood, latihan (ekspor CSV sudah siap).
- Deteksi pola "begadang–balas dendam" mingguan dan target bertahap.
- Sinkronisasi multi-perangkat lewat file JSON (impor/ekspor sudah ada).
- Mode terang & bahasa Inggris.
