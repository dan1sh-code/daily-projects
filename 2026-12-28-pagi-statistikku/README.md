# 📊 StatistikKu — Lab Statistik & Uji Hipotesis

Tempel data, langsung dapat statistik deskriptif, grafik, dan uji hipotesis
dengan p-value yang benar — **semua dihitung dari nol di browser**, tanpa
server, tanpa dependensi, tanpa data yang dikirim ke mana pun. Cocok untuk
mahasiswa yang mengolah data tugas/skripsi dan ingin cek cepat sebelum
membuka SPSS/R, atau untuk belajar memahami apa arti angka-angkanya.

## Fitur

- **Kelola banyak dataset** — tambah, ganti nama, gandakan, hapus, cari;
  tersimpan otomatis di `localStorage`. Impor CSV (koma/titik-koma, desimal
  koma Indonesia diterima, tiap kolom jadi dataset), ekspor/impor JSON,
  unduh CSV per dataset.
- **Statistik deskriptif lengkap** — rata-rata + interval kepercayaan 95%,
  median, modus, kuartil, IQR, varians/simpangan baku, koefisien variasi,
  skewness, kurtosis, outlier aturan 1,5·IQR, plus **insight otomatis**
  berbahasa Indonesia (mis. "rata-rata tertarik ke atas oleh nilai besar,
  median lebih mewakili").
- **Visualisasi canvas** — histogram (bin otomatis Freedman–Diaconis atau
  manual) dengan kurva normal pembanding dan garis rata-rata, boxplot semua
  dataset sekaligus (median, whisker, outlier), scatter plot dengan garis
  regresi dan residual.
- **Uji hipotesis** dengan kesimpulan tolak/gagal menolak H₀ pada α pilihan
  (0,01 / 0,05 / 0,10), ukuran efek, dan interval kepercayaan:
  - Uji t satu sampel vs μ₀
  - Uji t Welch dua sampel independen (tanpa asumsi varians sama)
  - Uji t berpasangan (sebelum–sesudah)
  - ANOVA satu arah semua dataset (F, η²)
  - Chi-square independensi tabel kontingensi (Cramér's V, peringatan
    frekuensi harapan < 5)
- **Korelasi & regresi** — Pearson dan Spearman (ties ditangani peringkat
  rata-rata) beserta p-value, persamaan regresi, R²/R² terkoreksi, RMSE,
  uji kemiringan.
- **Kalkulator praktis** — ukuran sampel survei (termasuk koreksi populasi
  terbatas) dan interval kepercayaan proporsi Wilson.
- **Generator data normal acak** (Box–Muller) untuk latihan/demo.

## Cara menjalankan

Buka `index.html` di browser — selesai. Karena memakai ES modules, sebagian
browser memblokir modul dari `file://`; bila halaman kosong, jalankan server
statis kecil:

```bash
npx serve .        # atau: python3 -m http.server
```

lalu buka alamat yang ditampilkan.

## Cara menjalankan test

Butuh Node.js ≥ 18, tanpa `npm install` (nol dependensi):

```bash
node --test
# atau
npm test
```

22 unit test memverifikasi inti statistik terhadap nilai referensi baku:
CDF normal/t/chi-square/F cocok dengan tabel kritis (mis. t₀,₉₇₅ df=8 =
2,306), ANOVA dan chi-square terhadap contoh hitung tangan, regresi,
interval Wilson, ukuran sampel 385 untuk margin 5%, dan parsing
desimal-koma/CSV.

## Struktur folder

```
2026-12-28-pagi-statistikku/
├── index.html          # struktur halaman
├── css/styles.css      # tampilan (gelap, responsif)
├── js/
│   ├── stats.js        # inti statistik murni: deskriptif, distribusi
│   │                   # (beta/gamma tak-lengkap dari nol), uji, regresi
│   ├── charts.js       # histogram, boxplot, scatter (canvas)
│   └── app.js          # UI, state localStorage, impor/ekspor
├── tests/stats.test.js # 22 unit test (node --test)
└── package.json
```

## Catatan metode

- P-value t dan F dihitung lewat **fungsi beta tak-lengkap teregulasi**
  (pecahan berlanjut), chi-square lewat **fungsi gamma tak-lengkap**
  (deret/pecahan berlanjut), log-gamma dengan aproksimasi Lanczos —
  semuanya ditulis dari nol di `js/stats.js`.
- Kuantil t dicari dengan bisection pada CDF-nya; kuantil normal dengan
  aproksimasi Acklam + satu langkah Newton.
- Kuartil memakai interpolasi linear (metode tipe 7, sama seperti
  R/NumPy default).

## Ide pengembangan lanjutan

- Uji non-parametrik (Mann–Whitney, Wilcoxon, Kruskal–Wallis) dan uji
  normalitas Shapiro–Wilk.
- Regresi berganda dengan matriks dan diagnostik residual.
- Uji post-hoc Tukey HSD setelah ANOVA signifikan.
- Ekspor laporan PDF dan mode terang.
