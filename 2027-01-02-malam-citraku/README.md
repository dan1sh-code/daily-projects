# CitraKu — Lab Pengolahan Citra Digital

Lab interaktif untuk memahami pengolahan citra digital dengan menyusun **pipeline operasi** sendiri: setiap langkah (equalisasi, CLAHE, blur, Sobel, threshold, morfologi, noise…) diterapkan berurutan, dan hasilnya langsung terlihat bersama histogram, metrik statistik, PSNR, dan analisis komponen terhubung. Semua algoritma ditulis dari nol dalam JavaScript murni — tanpa library, tanpa API key, jalan offline.

## Masalah yang diselesaikan

Konsep pengolahan citra (histogram, konvolusi, thresholding, morfologi) sulit dipahami dari rumus saja. CitraKu membuat setiap operasi bisa dicoba, digabung, dan diukur: misalnya kenapa threshold global gagal pada dokumen dengan pencahayaan miring sedangkan threshold adaptif berhasil, atau kenapa filter median menghapus noise salt & pepper jauh lebih baik daripada blur (dibuktikan angka PSNR).

## Fitur

- **21 operasi** dalam pipeline yang bisa ditambah, diurutkan ulang (↑/↓), dan dihapus:
  - Intensitas: equalisasi histogram, **CLAHE** (clip + interpolasi bilinear antar-tile), rentang kontras, inversi, gamma.
  - Filter: blur Gaussian (σ bebas), median/min/max, penajaman, **Sobel** (magnitudo + arah gradien), Laplacian, emboss.
  - Segmentasi: threshold manual, **Otsu** (variansi antar-kelas), **adaptif** berbasis integral image.
  - Morfologi biner: erosi, dilasi, opening, closing, gradien morfologi.
  - Noise seeded deterministik: salt & pepper dan Gaussian (Box–Muller).
- **Sumber citra**: 5 pola uji bawaan (objek untuk segmentasi, dokumen bercahaya miring, lingkaran konsentris, gradien, papan catur) atau unggah gambar sendiri (diperkecil maks. 512 px, diubah ke grayscale BT.601).
- **Analisis**: histogram asli vs hasil (skala akar), rerata/simpangan baku/min–maks/median/entropi/ambang Otsu, PSNR terhadap asli.
- **Pelabelan komponen terhubung** (union-find dua lintasan, konektivitas 4/8): jumlah objek, luas, centroid, kotak batas, dan mode pewarnaan label.
- **Preset** sekali klik: deteksi tepi, bersihkan dokumen, segmentasi objek, noise → median.
- **Eksperimen tersimpan** di `localStorage` (simpan/muat/hapus pipeline) dan **ekspor hasil PNG**.

## Cara menjalankan

Buka `index.html` di browser (atau sajikan folder ini dengan server statis apa pun). Tidak ada dependensi.

## Cara menjalankan test

```bash
node --test tests/core.test.js
# atau
npm test
```

21 unit test mencakup luminansi BT.601, monotonisitas LUT equalisasi, CLAHE, ambang Otsu pada histogram bimodal, keunggulan threshold adaptif pada dokumen miring, kernel Gaussian ternormalisasi, Sobel di tepi vs daerah rata, keunggulan median atas blur untuk salt & pepper (PSNR), opening/closing, pelabelan komponen (luas/centroid/konektivitas 4 vs 8), dan determinisme noise seeded.

## Struktur folder

```
index.html        halaman utama
css/style.css     tema gelap responsif
js/core.js        inti pengolahan citra murni (tanpa DOM) — dipakai browser & Node
js/app.js         UI pipeline builder, canvas, histogram, eksperimen
tests/core.test.js unit test node:test
package.json      skrip test
```

## Ide pengembangan lanjutan

- Operasi warna (HSV, segmentasi berdasarkan hue) dan deteksi tepi Canny penuh (non-maximum suppression + hysteresis).
- Transformasi geometri (rotasi, skala bilinear/bikubik) dan FFT 2D untuk filter frekuensi.
- Deteksi garis/lingkaran Hough dan template matching.
- Perbandingan berdampingan dua pipeline dengan slider geser.
