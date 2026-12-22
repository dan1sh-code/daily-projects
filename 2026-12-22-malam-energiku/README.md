# EnergiKu ⚡ — Audit Listrik Rumah & Perencana Hemat

Tagihan listrik naik tapi tidak tahu alat mana penyebabnya? EnergiKu membedah
pemakaian listrik rumah **per peralatan**: berapa kWh dan rupiah yang disedot
tiap alat, berapa yang bocor lewat standby, jam berapa beban puncak hampir
menjegal MCB, dan langkah hemat apa yang paling cepat membawa tagihan ke bawah
anggaran. Sepenuhnya offline, tanpa API key, tanpa dependensi — data hanya
tersimpan di `localStorage` browser.

![status](https://img.shields.io/badge/offline-tanpa%20API%20key-2dd4bf)
![test](https://img.shields.io/badge/unit%20test-24%20lulus-ffb020)

## Fitur

- **CRUD peralatan lengkap** — nama, kategori (8 kategori), jumlah unit, daya
  aktif (W), daya standby (W), jam pakai/hari, hari pakai/minggu, jam mulai
  pakai, dan prioritas (penting/normal/fleksibel). Ada cari, filter kategori,
  dan 5 mode urutan; formulir menampilkan pratinjau kWh & biaya secara langsung.
- **Model energi yang jujur** — energi aktif dirata-ratakan dari seminggu
  (jam/hari × hari/minggu), dan **standby mengisi sisa jam dalam seminggu**
  (168 jam − jam aktif), karena alat tercolok tetap menyedot daya walau "mati".
- **Tagihan per komponen** — kWh/hari, /bulan, /tahun; biaya energi + PPJ (%)
  + biaya admin; 7 golongan daya rumah tangga (450 VA subsidi s.d. R-3) dengan
  tarif awal yang **bisa diubah** mengikuti tagihanmu; estimasi emisi CO₂
  (0,85 kg/kWh).
- **Profil beban 24 jam** — grafik batang canvas (tanpa library) dari jam mulai
  + durasi tiap alat, termasuk pemakaian yang **melewati tengah malam** dan jam
  pecahan. Garis kapasitas VA (faktor daya 0,9) menandai status
  aman/waspada/overload dan sisa headroom — penjelas kenapa MCB jeglek jam 21.00.
- **Skenario hemat + balik modal** — "kalau AC diganti yang 515 W / dikurangi
  2 jam / standby dimatikan, hemat berapa?" lengkap dengan penghematan
  Rp/bulan & /tahun, persen, CO₂, dan **payback period** dari biaya investasi.
- **Rencana capai anggaran (greedy)** — dari anggaran bulananmu, EnergiKu
  menyusun langkah penghematan berurutan dari yang terbesar (matikan standby,
  kurangi jam −25%/−50%, ganti model hemat −30%), dihitung ulang tiap langkah,
  sampai anggaran tercapai. Peralatan berprioritas *penting* tidak pernah
  dikurangi jam pakainya.
- **Skor efisiensi 0–100 + insight otomatis** — penalti transparan untuk
  standby besar, beban puncak mepet, satu alat mendominasi, dan tagihan di
  atas anggaran; insight menyebut penyedot terbesar dan jam puncakmu.
- **Data contoh** rumah tangga 12 peralatan (AC, kulkas, dispenser, pompa,
  dll.) — perkiraan ±383 kWh / ±Rp580 ribu per bulan pada 1.300 VA.
- **Impor/ekspor** JSON tervalidasi (baris invalid dilewati dan dilaporkan)
  dan ekspor CSV per peralatan untuk dibuka di spreadsheet.

## Cara menjalankan

Tidak perlu build. Cukup buka `index.html` di browser, atau sajikan folder ini:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Logika inti (`js/core.js`) murni tanpa DOM dan dipakai bersama oleh browser
dan Node, jadi bisa diuji langsung:

```bash
npm test
# atau: node --test tests/core.test.js
```

24 unit test mencakup: perhitungan kWh aktif/standby mingguan, tagihan
energi+PPJ+admin, porsi kategori, validasi, fraksi jam aktif melewati tengah
malam, profil 24 jam, deteksi overload vs kapasitas VA, skenario hemat +
payback, perencana anggaran greedy (termasuk perlindungan alat penting),
skor efisiensi, insight, format Rupiah/kWh Indonesia, CSV, dan roundtrip
impor/ekspor JSON.

## Struktur folder

```
2026-12-22-malam-energiku/
├── index.html          # struktur halaman, dialog peralatan, panel skenario
├── css/
│   └── styles.css      # tema gelap amber/teal, responsif
├── js/
│   ├── core.js         # logika inti murni: energi, tarif, profil, skenario, anggaran
│   └── app.js          # lapisan UI: render, CRUD, grafik canvas, localStorage
├── tests/
│   └── core.test.js    # 24 unit test (node:test, tanpa dependensi)
└── package.json        # skrip test & start
```

## Catatan akurasi

EnergiKu adalah alat **estimasi**. Tagihan sebenarnya dipengaruhi tarif resmi
yang berlaku, PPJ tiap daerah, dan pemakaian riil — kompresor AC/kulkas tidak
menyala terus-menerus, jadi daya rata-ratanya bisa lebih rendah dari nameplate.
Sesuaikan watt dan jam pakai dengan pengamatanmu; tarif di pengaturan memang
sengaja bisa diubah.

## Ide pengembangan lanjutan

- Tarif bertingkat / time-of-use (beban puncak vs luar puncak) untuk golongan
  yang mendukungnya.
- Simulasi token prabayar: sisa kWh habis tanggal berapa pada pola saat ini.
- Perbandingan antar-bulan dari riwayat tagihan yang dicatat manual.
- Rekomendasi geser jam pakai otomatis untuk meratakan beban puncak.
- Ekspor laporan PDF satu halaman untuk dibagikan ke anggota rumah.
