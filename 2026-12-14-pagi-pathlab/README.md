# 🧭 PathLab — Visualizer Pathfinding Interaktif

PathLab membantu memahami cara kerja algoritma pencarian jalur dengan cara
yang paling gampang: **gambar petanya sendiri, lalu tonton algoritmanya
bekerja**. Letakkan dinding, sebarkan medan berat yang mahal dilewati,
geser titik awal dan tujuan, lalu bandingkan bagaimana A\*, Dijkstra, BFS,
dan Greedy Best-First menjelajahi peta yang sama — siapa yang paling
sedikit mengekspansi sel, siapa yang menemukan jalur termurah, dan siapa
yang tertipu jalan pintas.

Cocok untuk belajar struktur data & algoritma, menyiapkan demo portofolio,
atau sekadar membuktikan intuisi: "kenapa A\* lebih cepat dari Dijkstra?"

## Fitur

- **4 algoritma dalam satu mesin pencarian** — A\* (g + heuristik),
  Dijkstra (biaya termurah), BFS (langkah tersedikit), Greedy Best-First
  (heuristik saja), semuanya di atas binary min-heap.
- **4 heuristik** — Manhattan, Euclidean, Octile, Chebyshev.
- **Editor peta langsung** — gambar dinding, medan berat (biaya ×5), hapus,
  seret titik awal/tujuan; gerakan diagonal opsional (biaya √2, tanpa
  memotong sudut dinding).
- **Animasi penjelajahan** — gradasi warna mengikuti urutan ekspansi sel,
  kecepatan bisa diatur, bisa dijeda; statistik langsung: sel diekspansi,
  panjang jalur, biaya jalur, waktu hitung.
- **Mode banding** — jalankan keempat algoritma di peta yang sama dan lihat
  tabel perbandingannya; baris hijau menandai biaya termurah.
- **Generator peta** — labirin recursive division (dijamin selalu bisa
  diselesaikan), dinding acak, sebaran medan, dan 4 preset skenario
  (labirin klasik, rawa mahal, lorong sempit, blok kota).
- **Skenario tersimpan** — simpan/muat/hapus banyak peta di localStorage,
  peta terakhir otomatis dipulihkan saat halaman dibuka lagi.
- **Ekspor/impor JSON** dan **tautan berbagi** — seluruh peta dikodekan ke
  URL (`?s=...`), siapa pun yang membuka tautannya melihat peta yang sama
  persis, tanpa server.
- **Tanpa dependensi, tanpa API key** — HTML/CSS/JavaScript murni (ES modules).

## Cara menjalankan

Karena memakai ES modules, buka lewat server lokal (bukan `file://`):

```bash
cd 2026-12-14-pagi-pathlab
python3 -m http.server 8000
# buka http://localhost:8000
```

atau `npm start` (perintah yang sama).

## Cara menjalankan test

Butuh Node.js ≥ 18 (test runner bawaan, tanpa `npm install`):

```bash
npm test
```

16 unit test mencakup: min-heap, optimalitas A\* vs Dijkstra di 25 peta
acak, penghindaran medan berat, perilaku BFS yang mengabaikan biaya,
gerakan diagonal & larangan memotong sudut, jaminan labirin selalu
solvable, roundtrip serialisasi & share link, serta penolakan skenario rusak.

## Struktur folder

```
2026-12-14-pagi-pathlab/
├── index.html          # halaman utama & kontrol
├── css/
│   └── styles.css      # tema gelap, layout responsif
├── js/
│   ├── grid.js         # model grid, tetangga, biaya medan, heuristik
│   ├── algorithms.js   # min-heap + BFS/Dijkstra/A*/Greedy + perbandingan
│   ├── maze.js         # RNG ber-seed, labirin, dinding acak, medan
│   ├── scenario.js     # serialisasi, validasi, share link base64url
│   └── app.js          # UI: canvas, alat gambar, animasi, localStorage
├── tests/
│   ├── algorithms.test.js
│   └── scenario.test.js
└── package.json
```

Logika inti (`grid`, `algorithms`, `maze`, `scenario`) adalah fungsi murni
tanpa DOM, sehingga bisa diimpor dan diuji terpisah dari tampilannya.

## Catatan algoritma

| Algoritma | Prioritas antrian | Jaminan |
|---|---|---|
| A\* | g + h | Biaya termurah (heuristik admissible) |
| Dijkstra | g | Biaya termurah |
| BFS | urutan masuk | Langkah tersedikit, mengabaikan biaya medan |
| Greedy | h | Tidak ada — cepat, tapi bisa mahal |

## Ide pengembangan lanjutan

- Algoritma tambahan: Jump Point Search, Bidirectional A\*, IDA\*.
- Mode "balapan" dua algoritma berdampingan dalam satu animasi.
- Impor peta dari gambar (threshold piksel gelap menjadi dinding).
- Peta berbobot bertingkat (biaya 1–9) dengan kuas intensitas.
- Ekspor animasi pencarian sebagai GIF/WebM untuk bahan presentasi.

## Lisensi

MIT — bebas dipakai dan dimodifikasi.
