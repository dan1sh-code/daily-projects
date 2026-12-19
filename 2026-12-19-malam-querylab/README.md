# QueryLab — Playground SQL Mini di Browser

Belajar SQL biasanya butuh install database dulu, atau memakai playground online
yang datanya tidak bisa diubah-ubah. QueryLab adalah jalan tengah: **parser dan
mesin SQL yang ditulis sendiri dalam JavaScript murni**, berjalan 100% di browser
tanpa server, tanpa API key, dan tanpa dependensi. Datanya database contoh
"kampus" (dosen, mata kuliah, mahasiswa, nilai) yang bisa kamu ubah sesukamu —
perubahan tersimpan di `localStorage`, dan ada tombol reset untuk kembali ke awal.

## Fitur

- **Mesin SQL sendiri** (`js/sql.js` + `js/engine.js`): tokenizer →
  parser recursive-descent → eksekutor, dengan pesan error berbahasa Indonesia
  yang menunjuk posisi persisnya (baris & kolom + penanda `▲`).
- **Subset SQL yang cukup untuk belajar & analisis**:
  - `SELECT [DISTINCT] ... FROM ... [LEFT|INNER] JOIN ... ON ...`
  - `WHERE` dengan `AND / OR / NOT`, perbandingan, `LIKE`, `IN`, `BETWEEN`, `IS [NOT] NULL`
  - `GROUP BY` + `HAVING`, agregat `COUNT / SUM / AVG / MIN / MAX`
  - Fungsi skalar `UPPER, LOWER, LENGTH, ABS, ROUND, COALESCE`, ekspresi aritmetika
  - `ORDER BY` (boleh pakai alias hasil), `LIMIT / OFFSET`
  - `INSERT` (multi-baris), `UPDATE`, `DELETE`, `CREATE TABLE`, `DROP TABLE [IF EXISTS]`
- **Semantik SQL yang dijaga benar**, bukan sekadar mirip:
  - Perbandingan dengan `NULL` menghasilkan "tidak diketahui" → baris tidak lolos `WHERE`
  - `COUNT(kolom)` mengabaikan NULL, `COUNT(*)` menghitung semua baris
  - `LEFT JOIN` mengisi sisi kanan dengan NULL; agregat atas hasil kosong tetap
    mengembalikan satu baris (`COUNT = 0`, `AVG = NULL`)
  - Urutan eksekusi sesuai SQL sungguhan (FROM/JOIN → WHERE → GROUP BY → HAVING →
    SELECT → DISTINCT → ORDER BY → LIMIT), dan ditampilkan sebagai
    **rencana eksekusi** di bawah hasil
  - Kolom ambigu antar-tabel ditolak dengan pesan yang menyuruh memakai `alias.kolom`
  - `UPDATE SET a = b, b = a` benar-benar menukar nilai (semua nilai baru dihitung
    dari baris lama dulu); bagi-nol menghasilkan NULL, bukan crash
- **Editor** dengan nomor baris, `Ctrl+Enter` untuk menjalankan, klik nama kolom
  di panel skema untuk menyisipkannya ke editor, klik tabel untuk pratinjau isi.
- **8 contoh query berjenjang** (dari SELECT dasar sampai JOIN tiga tabel dan
  beban mengajar dosen) dan **6 tantangan berpenilaian otomatis**: jawabanmu
  dijalankan pada salinan data contoh yang bersih lalu himpunan barisnya
  dibandingkan dengan referensi — alias dan urutan baris bebas, ada petunjuk dan
  umpan balik spesifik (jumlah kolom/baris salah, baris mana yang belum ketemu).
- **Grafik batang otomatis** bila hasil query berbentuk label + angka
  (mis. rata-rata nilai per mata kuliah).
- **Impor CSV jadi tabel** dengan inferensi tipe kolom (INT/REAL/TEXT), header
  dibersihkan jadi identifier, sel kosong jadi NULL — lalu langsung bisa di-JOIN
  dengan tabel lain. Hasil query bisa diekspor ke CSV/JSON, seluruh database ke JSON.
- **Riwayat query** (termasuk yang error) dan **query tersimpan**, hasil bisa
  diurutkan ulang dengan klik judul kolom. Semua state persisten di browser.

## Cara menjalankan

Tidak perlu build / install apa pun:

```bash
# opsi 1: buka langsung
xdg-open index.html        # atau klik dua kali file-nya

# opsi 2: server statis lokal (disarankan agar localStorage konsisten)
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Butuh Node.js (tanpa dependensi tambahan, memakai test runner bawaan):

```bash
npm test
# atau langsung:
node --test tests/*.test.js
```

24 unit test mencakup tokenizer/parser (termasuk penolakan query rusak),
semantik NULL, presedensi operator, JOIN/LEFT JOIN, GROUP BY/HAVING, DISTINCT,
DML (INSERT/UPDATE/DELETE/CREATE/DROP), CSV bolak-balik + inferensi tipe,
penilaian tantangan, dan uji skala JOIN+GROUP BY atas 2.000 baris per tabel.

## Struktur folder

```
2026-12-19-malam-querylab/
├── index.html          # kerangka UI: skema, contoh, editor, hasil, riwayat
├── css/
│   └── style.css       # tema gelap responsif (3 kolom → 1 kolom di ponsel)
├── js/
│   ├── sql.js          # tokenizer + parser recursive-descent → AST
│   ├── engine.js       # eksekutor: JOIN, WHERE, GROUP BY, agregat, DML
│   ├── data.js         # database contoh kampus, 8 contoh query, 6 tantangan
│   ├── util.js         # parser/serializer CSV + inferensi tipe impor
│   ├── app.js          # UI utama, localStorage, riwayat, impor/ekspor
│   ├── chart.js        # grafik batang otomatis dari hasil query
│   └── challenges.js   # penilaian tantangan (murni, ikut di-unit-test)
├── tests/
│   └── querylab.test.js
├── package.json
└── README.md
```

Modul inti (`sql.js`, `engine.js`, `data.js`, `util.js`, `challenges.js`)
berformat UMD ringan: jalan di browser sebagai global dan di Node sebagai
CommonJS, jadi logika yang sama persis yang diuji test adalah yang dipakai UI.

## Catatan & batasan yang disengaja

- Satu statement per kali jalankan; subquery, `UNION`, window function, dan
  transaksi belum didukung (pesan error akan menjelaskannya).
- JOIN memakai nested-loop: nyaman untuk ribuan baris, bukan jutaan.
- Nilai teks peka huruf besar/kecil; nama tabel/kolom tidak.

## Ide pengembangan lanjutan

- Subquery di `WHERE ... IN (SELECT ...)` dan tabel turunan di `FROM`
- Hash join untuk tabel besar + statistik baris yang dipindai per tahap
- Mode "jelaskan query" yang menganotasi tiap klausa dengan bahasa sehari-hari
- Paket tantangan tambahan (mis. data toko online) dan mode ujian berwaktu
- Ekspor database sebagai file `.sql` (CREATE + INSERT) agar bisa dipindah ke SQLite
