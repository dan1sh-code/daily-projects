# SirkuitKu — Simulator Rangkaian Listrik DC & Lab Analisis Nodal

## Masalah yang diselesaikan

Mahasiswa dan pemula elektronika sering sulit membayangkan bagaimana tegangan
node, arus cabang, dan daya berubah ketika nilai komponen diubah. Menghitung
manual dengan hukum Kirchhoff untuk rangkaian dua loop saja sudah memakan waktu,
dan kesalahan tanda arus mudah terjadi. SirkuitKu memungkinkan pengguna menyusun
rangkaian DC dari komponen antar-node, lalu langsung melihat tegangan tiap node,
arus tiap komponen (dengan arahnya), daya yang diserap/disuplai, peringatan
keamanan komponen, dan insight otomatis — semuanya offline di peramban, tanpa
API key dan tanpa CDN.

## Fitur

- **Model komponen lengkap (CRUD):** sumber tegangan, sumber arus, resistor
  (dengan rating daya), LED (tegangan maju `Vf` + resistansi dinamis, diselesaikan
  secara iteratif), dan saklar (terbuka/tertutup). Tiap komponen punya nama, node
  asal, dan node tujuan yang bebas dinamai (mis. `VCC`, `A`, `B`, `GND`).
  Tambah/edit/hapus, cari, filter per tipe, toggle saklar, dan aktif/nonaktif
  komponen.
- **Solver Modified Nodal Analysis (MNA) sungguhan** di `assets/circuit.js`:
  matriks konduktansi ditambah variabel arus untuk tiap sumber tegangan/saklar
  tertutup, diselesaikan dengan eliminasi Gauss berpivot parsial. LED diiterasi
  sampai keadaan nyala/matinya konsisten.
- **Deteksi error yang jelas:** tidak ada node `GND`, node melayang
  (floating/singular), hubung singkat sumber tegangan (loop tegangan tak
  konsisten), dan resistor 0 Ω.
- **Hasil analisis:** tegangan tiap node, arus tiap komponen dengan arah,
  daya serap tiap komponen, total daya sumber vs beban dengan cek keseimbangan
  energi, dan resistansi ekivalen yang dilihat sumber utama.
- **Skematik SVG otomatis:** node diposisikan melingkar, komponen digambar
  sebagai garis berlabel dengan simbol per tipe, panah arah arus, animasi aliran
  arus (kecepatan sebanding besar arus), warna node menurut tegangan, dan LED
  menyala dengan glow sebanding arus.
- **Tabel hasil** node & komponen yang bisa diurutkan dengan klik judul kolom,
  **grafik batang daya** per komponen, **peringatan** (resistor melebihi rating,
  LED > 20 mA, tegangan balik LED, arus raksasa), dan **panel insight otomatis**
  (komponen paling boros, efisiensi, pembagi tegangan terdeteksi, status LED).
- **6 preset siap pakai:** pembagi tegangan, resistor paralel, jembatan
  Wheatstone seimbang, LED + resistor pembatas, rangkaian dua loop (Kirchhoff),
  dan saklar mengendalikan LED. Ada tombol kembali ke rangkaian sebelumnya
  (undo satu langkah).
- **Koleksi rangkaian di localStorage:** simpan dengan nama, muat, hapus, cari.
- **Impor/ekspor JSON** tervalidasi (format salah ditolak dengan pesan rinci)
  dan **ekspor laporan CSV** hasil analisis.
- Angka diformat rapi dengan satuan engineering (V, mA/A, mW/W, kΩ), layout
  responsif, dan keadaan kosong/error ditangani.

## Cara menjalankan

Tidak perlu instalasi dan tidak perlu internet. Pilihan:

1. Buka langsung file `index.html` di peramban.
2. Atau jalankan server statis dari folder ini, misalnya:

   ```bash
   python3 -m http.server 8000
   # lalu buka http://localhost:8000
   ```

## Cara menjalankan test

Logika inti murni dan bisa di-require dari Node:

```bash
node --test
# atau eksplisit:
node --test tests/circuit.test.js
```

Test mencakup pembagi tegangan eksak, seri/paralel, jembatan Wheatstone,
dua loop Kirchhoff, sumber arus, LED nyala/mati terbalik, saklar terbuka/tertutup,
error floating/tanpa GND/hubung singkat/resistor 0 Ω, keseimbangan daya semua
preset, format satuan, validasi impor, resistansi ekivalen, peringatan rating
dan arus LED, insight, komponen nonaktif, dan ekspor CSV.

## Struktur folder

```
2026-12-26-pagi-sirkuitku/
├── index.html            # struktur halaman
├── assets/
│   ├── styles.css        # tema gelap, layout responsif
│   ├── circuit.js        # logika inti: solver MNA, format, preset, validasi
│   └── app.js            # antarmuka: skematik SVG, tabel, CRUD, localStorage
├── tests/
│   └── circuit.test.js   # unit test node --test
└── README.md
```

## Penjelasan singkat MNA

Analisis nodal biasa hanya menyelesaikan tegangan node dari hukum arus
Kirchhoff (KCL) di tiap node non-referensi. Sumber tegangan ideal tidak punya
hubungan arus-tegangan berbentuk konduktansi, jadi Modified Nodal Analysis
menambahkan satu variabel arus untuk tiap sumber tegangan (dan saklar tertutup)
beserta persamaan kendala `V(asal) − V(tujuan) = nilai sumber`. Hasilnya sistem
linear `[G B; Bᵀ 0] · [v; i] = [sumber arus; nilai tegangan]` yang diselesaikan
dengan eliminasi Gauss berpivot parsial; pivot mendekati nol berarti matriks
singular (node melayang atau kendala redundan). LED dimodelkan sebagai sumber
tegangan `Vf` seri resistansi dinamis saat menyala dan rangkaian terbuka
(konduktansi bocor sangat kecil) saat mati; solver mengiterasi sampai keadaan
tiap LED konsisten dengan arus/tegangan hasil hitungan. Sebelum menyelesaikan,
graf kendala tegangan diperiksa dengan BFS untuk menemukan loop tegangan tak
konsisten — itulah hubung singkat sumber tegangan.

## Ide pengembangan lanjutan

- Komponen AC dan analisis transien (kapasitor/induktor dengan integrasi waktu).
- Editor skematik drag-and-drop dengan grid dan kabel ortogonal.
- Sapuan parameter (sweep) nilai resistor/sumber dengan grafik tegangan node.
- Model LED/dioda Shockley dan transistor sederhana (Ebers–Moll).
- Ekspor skematik sebagai SVG/PNG dan berbagi rangkaian lewat URL terenkode.
- Analisis sensitivitas dan toleransi komponen (Monte Carlo).
