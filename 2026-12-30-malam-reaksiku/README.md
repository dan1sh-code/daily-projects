# ReaksiKu — Lab Kimia ⚗️

Lab kimia **offline, tanpa dependensi** untuk menyetarakan reaksi secara eksak,
menghitung stoikiometri, memecahkan rumus empiris, dan menggambar kurva titrasi —
semuanya dihitung dari prinsip pertama di peramban, bukan dari tabel hafalan.

## Masalah yang diselesaikan

Menyetarakan reaksi "sulit" (mis. `KMnO4 + HCl → KCl + MnCl2 + Cl2 + H2O`,
koefisien 16) dengan coba-coba itu lambat dan rawan salah; kurva titrasi biasanya
diajarkan sebagai empat rumus aproksimasi terpisah per wilayah yang putus di dekat
titik ekuivalen. ReaksiKu menyelesaikan keduanya secara eksak:

- **Penyetaraan = nullspace matriks atom**, dihitung dengan eliminasi Gauss
  **rasional** (pecahan eksak, bebas galat floating), lalu diskalakan ke bilangan
  bulat terkecil dan diverifikasi atom per unsur. Reaksi mustahil dan gabungan
  dua reaksi (dua penyelesaian bebas) dideteksi dan dijelaskan, bukan ditebak.
- **pH titrasi = akar kesetimbangan muatan penuh** (termasuk pengenceran dan
  hidrolisis garam), dicari dengan bisection pada `log10[H+]`. Satu solver yang
  sama menangani asam/basa kuat & lemah di semua wilayah kurva — pH ekuivalen
  asam asetat 0,1 M keluar 8,73 dan pH setengah ekuivalen tepat sama dengan pKa,
  tanpa rumus khusus.

## Fitur

- **Reaksi & stoikiometri** — parser rumus kurung bersarang `()[]{}`, hidrat
  `CuSO4·5H2O`, wujud `(aq)/(s)/(l)/(g)`, koefisien lama diabaikan; 10 preset
  (pembakaran, fotosintesis, Haber, termit, permanganat, fermentasi, …); cek atom
  kiri/kanan; pereaksi pembatas dari massa tersedia (kosong = berlebih), sisa
  pereaksi, hasil teoretis, rendemen %, dan **ekonomi atom** (kimia hijau).
- **Rumus & komposisi** — massa molar, rumus Hill, donat komposisi % massa,
  rumus empiris dari % massa (pencarian pengali bilangan bulat), rumus molekul
  dari massa molar, kalkulator pengenceran `C1V1 = C2V2`.
- **Titrasi** — kurva pH–volume SVG interaktif (slider volume, penanda titik
  ekuivalen), asam/basa kuat & lemah, rekomendasi indikator dari rentang pH
  baku (metil jingga → timolftalein) beserta alasannya.
- **Tabel periodik 118 unsur** — grid golongan/periode dengan blok-f, warna per
  kategori, cari nama/simbol/nomor, filter kategori, panel detail, dan tombol
  memakai unsur langsung di rumus/persamaan. Nama unsur Bahasa Indonesia.
- **Koleksi eksperimen** — simpan reaksi/rumus/pengaturan titrasi ke
  `localStorage` (CRUD + cari), ekspor/impor JSON tervalidasi, ekspor CSV.

Perhatian huruf besar/kecil ditegakkan seperti kimia sungguhan: `Co` kobalt,
`CO` karbon monoksida — parser menolak unsur tak dikenal dengan pesan jelas.

## Cara menjalankan

Butuh server statis kecil karena memakai ES modules:

```bash
npm start            # python3 -m http.server 8000
# buka http://localhost:8000
```

## Cara menjalankan test

```bash
npm test             # node --test tests/chemistry.test.js — 23 test
```

Test mencakup parser (kurung bersarang, hidrat, `Co` vs `CO`), massa molar
senyawa umum, rumus empiris/molekul, penyetaraan termasuk kasus koefisien 16
dan penolakan reaksi mustahil/gabungan, pereaksi pembatas, ekonomi atom 100%
pada reaksi adisi, serta pH titrasi terverifikasi nilai baku (ekuivalen
kuat–kuat tepat 7; asam asetat ≈ 8,72; amonia ≈ 5,28; setengah ekuivalen = pKa).

## Struktur folder

```
index.html            kerangka 5 tab
css/style.css         tema lab gelap, responsif
js/elements.js        data 118 unsur + kategori + posisi grid
js/chemistry.js       inti murni: parser, Gauss rasional, stoikiometri, solver pH
js/visuals.js         kurva titrasi SVG, donat komposisi, grid periodik
js/app.js             UI, preset, koleksi localStorage, impor/ekspor
tests/chemistry.test.js
```

Inti (`chemistry.js`) bebas DOM sehingga seluruh logika teruji di Node;
`visuals.js` dimuat opsional oleh UI.

## Ide pengembangan lanjutan

- Penyetaraan reaksi redoks dengan muatan ion (`MnO4- + Fe2+ + H+ → …`) memakai
  baris muatan tambahan pada matriks yang sama.
- Titrasi poliprotik (H2SO4, H3PO4) dan kurva distribusi spesies vs pH.
- Kesetimbangan gas (Kc/Kp, tabel ICE, prinsip Le Chatelier interaktif).
- Struktur Lewis / VSEPR sederhana dari rumus.
- Mode kuis: tebak koefisien & indikator dengan skor.
