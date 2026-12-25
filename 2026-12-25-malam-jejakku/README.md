# JejakKu — Analitik Trek GPS & Lab Geodesi 🧭

Aplikasi web **offline** untuk menganalisis trek GPS (lari, sepeda, hiking, jalan)
tanpa API key dan tanpa layanan berbayar. Impor berkas GPX dari Strava/Garmin/ponsel,
atau CSV koordinat, lalu JejakKu menghitung jarak, pace, split, elevasi, dan insight —
semuanya di peramban, tersimpan di `localStorage`.

## Masalah yang diselesaikan

Aplikasi olahraga populer mengunci analisis di balik akun dan langganan, dan angka
yang mereka tampilkan sering sulit diverifikasi: gain elevasi membengkak karena noise
GPS, kecepatan maksimum melonjak karena satu titik "teleport", split per km bergantung
pada di mana titik GPS kebetulan jatuh. JejakKu membuat perhitungannya transparan dan
benar secara teknis:

- **Gain elevasi hysteresis** (ambang 3 m): goyangan ±2 m di trek datar tidak lagi
  terakumulasi jadi ratusan meter "tanjakan".
- **Kecepatan maksimum robust**: segmen >3× median kecepatan dianggap lonjakan GPS
  dan dibuang sebelum mengambil maksimum (angka mentahnya tetap ditampilkan).
- **Split terinterpolasi**: waktu/elevasi di batas tiap km diinterpolasi linear,
  jadi pace split adil.
- **Waktu bergerak vs berhenti** dipisah dengan ambang kecepatan 0,5 m/s.

## Fitur

- **Impor multi-format** dengan deteksi otomatis: GPX (`trkpt`/`rtept`/`wpt`, atribut
  urutan bebas, `<ele>`/`<time>` opsional), CSV (header `lat/lon/ele/time` atau
  `lintang/bujur/ketinggian`, pemisah `,`/`;`/tab, desimal koma gaya spreadsheet
  Indonesia), dan JSON koleksi JejakKu. Titik tidak valid & duplikat dibersihkan
  dan dilaporkan jumlahnya.
- **Peta trek canvas** dari proyeksi equirectangular lokal di sekitar centroid
  (tanpa ubin peta daring, jadi tetap jalan offline): penanda start/finish, penanda
  tiap km, bilah skala, panah utara, dan hover untuk titik terdekat
  (jarak, koordinat, elevasi, jam).
- **Simplifikasi Douglas–Peucker** dengan slider toleransi meter: overlay hasil
  simplifikasi di peta + laporan berapa titik dibuang dan berapa persen jarak
  dipertahankan. Bekerja di proyeksi meter lokal, bukan derajat.
- **Profil elevasi** canvas (dirapikan moving-average, penanda puncak, sumbu km).
- **Split per km** dengan penanda km tercepat, **insight otomatis** (km tercepat
  jendela geser, tanjakan tercuram per 200 m, positive/negative split,
  kelikuan rute, rekomendasi simplifikasi).
- **Geofence lingkaran** dari titik start: jarak/waktu di dalam zona dan berapa
  kali trek masuk kembali (inti logika juga mendukung poligon: point-in-polygon
  + luas zona).
- **Lab geodesi dua titik**: jarak haversine (R = 6.371.008,8 m), bearing
  awal/tiba/balik + nama kompas Indonesia (U, TL, TG, BD, BL, …), titik tengah
  sferis, dan titik tujuan dari bearing + jarak.
- **Koleksi CRUD**: cari multi-token, filter aktivitas, urut jarak/gain/nama/terbaru,
  edit nama/aktivitas/catatan, duplikat, hapus, bandingkan dua trek
  (selisih jarak/gain/waktu/pace), ringkasan total koleksi.
- **Ekspor** GPX (bisa dibuka lagi di aplikasi lain — round-trip teruji), CSV per
  trek, dan JSON seluruh koleksi.
- **Tiga trek contoh sintetis** deterministik di sekitar Bandar Lampung
  (loop lari ~5,3 km, gowes ~16,8 km dengan jeda berhenti 4 menit, hiking
  gain ~640 m) supaya aplikasi langsung bisa didemokan.

## Cara menjalankan

Tidak perlu build. Buka `index.html` di peramban, atau sajikan folder ini:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Butuh Node.js ≥ 18 (tanpa dependensi):

```bash
node --test
# atau
npm test
```

24 unit test mencakup: haversine & bearing terhadap nilai acuan, invers
destination-point (termasuk melewati antimeridian), centroid sferis,
cross/along-track, hysteresis elevasi, waktu bergerak vs berhenti, penolakan
lonjakan GPS, interpolasi titik & split, tanjakan tercuram & km tercepat,
Douglas–Peucker, geofence poligon/lingkaran, parser GPX/CSV (termasuk desimal
koma), round-trip GPX/CSV, validasi & pencarian koleksi, format Indonesia,
dan karakter tiga trek contoh.

## Struktur folder

```
2026-12-25-malam-jejakku/
├── index.html        # struktur halaman: koleksi, detail trek, lab geodesi
├── css/style.css     # tema gelap peta topografi, responsif
├── js/core.js        # logika murni tanpa DOM (geodesi, statistik, parser, ekspor)
├── js/app.js         # UI: canvas peta/elevasi, CRUD, impor/ekspor, localStorage
├── test/core.test.js # 24 unit test (node --test)
└── package.json
```

`js/core.js` dipakai bersama oleh peramban (`window.JejakCore`) dan Node
(`module.exports`), jadi logika yang diuji persis logika yang berjalan di UI.

## Catatan teknis

- Model Bumi bola (haversine) — cukup akurat (<0,5%) untuk trek olahraga;
  bukan pengganti geodesi elipsoid Vincenty/Karney untuk survei.
- Peta adalah proyeksi lokal: bentuk trek benar, tetapi tidak ada jalan/bangunan
  sebagai latar (konsekuensi offline tanpa ubin peta).
- Trek contoh adalah data sintetis hasil generator ber-seed, bukan rekaman asli.

## Ide pengembangan lanjutan

- Impor FIT/TCX dan beberapa segmen GPX sebagai trek terpisah.
- Deteksi segmen otomatis (tanjakan bernama) dan best-effort 400 m/1 km/5 km.
- Peta panas (heatmap) semua trek di satu kanvas.
- Ekspor ringkasan sebagai gambar kartu untuk dibagikan.
- Mode elipsoid WGS-84 (Vincenty inverse) di lab geodesi.
