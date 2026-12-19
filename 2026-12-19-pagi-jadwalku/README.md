# 🗓️ JadwalKu — Penyusun Jadwal Kuliah Anti-Bentrok

Setiap awal semester mahasiswa menghadapi masalah yang sama: 8–10 mata kuliah,
masing-masing punya 2–3 pilihan kelas, dan kombinasinya ratusan sampai ribuan.
Memilih manual berarti menebak-nebak mana yang bentrok, mana yang bikin jeda
4 jam di kampus, dan mana yang mengorbankan hari Jumat.

**JadwalKu menyelesaikan itu dengan solver sungguhan**: masukkan mata kuliah
beserta pilihan kelasnya, atur preferensi, dan aplikasi mencari **semua**
kombinasi tanpa bentrok dengan backtracking, memberi skor tiap kombinasi,
lalu menampilkan 10 terbaik lengkap dengan alasan skornya. Pada data contoh
(10 mata kuliah, 24 pilihan kelas) solver memeriksa **4.212 kombinasi valid
dalam ±180 ms** dan menemukan jadwal 24 SKS dalam 4 hari kuliah.

100% offline, tanpa akun, tanpa API key. Data tersimpan di `localStorage`.

## Fitur

- **CRUD mata kuliah lengkap** — kode, nama, SKS, prioritas wajib/pilihan,
  banyak pilihan kelas (section), tiap kelas bisa punya banyak pertemuan
  (kuliah + praktikum) dengan hari, jam, ruang, dan dosen.
- **Solver backtracking fail-first** — mata kuliah dengan pilihan kelas
  paling sedikit dijelajahi dulu supaya cabang buntu ketahuan dini.
  Mata kuliah wajib selalu harus terambil; pilihan boleh dilewati solver
  bila bentrok atau batas SKS penuh (dengan penalti skor, jadi tetap
  diusahakan terambil).
- **Skor preferensi yang transparan** — batas SKS, jeda antar kelas
  sekecil mungkin, hari kuliah sesedikit mungkin, utamakan selesai awal,
  dan hari yang ingin dikosongkan (mis. Jumat). Setiap solusi punya
  rincian "kenapa skornya segini", bukan angka gaib.
- **Penjelasan saat tidak ada solusi** — aplikasi menunjuk pasangan mata
  kuliah wajib yang bentrok di *semua* pilihan kelasnya, atau memberi tahu
  bila total SKS wajib melebihi batas, jadi kamu tahu persis yang harus diubah.
- **Grid mingguan visual** Senin–Sabtu 06.00–21.00 dengan blok berwarna per
  mata kuliah, penanda jeda kosong, sorotan hari ini, statistik
  (SKS, hari kuliah, jam kelas, jeda, bentrok), dan grafik beban per hari.
- **Cari & filter** mata kuliah berdasarkan kode/nama/dosen dan prioritas.
- **Impor/ekspor JSON & CSV** — format CSV satu baris per pertemuan
  (`kode,nama,sks,prioritas,kelas,dosen,hari,mulai,selesai,ruang`),
  cocok disusun dari spreadsheet kampus. Jadwal terpilih bisa diunduh
  sebagai CSV ringkas atau dicetak (stylesheet print khusus grid).
- **Validasi menyeluruh** — jam terbalik, SKS di luar 1–6, kode duplikat,
  dan pertemuan yang bentrok dengan dirinya sendiri ditolak dengan pesan jelas.

## Cara menjalankan

Tidak perlu build. Buka `index.html` langsung di browser, atau jalankan
server statis:

```bash
npm start          # npx serve di http://localhost:4173
# atau
python3 -m http.server 4173
```

Data contoh satu semester Informatika langsung dimuat saat pertama dibuka —
klik **Cari Jadwal Terbaik**, lalu coba aktifkan "Jumat dikosongkan" dan
lihat solusi bergeser.

## Cara menjalankan test

```bash
npm test           # node --test tests/*.test.js  (16 test)
```

Test mencakup: deteksi bentrok (termasuk kelas yang bersambungan persis),
section multi-pertemuan, validasi, solver (wajib selalu terambil, pilihan
mustahil dilewati, batas SKS, preferensi hari kosong & ringkas benar-benar
menggeser solusi), penjelasan ketidakmungkinan, analisis jeda/beban,
konsistensi breakdown skor, CSV bolak-balik, dan solver skala data contoh
(feasible, tanpa bentrok, terurut, < 2 detik).

## Struktur folder

```
2026-12-19-pagi-jadwalku/
├── index.html          # kerangka UI: panel mata kuliah, solver, grid, modal editor
├── css/style.css       # tema gelap, grid mingguan, modal, print stylesheet
├── js/
│   ├── core.js         # logika murni: bentrok, validasi, solver backtracking,
│   │                   #   skor preferensi, analisis, CSV (browser + Node)
│   ├── data.js         # data contoh satu semester (10 mata kuliah)
│   ├── grid.js         # render grid mingguan, statistik, beban per hari
│   └── app.js          # state, CRUD, panel solver, impor/ekspor, localStorage
├── tests/core.test.js  # 16 unit test node:test
└── package.json
```

`core.js` sengaja bebas DOM (UMD) supaya logika yang sama persis yang jalan
di browser juga yang diuji unit test.

## Catatan algoritma

- **Fail-first ordering**: urutan penjelajahan diurutkan dari mata kuliah
  dengan section paling sedikit, wajib sebelum pilihan. Ini memangkas
  pohon pencarian secara drastis dibanding urutan input.
- **Batas enumerasi**: solver berhenti setelah 20.000 solusi valid
  (dinyatakan jujur di UI sebagai "dihentikan di batas penjelajahan")
  supaya data raksasa tidak membekukan tab; 10 terbaik dari yang
  ditemukan tetap ditampilkan.
- **Skor**: dasar 500 + 8/SKS terambil − 90 per pilihan dilewati
  − 10 per jam jeda (bila preferensi ringkas) − 35 per hari kuliah
  (bila preferensi sedikit hari) ± bonus/penalti jam selesai
  (bila preferensi pagi) − 220/+60 per hari yang ingin dikosongkan.

## Ide pengembangan lanjutan

- Prasyarat antar mata kuliah dan deteksi mata kuliah yang sudah lulus.
- Preferensi dosen tertentu dan jarak antar gedung (waktu tempuh).
- Bagikan jadwal lewat URL terenkode (tanpa server).
- Impor langsung dari format KRS kampus tertentu.
- Mode "kunci kelas ini" untuk memaksa section tertentu lalu solver
  mengisi sisanya.
