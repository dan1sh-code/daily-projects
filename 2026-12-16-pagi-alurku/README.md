# AlurKu — Kanban dengan Analitik Alur Kerja 📊

Papan kanban drag-and-drop yang berjalan **100% offline** di peramban, tapi tidak
berhenti di memindah-mindah kartu: AlurKu mencatat riwayat setiap perpindahan
kolom lalu mengubahnya jadi analitik alur kerja yang biasanya hanya ada di tool
berbayar — batas WIP, cycle time, throughput, dan ramalan kapan sisa pekerjaan habis.

## Masalah yang diselesaikan

Tim kecil dan pekerja solo sering memakai papan kanban, lalu tetap bertanya:
*"Kenapa semuanya terasa lambat padahal semua orang sibuk?"* Jawabannya biasanya
terlalu banyak pekerjaan berjalan bersamaan (WIP tinggi), kartu diam lama di satu
kolom, dan pekerjaan saling menunggu tanpa terlihat. AlurKu membuat tiga hal itu
terlihat dan terukur, tanpa akun, tanpa server, tanpa biaya.

## Fitur

- **Papan 4 kolom** (Backlog → Dikerjakan → Review → Selesai) dengan drag-and-drop,
  tombol maju satu kolom, dan klik dua kali untuk mengubah kartu.
- **Batas WIP yang ditegakkan**: kolom Dikerjakan/Review punya batas yang bisa
  diubah; kartu ditolak masuk bila kolom penuh, lengkap dengan penjelasan kenapa.
- **Dependensi antar kartu**: kartu bisa "terblokir oleh" kartu lain — tidak bisa
  mulai dikerjakan sebelum penghalangnya selesai, dan siklus dependensi ditolak.
- **CRUD lengkap**: judul, deskripsi, prioritas (rendah–kritis), penanggung jawab,
  tag, estimasi poin, tenggat, dependensi. Data tersimpan di `localStorage`.
- **Cari, saring, urutkan**: teks bebas, orang, prioritas, tag, hanya terblokir,
  hanya lewat tenggat; urutan berdasarkan skor prioritas, tenggat, umur di kolom,
  atau terbaru.
- **Skor prioritas otomatis** untuk backlog: bobot prioritas + urgensi tenggat +
  umur kartu − penalti terblokir, dengan daftar "layak ditarik berikutnya".
- **Analitik alur kerja** (dihitung dari riwayat perpindahan kartu):
  - rata-rata **cycle time** (mulai → selesai) dan **lead time** (dibuat → selesai),
    plus persentil 85 cycle time;
  - grafik **throughput** 14 hari terakhir dan rata-rata per hari;
  - **ramalan penyelesaian** sisa pekerjaan (sisa kartu ÷ throughput harian);
  - kartu paling lama diam di kolom (aging), yang terblokir, dan yang lewat tenggat;
  - beban kerja terbuka per orang dan sebaran kartu per kolom (deteksi bottleneck).
- **Peringatan proaktif**: kolom melebihi WIP, kartu lewat tenggat, kartu terblokir.
- **Impor/ekspor**: JSON (cadangan & pindah perangkat, divalidasi saat impor) dan
  CSV (untuk spreadsheet). Data contoh tim kecil tersedia dan bisa dimuat ulang.
- **Responsif & tema gelap**, keadaan kosong ditangani, tanpa pustaka eksternal.

## Cara menjalankan

Tidak perlu instalasi. Buka `index.html` langsung di peramban, atau sajikan
dengan server statis:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Logika inti (`js/core.js`) murni tanpa DOM sehingga diuji dengan test runner
bawaan Node.js (≥ 18), tanpa dependensi:

```bash
npm test
# atau langsung:
node --test tests/core.test.js
```

22 unit test mencakup: validasi & normalisasi kartu, perpindahan kolom dan
riwayatnya, penegakan batas WIP, dependensi & deteksi siklus, umur di kolom,
skor prioritas, filter/sortir, throughput, metrik papan (cycle/lead time,
ramalan, aging), ekspor CSV, pulang-pergi impor/ekspor JSON, dan data contoh.

## Struktur folder

```
2026-12-16-pagi-alurku/
├── index.html          # kerangka halaman: toolbar, papan, analitik, dialog
├── css/
│   └── styles.css      # tema gelap responsif, kartu, kolom, panel analitik
├── js/
│   ├── core.js         # logika inti murni: model kartu, WIP, dependensi, metrik
│   ├── charts.js       # grafik batang canvas tanpa pustaka
│   └── app.js          # lapisan UI: render, drag-and-drop, dialog, filter, analitik
├── tests/
│   └── core.test.js    # 22 unit test (node --test)
├── package.json        # skrip test & start
└── README.md
```

`core.js` memakai pola UMD sederhana: di peramban menjadi `window.AlurKuCore`,
di Node bisa `require()` untuk pengujian.

## Ide pengembangan lanjutan

- Diagram alur kumulatif (cumulative flow diagram) dari riwayat kolom.
- Banyak papan/proyek dengan pemilih papan dan arsip kartu selesai.
- Kolom yang bisa ditambah/diubah namanya, swimlane per orang atau prioritas.
- Sinkronisasi opsional lewat file di penyimpanan awan pengguna sendiri.
- Notifikasi tenggat dan ringkasan mingguan otomatis (kartu selesai, cycle time,
  bottleneck terbesar).
