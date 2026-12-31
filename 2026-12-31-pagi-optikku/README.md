# OptikKu — Lab Optika Geometri & Gelombang 🔭

Lab optika interaktif yang berjalan **sepenuhnya offline** di peramban, tanpa
dependensi dan tanpa API key. Setiap angka dihitung dari persamaan aslinya —
bukan tabel hafalan — dan diagram sinarnya digambar dari geometri yang sama
sehingga ketiga sinar utama benar-benar bertemu di ujung bayangan.

## Masalah yang diselesaikan

Belajar optika dari buku teks itu pasif: rumus `1/f = 1/s + 1/s′` terasa abstrak
sampai kamu menggeser benda melewati titik fokus dan melihat bayangan berbalik
dari nyata menjadi maya. OptikKu membuat lima topik optika bisa dimainkan
langsung — lensa/cermin, pembiasan, prisma, interferensi, dan sistem dua
lensa — lengkap dengan insight “ini prinsip alat apa” (lup, kamera, spion,
serat optik, teleskop, spektrometer) dan koleksi eksperimen yang bisa disimpan,
dicari, dan diekspor untuk laporan praktikum.

## Fitur

### Lensa & cermin
- Lensa tipis dan cermin sferis, konvergen maupun divergen, dengan konvensi
  tanda paraksial yang konsisten (`s′ > 0` nyata, `s′ < 0` maya, `m = −s′/s`).
- **Diagram tiga sinar utama SVG** (sejajar→F, pusat/vertex, F→sejajar) dengan
  perpanjangan maya berputus-putus, penanda F/2F, dan **benda yang bisa
  diseret** langsung di diagram.
- Klasifikasi wilayah benda (ruang I/II/III), sifat bayangan lengkap, daya
  optik dalam dioptri (termasuk padanan kacamata minus), dan penanganan jujur
  kasus benda tepat di titik fokus (bayangan di tak hingga, bukan `NaN`).
- **Persamaan pembuat lensa** `1/f = (n−1)(1/R₁ − 1/R₂)` dengan katalog bahan
  dan permukaan datar (`R = ∞`).
- Grafik hiperbola `s′(s)` canvas dengan asimtot di `s = f` dan titik kerja.
- 6 preset: kamera, lup, proyektor, kacamata minus, cermin rias, spion.

### Pembiasan & prisma
- Hukum Snell untuk 12 bahan (vakum sampai intan), sudut kritis, **pantulan
  total internal**, sudut Brewster, dan daya pantul **Fresnel** tak
  terpolarisasi (di sudut normal udara→kaca tepat 4%).
- Deviasi prisma penuh (`r₁, r₂, i₂`), deteksi pantulan total di permukaan
  kedua, deviasi minimum beserta inversnya (mengukur `n` dari deviasi minimum).
- **Dispersi persamaan Cauchy** `n(λ) = A + B/λ²`: spektrum 7 warna dengan
  deviasi masing-masing dan lebar spektrum merah–ungu.

### Interferensi & kisi
- Celah ganda Young: jarak frinji `Δy = λL/d`, posisi orde −5…+5, orde
  tertinggi, dan minimum difraksi pertama dari lebar celah.
- Pola intensitas `I(θ) = I₀·cos²(πd·sinθ/λ)·sinc²(πa·sinθ/λ)` sebagai kurva
  terisi **plus strip frinji** seperti terlihat di layar.
- Kisi difraksi: jarak antar garis, orde maksimum, dan sudut tiap orde.

### Sistem dua lensa
- Bayangan lensa 1 menjadi benda bagi lensa 2, **termasuk benda maya** bila
  bayangan 1 jatuh di belakang lensa 2 — prinsip teleskop dan mikroskop
  majemuk, dengan jejak tahap demi tahap dan perbesaran total `m₁·m₂`.
- Preset teleskop dan mikroskop.

### Koleksi eksperimen
- Simpan konfigurasi dari lab mana pun ke `localStorage`, lalu **cari
  multi-kata, filter tipe, urut** (terbaru/terlama/nama), muat kembali ke lab
  asalnya, atau hapus.
- **Impor/ekspor JSON** tervalidasi (duplikat berdasarkan id dilewati, entri
  rusak ditolak dengan nomor entrinya) dan **ekspor CSV**.

## Cara menjalankan

Butuh server statis kecil karena memakai ES module:

```bash
cd 2026-12-31-pagi-optikku
python3 -m http.server 8000
# buka http://localhost:8000
```

atau `npm start` (perintah yang sama).

## Cara menjalankan test

```bash
node --test tests/optics.test.js
# atau: npm test
```

26 unit test, antara lain: nilai eksak pembentukan bayangan di tiap ruang,
konsistensi `1/f = 1/s + 1/s′` pada 200 konfigurasi acak ber-seed, pembuktian
geometris bahwa ketiga sinar utama melewati ujung bayangan (jarak titik-ke-garis
< 10⁻⁶), sudut kritis air 48,6°, Fresnel 4% di sudut normal, deviasi minimum
prisma 60°/n=1,5 = 37,18° beserta inversnya, `Δy` celah ganda eksak, nol
intensitas di beda lintasan λ/2, dan round-trip impor/ekspor koleksi.

## Struktur folder

```
2026-12-31-pagi-optikku/
├── index.html          # kerangka 5 tab lab
├── css/style.css       # tampilan responsif
├── js/
│   ├── optics.js       # inti murni tanpa DOM: bayangan, Snell/Fresnel,
│   │                   # prisma/Cauchy, interferensi, dua lensa, koleksi
│   ├── visuals.js      # diagram sinar SVG, grafik canvas, spektrum prisma
│   └── app.js          # pengikat UI, seret benda, localStorage, impor/ekspor
├── tests/optics.test.js
└── package.json
```

## Ide pengembangan lanjutan

- Aberasi sferis: telusuri sinar eksak (non-paraksial) pada permukaan sferis
  dan bandingkan dengan pendekatan paraksial.
- Lensa tebal dan bidang utama (matriks ABCD) untuk sistem multi-elemen.
- Polarisasi: hukum Malus dan pemantulan terpolarisasi di sudut Brewster.
- Simulasi mata manusia: akomodasi, miopi/hipermetropi, dan koreksinya.
- Ekspor diagram sinar sebagai PNG/SVG untuk laporan.
