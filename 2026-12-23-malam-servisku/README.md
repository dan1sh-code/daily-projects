# ServisKu — Perencana Perawatan Kendaraan 🔧

Jadwal perawatan kendaraan yang menjawab pertanyaan yang sebenarnya ditanyakan
pemilik motor/mobil: **"oli saya jatuh tempo kapan — karena jarak atau karena
waktu, mana yang duluan?"** Plus konsumsi BBM yang diukur jujur, laju pemakaian
dari data odometer sendiri, dan ramalan biaya servis berbulan-bulan ke depan.
100% offline, tanpa akun, tanpa API key.

## Masalah yang diselesaikan

- Stiker pengingat servis di bengkel hanya menulis satu angka (km **atau**
  tanggal), padahal perawatan berkala punya dua pemicu: jarak tempuh dan umur
  (oli menua, aki melemah, pajak jatuh tempo) — yang berlaku adalah yang
  tercapai lebih dulu. Kendaraan jarang dipakai sering "aman menurut km" tapi
  sudah lewat menurut waktu, dan sebaliknya.
- Konsumsi BBM sering dihitung asal (jarak ÷ liter pengisian terakhir) padahal
  tangki jarang benar-benar kosong/penuh, hasilnya menyesatkan.
- Biaya kendaraan terasa "tiba-tiba besar" karena tidak ada ramalan: ban, aki,
  dan pajak jatuh tempo di bulan yang sama tanpa tabungan khusus.

## Fitur

- **Papan perawatan dua pemicu** — tiap item (oli, busi, rantai, rem, ban, aki,
  pajak, …) punya interval km dan/atau bulan. Status lewat/segera/pantau/aman,
  progress bar interval terpakai (jarak vs waktu), sisa km & hari, dan tanggal
  jatuh tempo beserta pemicunya. Tombol **"Sudah dikerjakan"** memulai siklus
  baru sekaligus menulis riwayat servis dengan biaya aktual.
- **Laju pemakaian dari regresi** — semua titik odometer (pengisian BBM +
  servis + odometer hari ini) diregresi linear terhadap waktu → km/hari,
  km/bulan, dan R² sebagai ukuran kepercayaan. Catatan odometer yang mundur
  jauh (>100 km, hampir pasti salah ketik) dibuang dan dilaporkan. Laju inilah
  yang mengubah batas km menjadi tanggal prediksi.
- **Konsumsi BBM full-to-full** — interval hanya dihitung bila diapit dua
  pengisian penuh; pengisian sebagian di tengah diakumulasi. Rata-rata
  tertimbang jarak (bukan rata-rata rasio), median, terbaik/terburuk, tren
  regresi per interval, dan deteksi anomali (>15% menyimpang dari median →
  peringatan cek ban/beban/kebocoran). Grafik garis canvas dengan garis median
  dan titik anomali merah.
- **Biaya kendaraan utuh** — total BBM vs servis, biaya per km (dipecah BBM +
  servis), grafik batang bertumpuk per bulan, kategori servis terbesar.
- **Ramalan biaya 3/6/12 bulan** — setiap perawatan disimulasikan berulang:
  setelah jatuh tempo (pemicu mana pun yang duluan), siklus dimulai lagi dari
  titik itu. Yang sudah lewat dihitung jatuh tempo hari ini, satu kali — tidak
  menumpuk. Hasilnya tabel kejadian + grafik per bulan + saran sisihkan
  Rp/bulan.
- **Skor kesehatan 0–100 & insight otomatis** — penalti transparan untuk
  perawatan lewat/segera, anomali BBM, tren konsumsi memburuk, dan data
  odometer yang belum cukup; insight ditulis dari data pengguna sendiri.
- **CRUD lengkap + cari/filter** untuk perawatan, pengisian BBM, dan riwayat
  servis; validasi formulir (termasuk liter melebihi kapasitas tangki);
  keadaan kosong ditangani.
- **Data contoh realistis** (Honda Vario, 15 pengisian, 9 jadwal perawatan,
  5 riwayat servis) yang tanggalnya relatif terhadap hari ini sehingga demo
  selalu terlihat hidup — termasuk satu perawatan lewat jadwal dan satu
  interval BBM anomali agar insight-nya langsung terlihat.
- **Impor/ekspor** — JSON tervalidasi (baris rusak disaring, bukan membuat
  aplikasi crash), CSV pengisian BBM dan riwayat servis.
- **Offline & privat** — semua data di `localStorage`, tidak ada jaringan sama
  sekali. Responsif, tema gelap.

## Cara menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
npx serve .        # lalu buka alamat yang ditampilkan
# atau
python3 -m http.server 8000
```

Tidak ada langkah build dan tidak ada dependensi runtime.

## Cara menjalankan test

```bash
node --test tests/core.test.js
# atau
npm test
```

24 unit test menutupi: tanggal & penjepitan akhir bulan, metode full-to-full
(termasuk akumulasi pengisian sebagian), rata-rata tertimbang jarak, deteksi
anomali, regresi laju pemakaian + pembuangan salah ketik, pemicu jarak vs
waktu, status lewat dari kedua pemicu, simulasi ramalan berulang & yang lewat
jadwal, statistik biaya, penyelesaian perawatan, validasi, normalisasi impor,
escaping CSV, skor kesehatan, dan konsistensi data contoh.

## Struktur folder

```
2026-12-23-malam-servisku/
├── index.html          # struktur halaman: kendaraan, statistik, 4 tab
├── css/
│   └── style.css       # tema gelap, papan perawatan, tabel, formulir
├── js/
│   ├── core.js         # logika murni (tanpa DOM): BBM, regresi, jadwal, ramalan
│   ├── charts.js       # grafik canvas: konsumsi, biaya bulanan, ramalan
│   └── app.js          # wiring DOM, CRUD, localStorage, impor/ekspor
├── tests/
│   └── core.test.js    # 24 unit test (node:test)
├── package.json
└── README.md
```

`core.js` sengaja bebas DOM dan diekspor ganda (`window.ServisCore` di browser,
`module.exports` di Node) sehingga logika yang sama persis yang diuji adalah
yang berjalan di aplikasi.

## Ide pengembangan lanjutan

- Banyak kendaraan dalam satu data (motor + mobil) dengan pemilih kendaraan.
- Pengingat notifikasi browser saat perawatan masuk status "segera".
- Perbandingan konsumsi per SPBU/jenis BBM dan deteksi harga BBM termurah.
- Estimasi nilai jual kembali berdasarkan riwayat perawatan yang rapi.
- Sinkronisasi cadangan terenkripsi (mis. file JSON di penyimpanan pribadi).
- Template jadwal bawaan per tipe kendaraan (matic/bebek/mobil) dari buku manual.
