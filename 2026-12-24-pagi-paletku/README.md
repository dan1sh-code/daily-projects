# 🎨 PaletKu — Lab Palet Warna & Aksesibilitas

Generator palet warna yang tidak berhenti di "kelihatan cantik": setiap palet
**dinilai aksesibilitasnya** (kontras WCAG), **diuji di mata buta warna**,
**diukur keterbedakannya** dengan Delta E CIEDE2000, bisa **diperbaiki
otomatis** sampai lolos target kontras, lalu **diekspor siap pakai** ke CSS
variables, Tailwind, JSON, atau CSV. Sepenuhnya offline, tanpa API key,
tanpa dependensi.

## Masalah yang diselesaikan

Memilih warna untuk UI biasanya berhenti di selera: palet dari generator
populer sering gagal kontras WCAG (teks tidak terbaca), menyatu bagi
pengguna buta warna, atau punya dua warna yang nyaris identik sehingga
penanda status tidak bisa dibedakan. Memeriksa semua itu manual — menghitung
rasio kontras tiap pasangan, mensimulasikan deuteranopia, menggeser
lightness sampai lolos AA — memakan waktu dan rawan salah hitung.

PaletKu menggabungkan seluruh alur itu dalam satu halaman:

1. **Buat** palet dari harmony roda warna atau susun manual.
2. **Nilai** dengan skor 0–100 + insight otomatis berbahasa manusia.
3. **Uji** lewat matriks kontras semua pasangan, simulasi 4 jenis buta
   warna, roda hue, dan pratinjau mock UI.
4. **Perbaiki** warna yang gagal kontras dengan satu klik (hue & saturasi
   dipertahankan, hanya lightness yang digeser seminimal mungkin).
5. **Ekspor** ke format yang langsung bisa ditempel ke proyek.

## Fitur

### Generator harmony
- Warna dasar via color picker / input hex, tombol acak.
- 6 harmony × 5 warna: Komplementer, Analog, Triadik,
  Split-Komplementer, Tetradik/Persegi, Monokromatik.
- Klik swatch untuk menyalin hex; simpan langsung sebagai palet
  (nama + tag).

### Koleksi palet (CRUD penuh)
- Tambah / edit / hapus palet (2–8 warna, form warna dinamis,
  konfirmasi hapus, pesan validasi spesifik).
- Cari berdasarkan nama, tag, atau hex; filter per tag; urut nama /
  terbaru / terlama / skor tertinggi.
- Tersimpan di `localStorage`; 6 palet contoh berbahasa Indonesia
  (Senja Nusantara, Hutan Hujan, Laut Banda, Pasar Tradisional,
  Neon Jakarta, Kertas & Kopi) dimuat saat pertama kali dibuka.
- Impor JSON tervalidasi — berkas rusak ditolak utuh dengan pesan
  per palet, koleksi tidak tercemar data setengah valid.
- Keadaan kosong ditangani dengan penjelasan, bukan halaman blank.

### Analisis palet terpilih
- **Skor 0–100** dari 3 komponen: proporsi pasangan lolos AA normal
  (50 poin), keterbedakan Delta E CIEDE2000 minimum & rata-rata
  (30 poin), variasi lightness (20 poin) — lengkap dengan bar per
  komponen dan insight otomatis (termasuk peringatan bila warna
  menyatu di simulasi deuteranopia).
- **Matriks kontras WCAG** semua pasangan teks × latar dengan badge
  AAA / AA / AA Besar / Gagal.
- **Simulasi buta warna**: protanopia, deuteranopia, tritanopia,
  achromatopsia (matriks Machado et al. 2009 severity 1.0).
- **Roda hue** (canvas): posisi tiap warna menurut hue & saturasi.
- **Pratinjau mock UI**: nav, badge, judul, teks, dan tombol memakai
  warna palet apa adanya.
- **Perbaiki kontras**: pilih warna teks, latar, dan target
  (3 / 4.5 / 7); aplikasi mencari lightness terdekat yang lolos,
  menampilkan sebelum → sesudah, dan bisa menerapkannya ke palet.
  Target yang mustahil (mis. 7:1 di atas abu menengah) dilaporkan
  jujur, bukan dipaksakan.
- **Ekspor** CSS variables, snippet Tailwind, JSON, CSV — salin atau
  unduh sebagai berkas.

## Cara menjalankan

Tidak perlu build dan tidak perlu server — cukup buka berkasnya:

```bash
# Opsi 1: buka langsung di browser
open index.html        # macOS
start index.html       # Windows

# Opsi 2: server statis lokal
npx serve .
# lalu buka alamat yang ditampilkan (biasanya http://localhost:3000)
```

Semua berjalan offline; tidak ada panggilan jaringan sama sekali.

## Cara menjalankan test

Butuh Node.js (versi dengan `node --test`, ≥ 18):

```bash
npm test
# setara dengan:
node --test tests/core.test.js
```

27 unit test menguji logika murni di `js/core.js`: konversi
hex/RGB/HSL/XYZ/CIELAB, parsing fleksibel, luminansi & rasio kontras
WCAG (termasuk contoh klasik `#767676` di atas putih = 4.54), Delta E
CIE76 & CIEDE2000 (divalidasi terhadap pasangan uji Sharma et al.
2005), keenam harmony, simulasi buta warna, perbaikan kontras
(termasuk kasus mustahil), skor palet, validasi CRUD, cari/filter/
urut, dan round-trip ekspor–impor JSON/CSV/CSS/Tailwind.

## Struktur folder

```
2026-12-24-pagi-paletku/
├── index.html          # Struktur halaman (generator, koleksi, analisis)
├── css/
│   └── style.css       # Tema gelap, responsif, tanpa framework
├── js/
│   ├── core.js         # Logika murni: konversi, WCAG, ΔE, harmony,
│   │                   # buta warna, skor, CRUD data, ekspor/impor.
│   │                   # Dipakai browser (window.PaletKuCore) & Node
│   │                   # (module.exports) — tanpa dependensi.
│   └── app.js          # Lapisan UI: DOM, state, localStorage, canvas.
├── tests/
│   └── core.test.js    # 27 unit test (node --test)
├── package.json        # scripts.test
└── README.md
```

Pemisahan `core.js` / `app.js` disengaja: semua rumus dapat diuji di
Node tanpa DOM, dan UI tinggal mendelegasikan perhitungan.

## Catatan rumus & standar

- **Luminansi relatif & rasio kontras (WCAG 2.x):** kanal sRGB
  dilinearisasi piecewise (`c/12.92` bila `c ≤ 0.04045`, selain itu
  `((c+0.055)/1.055)^2.4`), lalu `L = 0.2126R + 0.7152G + 0.0722B`;
  rasio = `(Lterang + 0.05) / (Lgelap + 0.05)`. Ambang: AA normal
  ≥ 4.5, AA besar ≥ 3, AAA normal ≥ 7, AAA besar ≥ 4.5.
- **CIELAB:** sRGB → CIE XYZ (matriks sRGB D65) → CIELAB dengan white
  point D65 (Xn=95.047, Yn=100, Zn=108.883) dan fungsi pivot
  `f(t) = t^(1/3)` untuk `t > (6/29)^3`.
- **Delta E:** CIE76 adalah jarak Euclidean di Lab; CIEDE2000
  mengikuti formulasi Sharma, Wu & Dalal (2005) lengkap dengan
  koreksi hue/chroma/lightness — jauh lebih akurat secara perseptual,
  terutama di daerah biru. ΔE ≈ 2.3 adalah ambang "baru terasa beda"
  (JND); PaletKu memakai ΔE minimum ≥ 25 sebagai keterbedakan penuh.
- **Harmony:** offset hue klasik di roda warna (komplementer 180°,
  triadik ±120°, split 150°/210°, persegi 90°, analog ±20–40°)
  dikombinasikan variasi lightness/saturasi agar kelima warna punya
  peran (dasar, aksen, terang, gelap) — bukan lima warna setara yang
  sulit dipakai. Monokromatik memakai tangga lightness absolut
  88/68/50/32/16.
- **Buta warna:** matriks Machado, Oliveira & Fernandes (2009)
  severity 1.0 untuk protanopia/deuteranopia/tritanopia diterapkan
  langsung ke kanal sRGB; achromatopsia memakai bobot luminansi
  Rec.601 (0.299, 0.587, 0.114). Ini simulasi pendekatan — cukup
  untuk menangkap pasangan warna yang menyatu, bukan pengganti uji
  dengan pengguna sungguhan.
- **Perbaikan kontras:** pemindaian lightness 0–100 langkah 0.5 pada
  hue & saturasi tetap, memilih kandidat lolos target yang jarak
  lightness-nya paling dekat dari warna asal. Karena kontras terhadap
  latar tertentu maksimum dicapai di lightness ekstrem, target di atas
  maksimum itu (mis. 7:1 di atas `#777777`) memang mustahil dan
  dikembalikan sebagai `null`.

## Ide pengembangan lanjutan

- Ekstraksi palet dari gambar yang diunggah (k-means di ruang Lab).
- Mode terang + pratinjau palet sebagai design tokens lengkap
  (termasuk skala 50–950 per warna seperti Tailwind).
- Saran perbaikan otomatis untuk seluruh palet (bukan per pasangan)
  dengan optimasi skor.
- Berbagi palet via URL (warna ter-encode di hash) dan ekspor ke
  Figma Variables / Style Dictionary.
- Pemeriksaan APCA (WCAG 3 draft) sebagai pembanding kontras modern.
