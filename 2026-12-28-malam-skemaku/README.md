# SkemaKu — Lab Normalisasi Basis Data

Aplikasi web offline untuk menganalisis skema relasi dan dependensi fungsional (FD):
closure, candidate key, minimal cover, diagnosis 2NF/3NF/BCNF, sintesis 3NF,
dekomposisi BCNF, uji lossless-join dengan algoritma chase, dan uji dependency
preservation — semua dihitung dari nol di browser, tanpa server dan tanpa library.

## Masalah yang diselesaikan

Normalisasi adalah materi yang paling sering membuat mahasiswa basis data tersangkut:
mencari candidate key dengan tangan itu rawan terlewat, membedakan pelanggaran 2NF
(dependensi parsial) vs 3NF (transitif) vs BCNF membingungkan, dan pertanyaan
"dekomposisi saya lossless tidak? FD-nya hilang tidak?" hampir tidak pernah bisa
dijawab tanpa alat. SkemaKu menjawab semuanya sekaligus untuk skema apa pun yang
kamu masukkan, lengkap dengan saksi pelanggarannya (FD/subset mana yang bermasalah),
langkah closure, tableau chase, dan laporan Markdown yang siap ditempel ke laporan
praktikum/tugas.

## Fitur

- **Editor skema**: nama, daftar atribut (maks. 16), FD tambah/ubah/hapus satu per
  satu atau tempel massal satu FD per baris (`nim, kode_mk -> nilai`, panah `->`,
  `=>`, `→` semua diterima), validasi atribut asing per baris, FD yatim otomatis
  dibuang saat atributnya dihapus.
- **6 preset** termasuk contoh klasik nilai kuliah, peminjaman perpustakaan, detail
  penjualan, dan kasus terkenal BCNF-vs-3NF (mahasiswa/mata kuliah/dosen) di mana
  dekomposisi BCNF kehilangan FD.
- **Candidate key** lengkap (enumerasi subset terurut ukuran, dipangkas atribut
  wajib-ada dan superset kunci yang sudah ditemukan), atribut prima/non-prima,
  dan **minimal cover** (pecah RHS → buang atribut LHS berlebih → buang FD redundan
  → gabung LHS sama).
- **Diagnosis 2NF/3NF/BCNF** dengan daftar pelanggaran yang bisa ditindaklanjuti.
  Dependensi parsial 2NF dicek lewat closure semua subset sejati candidate key,
  jadi dependensi parsial *tersirat* (lewat rantai FD) pun tertangkap.
- **Graf dependensi SVG**: node melingkar berwarna prima/non-prima, panah melengkung
  determinan → dependen dari minimal cover.
- **Penjelajah closure X⁺**: centang himpunan awal, lihat closure, vonis
  candidate key/superkey/belum menentukan apa, dan FD mana saja yang menembak
  berurutan beserta atribut yang ditambahkannya.
- **Sintesis 3NF** dari minimal cover (+ relasi kunci bila perlu, relasi termuat
  dibuang) dan **dekomposisi BCNF rekursif** yang memakai FD terproyeksi hasil
  enumerasi subset — bukan hanya FD yang tertulis — lengkap dengan langkah
  pemecahannya. Setiap relasi hasil ditampilkan dengan kunci dan FD di dalamnya.
- **Chase test**: tableau akhir untuk kedua dekomposisi, baris distinguished penuh
  disorot sebagai bukti lossless-join; dekomposisi lossy ditolak dengan benar.
- **Dependency preservation** per FD (algoritma closure terproyeksi), termasuk FD
  mana yang hilang di BCNF dan closure-nya hanya mencapai apa.
- **Skor kesehatan 0–100 + insight otomatis** (jumlah pelanggaran per bentuk normal,
  banyak candidate key, peringatan kunci komposit, saran berhenti di 3NF bila BCNF
  menghilangkan FD yang harus ditegakkan).
- **Koleksi skema** di localStorage: simpan/timpa berdasarkan nama, cari, muat,
  duplikat, hapus. Skema aktif juga otomatis tersimpan dan dipulihkan saat dibuka lagi.
- **Ekspor/impor JSON** tervalidasi dan **laporan Markdown** (kunci, minimal cover,
  pelanggaran, kedua dekomposisi, FD hilang, insight) untuk ditempel ke tugas.

## Cara menjalankan

Tidak perlu build dan tidak perlu internet. Buka `index.html` di browser, atau
sajikan folder ini dengan server statis apa pun:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Butuh Node.js (tanpa dependensi apa pun):

```bash
npm test
# atau langsung:
node --test tests/schema.test.js
```

25 unit test mencakup parsing & error per baris, closure berantai, candidate key
(termasuk dua kunci dan larangan superset), minimal cover (LHS berlebih & FD
redundan + ekuivalensi closure), diagnosis NF semua preset, dependensi parsial
tersirat, sintesis 3NF (termasuk penambahan relasi kunci), dekomposisi BCNF kasus
dosen (lossless tetapi FD hilang), verifikasi silang bahwa sintesis & BCNF di semua
preset lossless dan relasi BCNF benar-benar bebas pelanggaran, chase menolak
dekomposisi lossy, dependency preservation, skor, validasi, round-trip JSON, dan
isi laporan Markdown.

## Struktur folder

```
2026-12-28-malam-skemaku/
├── index.html          # struktur halaman (editor + hasil analisis)
├── css/
│   └── style.css       # tema gelap teal/amber, responsif
├── js/
│   ├── schema.js       # inti murni: closure, kunci, minimal cover, NF,
│   │                   #   sintesis 3NF, dekomposisi BCNF, chase, preservation
│   └── app.js          # lapisan UI: editor, graf SVG, koleksi, ekspor/impor
├── tests/
│   └── schema.test.js  # 25 unit test (node --test)
└── package.json
```

`js/schema.js` tidak menyentuh DOM sama sekali (UMD ringan: `window.SkemaKu` di
browser, `module.exports` di Node), jadi seluruh logika bisa diuji dan dipakai ulang
di luar UI.

## Catatan teori & batasan

- Atribut diasumsikan atomik, jadi 1NF selalu dianggap terpenuhi; yang didiagnosis
  adalah 2NF, 3NF, dan BCNF.
- Pemeriksaan 3NF/BCNF memakai FD singleton dari minimal cover (setara dengan
  memeriksa seluruh FD tersirat untuk keperluan diagnosis ini), sedangkan
  dekomposisi BCNF dan pengecekan relasi hasil memakai FD terproyeksi penuh hasil
  enumerasi subset.
- Batas 16 atribut karena enumerasi subset candidate key (2¹⁶ masih ringan);
  skema kuliah/praktikum umumnya jauh di bawah itu.

## Ide pengembangan lanjutan

- Dependensi multivalued (MVD) dan diagnosis 4NF.
- Generator DDL SQL (`CREATE TABLE` + primary/foreign key) dari hasil dekomposisi.
- Mode latihan: skema acak, pengguna menebak candidate key & bentuk normal,
  dinilai otomatis dengan penjelasan.
- Impor skema dari DDL `CREATE TABLE` yang sudah ada.
- Perbandingan dua skema berdampingan (sebelum/sesudah normalisasi manual).
