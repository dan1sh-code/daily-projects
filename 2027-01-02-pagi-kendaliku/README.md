# KendaliKu — Lab Sistem Kendali & Tuning PID 🎛️

Lab sistem kendali interaktif yang berjalan sepenuhnya di browser, tanpa dependensi dan tanpa API key.
Masukkan fungsi alih plant `G(s)` apa pun (proper, orde berapa pun yang wajar), tuning kontroler PID
dengan slider, dan lihat akibatnya secara langsung di empat tampilan sekaligus: respons langkah,
diagram Bode, peta pole–zero + root locus, dan tabel Routh–Hurwitz.

## Masalah yang diselesaikan

Mata kuliah sistem kendali biasanya mengajarkan respons langkah, Bode, root locus, dan Routh–Hurwitz
sebagai topik terpisah dengan hitungan manual — sulit merasakan bagaimana satu perubahan gain
menggerakkan semuanya sekaligus. KendaliKu menyatukannya dalam satu halaman: geser Kp/Ki/Kd dan
overshoot, settling time, IAE, serta kestabilan berubah real-time, sehingga intuisi tuning terbentuk
dari eksperimen, bukan hafalan. Tombol Ziegler–Nichols ultimat memberi titik awal tuning yang bisa
langsung dibandingkan dengan hasil utak-atik manual.

## Fitur

- **Plant bebas**: koefisien pembilang/penyebut diketik langsung (mis. `1 6 11 6` = s³+6s²+11s+6),
  6 preset (motor DC, ruang pemanas, massa–pegas–peredam, level tangki, proses orde-3, pendulum
  terbalik tidak stabil), dan desainer orde-2 cepat dari ωn & ζ lengkap dengan prediksi teori.
- **Simulasi loop tertutup PID** via ruang keadaan bentuk kanonik terkendali + integrator RK4:
  derivatif pada pengukuran dengan filter orde-1, saturasi aktuator dengan anti-windup kondisional,
  dan gangguan langkah yang bisa disuntikkan di tengah simulasi.
- **Metrik respons langkah** plant terbuka vs loop PID berdampingan: nilai akhir, error tunak,
  overshoot, waktu puncak, rise time 10–90%, settling time 2%, IAE, dan ITAE.
- **Diagram Bode** magnitudo + fase (fase di-unwrap dengan benar melewati −180°) beserta
  **gain margin & phase margin** dari interpolasi sapuan log rapat.
- **Root locus** umpan balik satuan untuk K dari 0,01 sampai ~3162, digambar per cabang mengikuti
  kedekatan akar, dengan sumbu imajiner (batas kestabilan) ditebalkan.
- **Pole/zero** dari akar polinomial Durand–Kerner, gain DC, tipe sistem, badge kestabilan.
- **Tabel Routh–Hurwitz** lengkap dengan hitungan perubahan tanda kolom pertama
  (= jumlah pole bidang kanan).
- **Tuning Ziegler–Nichols ultimat**: Ku dari frekuensi fase −180°, Pu dari periode osilasi,
  parameter P/PI/PID klasik satu klik.
- **Eksperimen tersimpan** (localStorage): simpan konfigurasi + metriknya, cari, urutkan
  (terbaru/nama/overshoot/IAE), muat ulang, hapus, ekspor/impor JSON dan ekspor CSV.

Semua numerik ditulis dari nol di `js/core.js` (bilangan kompleks, Durand–Kerner, RK4,
Routh–Hurwitz) — tidak ada library matematika.

## Cara menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
npx serve .        # atau: python3 -m http.server
```

## Cara menjalankan test

```bash
npm test           # node --test tests/core.test.js — 25 test
```

Test memverifikasi hasil terhadap nilai teori yang diketahui persis, antara lain:
margin plant klasik `1/((s+1)(s+2)(s+3))` (Ku = 60 di ω = √11), root locus K = 60 yang menyentuh
sumbu imajiner di ±j√11, overshoot orde-2 ζ = 0,4 sebesar 25,4%, error tunak kontrol P saja,
PID yang menstabilkan pendulum terbalik, saturasi + anti-windup, dan penolakan gangguan oleh integrator.

## Struktur folder

```
2027-01-02-pagi-kendaliku/
├── index.html        # halaman utama
├── css/style.css     # tema gelap responsif
├── js/core.js        # logika kendali murni (browser + Node, tanpa DOM)
├── js/app.js         # binding UI, grafik canvas, CRUD eksperimen
├── tests/core.test.js
└── package.json
```

## Ide pengembangan lanjutan

- Kompensator lead/lag dan desain lewat root locus interaktif (klik titik pole yang diinginkan).
- Diagram Nyquist dengan hitungan encirclement −1.
- Plant dengan time delay (aproksimasi Padé) dan tuning Cohen–Coon / IMC.
- Ekspor grafik sebagai PNG dan perbandingan dua konfigurasi PID dalam satu plot.
- Diskretisasi (ZOH/Tustin) + simulasi kontroler digital dengan periode cuplik.
