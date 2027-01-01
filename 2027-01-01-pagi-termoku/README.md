# 🔥 TermoKu — Lab Termodinamika & Siklus Mesin Kalor

Lab termodinamika interaktif tanpa dependensi untuk memahami bagaimana mesin
kalor mengubah kalor menjadi kerja — dan kenapa efisiensinya selalu di bawah
batas Carnot. Geser parameter siklus, lalu diagram P–V, animasi piston,
tabel keadaan/proses, dan insight-nya berubah seketika.

## Masalah yang diselesaikan

Rumus efisiensi siklus (Otto, Diesel, Brayton, …) mudah dihafal tapi sulit
*dipahami*: apa yang terjadi pada tekanan, volume, dan suhu di tiap langkah?
Berapa kerja yang hilang sebagai kalor buang? Seberapa dekat siklus nyata ke
batas Carnot? TermoKu menjawabnya secara visual dan kuantitatif dengan model
udara-standar (gas ideal, γ konstan) yang sama seperti di kuliah
termodinamika — semua angka dihitung dari hukum pertama dan persamaan gas
ideal, bukan tabel hafalan.

## Fitur

- **6 siklus mesin kalor**: Otto (bensin), Diesel, Dual/Sabathé, Carnot,
  Stirling (dengan efektivitas regenerator), dan Brayton (turbin gas,
  lengkap dengan back-work ratio).
- **Diagram P–V animasi**: kurva tiap proses berwarna dengan panah arah,
  luas siklus = kerja bersih, titik keadaan bernomor, penanda berjalan
  sinkron dengan **animasi piston** (warna gas mengikuti suhu, molekul
  bergerak lebih cepat saat panas, 🔥/❄️ saat kalor masuk/buang).
- **Parameter realistis**: rasio kompresi, cutoff, rasio tekanan, suhu
  reservoir/turbin, pilihan 7 gas kerja (udara, helium, CO₂, … dengan γ
  masing-masing), keadaan awal P₁/T₁/n, serta batas suhu material dan
  tekanan yang memberi peringatan bila terlampaui.
- **Analitik lengkap**: efisiensi termal vs batas Carnot, kerja bersih,
  kalor masuk/buang, MEP (tekanan efektif rata-rata), suhu/tekanan puncak,
  tabel keadaan (P, V, T, eksergi) dan tabel proses (W, Q, ΔU, ΔS) dengan
  konvensi tanda yang konsisten (ΔU = Q − W).
- **Sweep efisiensi**: grafik efisiensi terhadap parameter kunci siklus,
  garis batas Carnot, titik merah untuk wilayah yang melanggar batas
  material, dan rekomendasi titik layak terbaik.
- **Perbandingan semua siklus** dalam satu tabel terurut efisiensi; klik
  baris untuk memuat siklus tersebut.
- **Eksplorasi satu proses**: isotermal, adiabatik, isobarik, isokhorik, dan
  politropik (eksponen k bebas) dengan pemeriksaan hukum pertama dan ΔS.
- **Eksperimen tersimpan** di `localStorage`: simpan/cari/muat/hapus
  konfigurasi, ekspor–impor JSON, dan ekspor CSV keadaan + proses siklus.
- Preset siap pakai (bensin harian, diesel truk, turbin gas, Stirling
  surya, …), responsif, dan menghormati `prefers-reduced-motion`.

## Cara menjalankan

Tidak ada dependensi dan tidak perlu build. Buka `index.html` langsung di
browser, atau jalankan server statis:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Butuh Node.js ≥ 18 (test runner bawaan):

```bash
npm test
# atau: node --test tests/core.test.js
```

22 unit test memverifikasi antara lain: hukum pertama persis di semua jenis
proses, ΔS = 0 untuk adiabatik reversibel, politropik k=γ ≡ adiabatik dan
k=1 ≡ isotermal, semua siklus tertutup dengan ΣΔS ≈ 0 dan η ≤ Carnot,
efisiensi Otto/Diesel/Brayton cocok dengan rumus analitiknya, Carnot tepat
1 − Tc/Th, Stirling regenerator sempurna = Carnot, sweep monoton, dan
penolakan parameter tidak valid (mis. T₃ Brayton di bawah suhu keluar
kompresor).

## Struktur folder

```
2027-01-01-pagi-termoku/
├── index.html        # struktur halaman & semua panel
├── css/
│   └── styles.css    # tema gelap bara api, layout responsif
├── js/
│   ├── core.js       # inti termodinamika murni (gas ideal, proses, siklus,
│   │                 #   sweep, perbandingan, eksergi, insight) — bisa diuji di Node
│   └── app.js        # UI: slider, canvas P–V + piston, tabel, sweep,
│                     #   perbandingan, localStorage, ekspor/impor
├── tests/
│   └── core.test.js  # 22 unit test (node --test)
└── package.json
```

## Catatan model

Model udara-standar: gas ideal dengan cp/cv konstan, proses reversibel,
tanpa rugi gesek/pindah kalor. Mesin nyata ber-γ berubah terhadap suhu dan
efisiensinya jauh di bawah angka ideal di sini — TermoKu adalah alat belajar
dan pembanding batas teoritis, bukan simulator mesin produksi.

## Ide pengembangan lanjutan

- Siklus Rankine (uap) dengan tabel sifat air sederhana dan siklus
  refrigerasi kompresi uap (COP).
- Diagram T–S di samping P–V, dan animasi siklus pada diagram keduanya.
- γ bergantung suhu (polinomial cp(T)) untuk hasil lebih realistis.
- Mode kuis: tebak arah perubahan efisiensi sebelum slider digeser.
- Optimizer dua parameter (mis. r × α) dengan kendala T/P puncak.
