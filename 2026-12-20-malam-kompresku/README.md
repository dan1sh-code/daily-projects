# KompresKu — Lab Kompresi Huffman, RLE & LZ77 Interaktif

Laboratorium kompresi yang berjalan sepenuhnya di peramban: ketik teks apa
pun (termasuk emoji), lalu lihat pohon Huffman-nya dibangun langkah demi
langkah, bandingkan tiga algoritma kompresi klasik pada teks yang sama,
dan baca analisisnya — entropi, efisiensi kode, overhead tabel kode, sampai
titik impas (break-even) kapan Huffman benar-benar mulai menghemat.

## Masalah yang diselesaikan

Kompresi biasanya diajarkan sebagai rumus di papan tulis: entropi,
panjang kode rata-rata, prefix-free. Sulit merasakan *mengapa* Huffman
menang pada teks Bahasa Indonesia tetapi kalah pada log server, atau
mengapa mengompres teks 4 huruf justru membengkak. KompresKu membuat
ketiga algoritma itu bisa disentuh: setiap angka di layar berasal dari
teks yang sedang kamu ketik, pohonnya bisa dianimasikan penggabungan demi
penggabungan, dan setiap hasil decode diverifikasi kembali ke teks asal
(roundtrip) di depan mata.

## Fitur

- **Analisis Huffman lengkap** — tabel frekuensi & kode (probabilitas,
  panjang kode, kontribusi bit per simbol), bitstream yang bisa disalin,
  dan verifikasi decode roundtrip.
- **Animasi pembangunan pohon** — putar, jeda, maju/mundur per langkah
  penggabungan dua node terkecil, lengkap dengan penjelasan tiap langkah
  dan highlight node pada pohon SVG (edge berlabel 0/1).
- **Statistik jujur** — entropi Shannon, rata-rata panjang kode,
  efisiensi (entropi ÷ rata-rata), overhead menyimpan tabel kode
  (8 bit karakter + 4 bit panjang + kode per simbol), total dengan
  overhead, dan titik impas jumlah simbol.
- **Perbandingan tiga algoritma** — Huffman vs RLE vs LZ77 pada teks yang
  sama, grafik batang SVG (payload Huffman dan arsir overhead-nya),
  tabel rasio/penghematan, dan penanda pemenang berdasarkan total bit.
- **Detail RLE & LZ77** — daftar run dan token `(offset, panjang,
  karakter berikutnya)` yang bisa diperiksa, masing-masing dengan
  verifikasi decode persis.
- **Insight otomatis** berbahasa Indonesia, mis. "entropi rendah →
  Huffman sangat efektif", "RLE menang karena run panjang", "overhead
  tabel membuat total lebih besar untuk teks pendek".
- **7 preset contoh** — teks Indonesia berulang, untaian DNA, log server
  repetitif, run panjang, pola `abababab`, teks acak yang susah
  dikompres, dan emoji/Unicode.
- **Riwayat eksperimen** — simpan, cari, muat ulang, ganti nama, hapus,
  dan ekspor per eksperimen; tersimpan di `localStorage`.
- **Impor/ekspor** — impor berkas `.txt` atau eksperimen `.json`, ekspor
  eksperimen JSON, dan ekspor tabel kode sebagai CSV (escaping koma,
  kutip, dan newline yang benar).
- **Aman Unicode** — semua pemrosesan per *code point* (`[...text]`),
  jadi emoji tidak pernah terpecah; batas masukan 20.000 simbol.
- Tanpa API key, tanpa CDN, tanpa build step: JavaScript vanilla (ESM).

## Cara menjalankan

Buka `index.html` langsung di peramban, atau sajikan folder ini:

```bash
npx serve .
# lalu buka alamat yang ditampilkan, mis. http://localhost:3000
```

## Cara menjalankan test

Membutuhkan Node.js 18+ (pengujian memakai `node:test` bawaan):

```bash
npm test
# atau langsung:
node --test
```

Test mencakup: urutan tabel frekuensi, determinisme dan konsistensi
langkah penggabungan pohon, sifat prefix-free, roundtrip
encode/decode Huffman (termasuk emoji, simbol tunggal, teks kosong),
penolakan bit tidak valid/terpotong, batas entropi ≤ rata-rata kode <
entropi + 1, model overhead dan titik impas, RLE (termasuk pemecahan run
di atas 255), LZ77 (termasuk overlap copy `aaaaaa` dan batas
jendela/lookahead), pemilihan pemenang perbandingan, roundtrip CSV dan
JSON eksperimen, validasi masukan, serta render SVG pohon dan grafik.

## Struktur folder

```
2026-12-20-malam-kompresku/
├── index.html          # scaffold UI (panel input, statistik, pohon, riwayat)
├── css/
│   └── style.css       # tema gelap elegan, kartu, tabel, badge, responsif
├── js/
│   ├── core.js         # logika murni tanpa DOM: Huffman, RLE, LZ77, entropi,
│   │                   #   overhead/titik impas, CSV/JSON, preset
│   ├── charts.js       # SVG pohon Huffman + grafik batang perbandingan
│   └── app.js          # state UI, animasi merge, riwayat localStorage,
│                       #   impor/ekspor, salin bitstream
├── tests/
│   └── core.test.js    # unit test node:test untuk core.js & charts.js
├── package.json        # {"type":"module","scripts":{"test":"node --test"}}
└── README.md
```

## Penjelasan singkat

### Huffman

Hitung frekuensi tiap simbol, lalu berulang kali gabungkan dua node
berbobot terkecil menjadi node induk sampai tersisa satu pohon. Cabang
kiri berlabel `0`, kanan `1`; kode sebuah simbol adalah label sepanjang
jalur dari akar ke daunnya. Simbol sering → jalur pendek → kode pendek.
Kodenya *prefix-free* (tidak ada kode yang menjadi awalan kode lain),
sehingga bitstream dapat di-decode tanpa pemisah. Satu simbol unik
diberi kode `"0"` agar tetap bisa di-decode.

### Entropi

`H = −Σ p·log₂p` bit per simbol adalah batas bawah teoritis rata-rata
panjang kode untuk distribusi simbol tersebut. Huffman selalu mencapai
rata-rata di antara `H` dan `H + 1`. Efisiensi di lab ini adalah
`H ÷ rata-rata kode Huffman`.

### RLE (Run-Length Encoding)

Deretan simbol sama disimpan sebagai pasangan (simbol, jumlah). Di lab
ini biayanya 8 bit simbol + 8 bit jumlah per run, dan run di atas 255
dipecah. Unggul untuk data dengan run panjang (mis. gambar sederhana),
boros untuk teks yang berganti tiap simbol.

### LZ77

Jendela geser mencari pola yang pernah muncul; tokennya
`(offset, panjang, karakter berikutnya)` berarti "salin `panjang`
simbol dari `offset` ke belakang, lalu tambahkan karakter ini". Salinan
boleh tumpang tindih, sehingga `aaaaaa` cukup menjadi literal `a` plus
satu match offset 1. Model biaya lab ini: 1 bit flag; literal = flag +
8 bit; match = flag + bit offset + bit panjang + 8 bit karakter
berikutnya. LZ77 adalah fondasi ZIP/gzip/PNG (biasanya dipadukan dengan
Huffman, seperti pada DEFLATE).

### Overhead & titik impas

Payload Huffman belum termasuk biaya mengirim tabel kodenya. Lab ini
memodelkannya sebagai 8 + 4 + panjang kode bit per simbol unik, lalu
menghitung titik impas: jumlah simbol (dengan distribusi yang sama)
agar penghematan payload menutup overhead tersebut. Inilah sebabnya
mengompres teks sangat pendek sering justru membengkak.

## Ide pengembangan lanjutan

- Mode DEFLATE mini: token LZ77 yang kemudian dikodekan Huffman,
  meniru cara gzip sungguhan bekerja.
- Huffman adaptif (FGK) yang memperbarui pohon sambil membaca teks,
  tanpa perlu mengirim tabel kode.
- Perbandingan dengan kode Shannon–Fano dan aritmetik untuk melihat
  celah menuju entropi.
- Visualisasi jendela geser LZ77 langkah demi langkah, sejajar dengan
  animasi pohon Huffman.
- Berkas biner sungguhan: unduh hasil kompresi sebagai `.bin` beserta
  header tabel kode, lalu impor kembali untuk di-decode.
- Grafik entropi per blok untuk teks panjang (di mana bagian teks yang
  paling bisa dikompres).
