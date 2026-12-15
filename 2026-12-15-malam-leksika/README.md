# Leksika — Belajar Kosakata dengan Spaced Repetition SM-2 🃏

Belajar kosakata bahasa Inggris yang benar-benar nempel: bukan menghafal daftar
kata sekali duduk, tapi mereview tiap kata tepat sebelum kamu melupakannya,
memakai algoritma **SM-2 (SuperMemo-2)** yang sama dengan Anki klasik.
Sepenuhnya offline, tanpa akun, tanpa API key — data tersimpan di localStorage.

## Masalah yang diselesaikan

Menghafal kosakata dengan cara membaca daftar berulang kali itu tidak efisien:
kata yang sudah hafal ikut diulang, kata sulit justru cepat dilupakan.
Leksika menjadwalkan review per kartu berdasarkan seberapa baik kamu
mengingatnya, jadi waktu belajar dipakai untuk kata yang paling membutuhkannya.

## Fitur

- **Mesin SM-2 lengkap** — faktor kemudahan (EF, mulai 2,5, lantai 1,3),
  interval 1 → 6 → interval × EF hari, reset + hitungan *lapses* saat lupa,
  pratinjau interval di tiap tombol nilai 0–5.
- **Sesi belajar flashcard** — antrean kartu jatuh tempo (paling telat duluan)
  + kartu baru dengan batas harian yang bisa diatur; kartu bernilai < 3 muncul
  lagi di akhir sesi; pintasan keyboard (spasi membalik, 0–5 menilai).
- **Dasbor analitik** — statistik deck, retensi, streak hari belajar,
  grafik ramalan beban review 14 hari (canvas), penguasaan per kategori,
  dan daftar kartu paling sulit.
- **Kuis dua mode** — pilihan ganda (pengecoh diprioritaskan dari kategori
  yang sama) dan ketik kata dengan toleransi typo 1 huruf (jarak Levenshtein,
  skor setengah untuk jawaban "hampir").
- **Manajer deck penuh** — tambah/edit/hapus kartu (edit tidak merusak jadwal),
  pencarian, filter kategori & status (baru/jatuh tempo/belajar/dikuasai),
  empat urutan, deteksi duplikat kata.
- **Impor/ekspor** — JSON (mempertahankan jadwal SRS) dan CSV
  (`front,back,category,example`, parser RFC-4180: kutip, koma, CRLF, BOM);
  baris rusak/duplikat dilewati dan dilaporkan, bukan menggagalkan impor.
- **Deck contoh 32 kata** (Akademik, Kerja, Sehari-hari, Teknologi) siap belajar.

## Cara menjalankan

Butuh server statis kecil karena memakai ES modules:

```bash
npm start            # python3 -m http.server 8000
# buka http://localhost:8000
```

Tidak ada dependensi yang perlu diinstal.

## Cara menjalankan test

```bash
npm test             # node --test tests/srs.test.js tests/deck.test.js
```

21 unit test mencakup transisi SM-2 (interval, EF, lapses), antrean &
batas kartu baru, ramalan review, streak, CRUD + duplikat, roundtrip
impor/ekspor JSON & CSV, generator kuis, dan penilaian typo.

## Struktur folder

```
2026-12-15-malam-leksika/
├── index.html          # 4 tab: Dasbor, Belajar, Kuis, Deck Saya
├── css/styles.css      # tema gelap responsif
├── js/
│   ├── srs.js          # mesin SM-2 murni: review, antrean, ramalan, statistik, streak
│   ├── deck.js         # model kartu: CRUD, cari/filter, impor-ekspor, kuis, deck contoh
│   └── app.js          # UI: DOM + localStorage (tanpa logika bisnis)
├── tests/
│   ├── srs.test.js
│   └── deck.test.js
└── package.json
```

Logika inti (`srs.js`, `deck.js`) bebas DOM sehingga bisa diuji di Node dan
dipakai ulang, misalnya untuk versi CLI atau sinkronisasi.

## Ide pengembangan lanjutan

- Audio pengucapan (Web Speech API) dan mode dengar-lalu-ketik.
- Deck per topik yang bisa diunduh (TOEFL, wawancara kerja, pemrograman).
- Algoritma FSRS sebagai pengganti SM-2 dengan parameter yang bisa dilatih
  dari riwayat review pengguna.
- Sinkronisasi antar-perangkat lewat file ekspor terjadwal / GitHub Gist.
- Grafik retensi historis dan heatmap aktivitas ala GitHub.
