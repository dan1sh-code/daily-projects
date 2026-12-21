# DenahKu — Perencana Denah Ruangan Interaktif 🏠

Susun furnitur di denah **sebelum** angkat-angkat beneran. DenahKu bukan sekadar
gambar kotak-kotak: setiap perubahan langsung dianalisis — furnitur yang
bertabrakan ditandai merah, celah sempit diperingatkan, dan area bebas yang
**terkurung** (tidak bisa dijangkau dari pintu) dihitung dengan flood-fill.

100% offline, tanpa API key, tanpa dependensi. Data tersimpan di `localStorage`.

## Masalah yang diselesaikan

Menata kamar kos / ruang tamu / studio biasanya coba-coba fisik: lemari sudah
digeser ternyata menutup jalur, kasur muat tapi pintu tidak bisa dibuka penuh,
atau ada sudut ruangan yang akhirnya tidak terjangkau sama sekali. DenahKu
memindahkan coba-coba itu ke layar dengan ukuran meteran yang sebenarnya.

## Fitur

- **Denah SVG interaktif** — seret furnitur (snap 5 cm), klik untuk memilih,
  `R` putar 90°, `Del` hapus, tombol panah geser (Shift = 25 cm), grid 50 cm,
  label dimensi ruangan dan tiap furnitur.
- **Ruangan & pintu** — lebar/dalam 1,5–15 m, pintu di 4 dinding dengan posisi
  geser, busur ayun pintu digambar; peringatan bila pintu terhalang furnitur.
- **Katalog 14 furnitur** ukuran realistis (kasur, lemari, sofa, meja dapur…)
  dengan pencarian; klik = otomatis ditempatkan di posisi bebas pertama
  (pindai grid + coba rotasi). Furnitur **custom** dengan ukuran sendiri.
- **Analisis live**:
  - deteksi **tabrakan** + luas tumpang tindih (karpet boleh di bawah furnitur),
  - **celah sempit** antar furnitur (<60 cm) dengan ukuran pastinya,
  - **jalur jalan flood-fill** (BFS grid 10 cm dari pintu): luas bebas yang
    terjangkau vs **terkurung** (ditandai merah di denah), dan furnitur yang
    tidak bisa dijangkau dari pintu,
  - luas ruangan/terisi/bebas, persentase cakupan, luas per kategori (grafik batang),
  - **vonis** ringkas: bertabrakan / terkurung / terlalu penuh / sehat.
- **Preset** Kamar Kos 3×4, Ruang Tamu 4×5, Studio 5×6 (semua terverifikasi
  bebas tabrakan dan terjangkau oleh unit test).
- **Kelola denah** — simpan banyak denah di localStorage (cari, muat, hapus),
  denah terakhir otomatis dipulihkan saat halaman dibuka lagi.
- **Ekspor/impor** — JSON (impor divalidasi & dinormalisasi), CSV daftar
  furnitur, dan PNG denah untuk dibagikan.

## Cara menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

## Cara menjalankan test

```bash
npm test          # atau: node --test tests/model.test.js
```

19 unit test mencakup geometri rotasi, tabrakan & luas overlap, karpet flat,
clamp/snap, pencarian posisi bebas (termasuk yang hanya muat bila diputar),
celah antar furnitur, flood-fill (ruangan kosong, area terkurung, furnitur tak
terjangkau, pintu terhalang, celah 30 cm), sel pintu 4 dinding, statistik,
vonis, validasi impor, escaping CSV, dan kesehatan semua preset.

## Struktur folder

```
2026-12-21-pagi-denahku/
├── index.html        # kerangka UI (panel ruangan/katalog, panggung, analisis)
├── css/style.css     # tema gelap responsif
├── js/model.js       # logika inti murni: geometri, tabrakan, flood-fill, preset
├── js/app.js         # UI: render SVG, drag, inspector, simpan/muat, ekspor
├── tests/model.test.js
└── package.json
```

`model.js` tidak menyentuh DOM sama sekali (UMD: dipakai browser dan Node),
sehingga seluruh logika analisis bisa diuji tanpa browser.

## Catatan teknis

- Flood-fill memakai raster 10 cm: furnitur solid menandai sel terhalang,
  BFS dari sel pintu menandai yang terjangkau. Celah di bawah ~10 cm bisa
  terbaca tertutup — itu memang tidak bisa dilewati manusia juga.
- Rotasi dibatasi 0°/90° karena furnitur persegi panjang di ruangan persegi
  panjang hampir selalu begitu; ini membuat geometri eksak tanpa trigonometri.

## Ide pengembangan lanjutan

- Dinding berbentuk L / ruangan tidak persegi, jendela dan stopkontak.
- Rotasi bebas 15° dengan tabrakan SAT (separating axis theorem).
- Saran penataan otomatis (simulated annealing memaksimalkan area terjangkau).
- Estimasi biaya furnitur dari katalog harga dan daftar belanja.
