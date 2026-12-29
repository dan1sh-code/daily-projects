# 🔐 KriptoKu — Lab Kriptografi Klasik & Modern Mini

Lab kriptografi **offline tanpa dependensi** untuk memahami *kenapa* cipher klasik bisa
dipecahkan dan *kenapa* kriptografi modern bertumpu pada matematika yang sulit dibalik.
Bukan sekadar enkripsi-dekripsi: ada pemecah otomatis yang benar-benar memulihkan kunci
Vigenère dari ciphertext saja, serangan faktorisasi ke RSA mainan, dan SHA-256 yang
ditulis dari nol lalu diverifikasi terhadap vektor uji baku.

## Masalah yang diselesaikan

Materi kriptografi di kuliah sering berhenti di rumus. KriptoKu membuatnya bisa
diutak-atik: enkripsi teks Indonesia dengan Vigenère, lalu lihat sendiri bagaimana
analisis frekuensi + Index of Coincidence membongkar kuncinya; buat kunci RSA kecil,
lalu faktorkan `n`-nya dalam hitungan milidetik dan pahami kenapa RSA sungguhan butuh
2048 bit; ubah satu karakter dan lihat ±separuh bit SHA-256 berubah (efek avalanche).

## Fitur

- **5 cipher klasik** — Caesar, Affine (validasi pengali koprima dengan 26),
  Vigenère, Playfair (bujur sangkar 5×5 ditampilkan, sisip X untuk huruf ganda,
  J digabung ke I), Hill 2×2 (invers matriks modulo 26, determinan tidak koprima ditolak
  dengan penjelasan). Enkripsi/dekripsi, tukar hasil jadi masukan, salin hasil.
- **Analisis frekuensi Bahasa Indonesia** — grafik frekuensi 26 huruf vs acuan,
  Index of Coincidence, entropi Shannon bit/huruf, skor chi-square.
- **Pemecah otomatis** — Caesar dipecahkan dengan chi-square terhadap frekuensi
  Bahasa Indonesia/Inggris (5 kandidat terbaik ditampilkan); Vigenère dipecahkan
  dengan estimasi panjang kunci via rata-rata IoC kolom, lalu tiap kolom dipecahkan
  sebagai Caesar. Pada teks contoh, kunci `RAHASIA` terpulihkan persis.
- **RSA mini (BigInt)** — buat kunci dari p, q, e pilihan sendiri atau acak 3 digit,
  enkripsi/dekripsi teks UTF-8 per byte, plus tombol **serang: faktorkan n** yang
  menunjukkan kunci privat bocor total pada ukuran mainan.
- **Diffie–Hellman** — tabel langkah Alice/Bob vs yang dilihat penyadap, rahasia
  bersama yang cocok tanpa pernah dikirim, dan serangan log diskret brute-force
  untuk p kecil.
- **SHA-256 dari nol** — implementasi murni (padding, message schedule, fungsi
  Ch/Maj/Σ/σ) terverifikasi 3 vektor uji baku, visualisasi efek avalanche per
  karakter heksadesimal dengan hitungan bit yang berubah.
- **Koleksi eksperimen** — simpan hasil cipher, cari, filter per algoritma, muat
  kembali ke lab, hapus, ekspor/impor JSON tervalidasi, ekspor CSV.
  Tersimpan di `localStorage`.
- Keadaan error ditangani dengan pesan Bahasa Indonesia yang menjelaskan sebabnya
  (kunci Hill tidak valid, p bukan prima, n terlalu kecil, teks terlalu pendek
  untuk dipecahkan, dll). Responsif untuk layar kecil.

> ⚠️ RSA/Diffie–Hellman di sini **ukuran mainan untuk belajar** — jangan dipakai
> mengamankan data sungguhan. Cipher klasik juga sudah tidak aman sejak berabad lalu;
> justru itu pelajarannya.

## Cara menjalankan

Buka `index.html` langsung di browser (klik dua kali), atau sajikan folder ini:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

Tidak perlu instalasi, API key, atau koneksi internet.

## Cara menjalankan test

Butuh Node.js ≥ 18 (test runner bawaan, tanpa dependensi):

```bash
npm test
# atau: node --test
```

22 unit test mencakup: vektor klasik Vigenère `ATTACKATDAWN/LEMON → LXFOPVEFRNHR`,
roundtrip semua cipher, penolakan kunci tidak valid, pemecah Caesar untuk semua
geseran contoh, pemulihan kunci Vigenère `RAHASIA` dari ciphertext saja, vektor RSA
p=61 q=53 e=17 → d=2753, roundtrip RSA UTF-8, faktorisasi semiprima, Diffie–Hellman
p=23 g=5, 3 vektor uji SHA-256 baku, efek avalanche, dan validasi/ekspor eksperimen.

## Struktur folder

```
2026-12-29-pagi-kriptoku/
├── index.html          # struktur halaman (6 panel lab)
├── css/
│   └── style.css       # tema gelap, grafik frekuensi, kartu eksperimen
├── js/
│   ├── crypto.js       # inti murni: cipher, cracker, RSA/DH BigInt, SHA-256
│   └── app.js          # UI: binding panel, grafik, localStorage, impor/ekspor
├── tests/
│   └── crypto.test.js  # 22 unit test (node:test)
├── package.json
└── README.md
```

`js/crypto.js` berisi fungsi murni tanpa DOM sehingga bisa dipakai ulang di Node
(`require('./js/crypto.js')`) maupun browser (`window.Kripto`).

## Ide pengembangan lanjutan

- Cipher modern sungguhan via WebCrypto (AES-GCM) sebagai pembanding, dengan
  penjelasan kenapa tidak ditulis sendiri.
- Pemecah Playfair/Hill dengan simulated annealing + model n-gram Bahasa Indonesia.
- RSA dengan prima besar (Miller–Rabin + BigInt) dan padding OAEP, plus demo
  serangan Wiener pada d kecil.
- Visualisasi langkah demi langkah satu ronde SHA-256 dan satu putaran Feistel DES.
- Mode tantangan: ciphertext misteri berlevel dengan skor dan petunjuk bertahap.
