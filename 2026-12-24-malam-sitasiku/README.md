# SitasiKu — Manajer Referensi & Sitasi

Aplikasi web satu halaman untuk mengelola daftar pustaka skripsi, laporan, dan
paper — tanpa server, tanpa API key, semua data tersimpan di `localStorage`
browser. Impor berkas `.bib` dari Google Scholar/Zotero/Mendeley, bersihkan
duplikatnya, lalu salin daftar pustaka siap tempel dalam gaya APA, IEEE,
Chicago, atau MLA.

## Masalah yang diselesaikan

Daftar pustaka manual rawan tiga hal: entri dobel karena mengimpor dari dua
sumber, field penting (DOI, halaman, volume) yang kosong tanpa disadari, dan
format sitasi yang harus dirapikan ulang setiap ganti gaya penulisan kampus.
SitasiKu menangani ketiganya: parser BibTeX sungguhan, deteksi duplikat fuzzy,
skor kelengkapan per tipe sumber, dan generator sitasi empat gaya.

## Fitur

- **Parser BibTeX dari nol** — kurung kurawal bersarang (`{Deep {L}earning}`),
  nilai berpetik/angka, penulis format `Last, First and ...`, halaman
  `436--444`, mengabaikan `@string`/`@comment`, dan melaporkan entri yang
  tidak tertutup alih-alih gagal diam-diam.
- **Deteksi duplikat** — DOI yang sama (termasuk varian `https://doi.org/…`
  dan beda kapitalisasi) atau judul sangat mirip, dihitung dari gabungan
  kemiripan token (Jaccard) dan jarak Levenshtein. Pasangan bisa digabungkan
  sekali klik: field kosong terisi dari pasangannya, tag digabung.
- **Empat gaya sitasi** — APA 7, IEEE (bernomor, `et al.` untuk >6 penulis),
  Chicago author-date, dan MLA 9; lengkap dengan sitasi dalam teks
  (`(LeCun et al., 2015)` / `[3]`) dan daftar pustaka terurut abjad
  (APA/Chicago/MLA) atau urutan kemunculan (IEEE).
- **Skor kelengkapan per tipe** — artikel jurnal diharapkan punya
  volume/halaman/DOI, buku cukup penerbit, sumber online wajib URL; entri
  yang kurang field ditandai beserta daftar kekurangannya.
- **Analitik pustaka** — grafik publikasi per tahun dan komposisi tipe
  sumber (canvas), penulis & venue terbanyak, cakupan DOI, porsi terbitan
  5 tahun terakhir, tahun median, dan graf ko-penulis (siapa paling sering
  menulis bersama siapa).
- **Kelola data lengkap** — tambah/edit/hapus lewat dialog, pencarian
  multi-token (judul, penulis, venue, tag, DOI), filter tipe/tag/belum
  lengkap, lima mode urutan, key BibTeX otomatis gaya
  `vaswani2017attention` yang dijamin unik.
- **Impor/ekspor tiga format** — BibTeX, JSON, dan CSV (parser CSV menangani
  koma dan tanda kutip di dalam judul); format impor terdeteksi otomatis
  dari isi berkas.
- **Data contoh** — 10 referensi klasik machine learning (Vaswani, LeCun,
  Shannon, Sutton & Barto, …) supaya aplikasi langsung bisa didemokan.

## Cara menjalankan

Buka `index.html` langsung di browser, atau jalankan server statis:

```bash
npm start          # python3 -m http.server 8000
# lalu buka http://localhost:8000
```

Tidak ada dependensi dan tidak ada proses build.

## Cara menjalankan test

```bash
npm test           # node --test tests/core.test.js
```

17 unit test menutupi parser BibTeX (termasuk kurung bersarang dan entri
rusak), round-trip ekspor–impor BibTeX/CSV, kemiripan judul & deduplikasi,
penggabungan entri, skor kelengkapan, validasi DOI/URL, keempat format
sitasi, pencarian/filter, statistik, graf ko-penulis, dan deteksi format
impor.

## Struktur folder

```
2026-12-24-malam-sitasiku/
├── index.html        # struktur halaman: dashboard, daftar, editor, impor/ekspor
├── css/
│   └── style.css     # tema gelap, kartu entri, meter kelengkapan, responsif
├── js/
│   ├── core.js       # logika murni: parser, dedup, sitasi, analitik (browser + Node)
│   └── app.js        # lapisan UI: CRUD, canvas, dialog, localStorage
├── tests/
│   └── core.test.js  # 17 unit test node:test
└── package.json
```

`core.js` sengaja bebas DOM (UMD sederhana: `window.SitasiCore` di browser,
`module.exports` di Node) sehingga seluruh logika bisa diuji tanpa browser.

## Ide pengembangan lanjutan

- Ambil metadata otomatis dari DOI lewat API Crossref (gratis, tanpa key)
  dengan fallback entri manual saat offline.
- Gaya sitasi tambahan: Vancouver, Harvard, dan gaya kampus kustom berbasis
  templat.
- Ekspor daftar pustaka ke `.docx`/LaTeX (`\bibliography{}`) dan mode
  "cek naskah": tempel teks, tandai sitasi dalam teks yang tidak ada di
  daftar pustaka (dan sebaliknya).
- Koleksi/proyek terpisah per bab atau per mata kuliah, plus sinkronisasi
  berkas `.bib` dua arah.
