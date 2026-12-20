# AntriKu — Simulator Antrian & Perencana Kapasitas Layanan

Berapa petugas yang sebenarnya dibutuhkan kasir, loket, klinik, atau bengkelmu?
Terlalu sedikit, pelanggan menunggu lama dan sebagian pergi. Terlalu banyak,
gaji terbuang untuk petugas yang menganggur. AntriKu menjawab pertanyaan itu
dengan angka: simulasikan antrian layananmu, lihat waktu tunggu, utilisasi,
dan pelanggan yang pergi, lalu terima rekomendasi jumlah petugas terkecil yang
memenuhi target waktu tunggumu.

Aplikasi ini berjalan **sepenuhnya offline** di browser: tanpa server, tanpa
API key, tanpa CDN, tanpa aset eksternal. Data skenario tersimpan di
`localStorage` browsermu sendiri.

## Fitur

- **Simulasi discrete-event (DES)** antrian FIFO dengan petugas identik:
  kedatangan Poisson, waktu layanan eksponensial / lognormal / konstan,
  pelanggan yang menyerah (*abandon*) setelah menunggu melebihi kesabarannya,
  dan *warmup* opsional. RNG-nya seeded (mulberry32), jadi seed yang sama
  selalu menghasilkan hasil yang sama persis dan bisa direproduksi.
- **Model analitik M/M/c (Erlang C)** sebagai pembanding: probabilitas harus
  menunggu, rata-rata tunggu, p95 tunggu, panjang antrian rata-rata (Lq),
  utilisasi — dihitung dengan rekursi Erlang B yang stabil secara numerik
  sampai puluhan petugas.
- **Kartu ringkasan + tabel perbandingan** simulasi vs analitik: tunggu
  rata-rata, p95, waktu di sistem, Lq, utilisasi, probabilitas menunggu,
  throughput.
- **Insight otomatis** berbahasa Indonesia: utilisasi berbahaya di atas 90%,
  sistem tidak stabil (rho >= 1), pelanggan pergi di atas 5%, p95 melewati
  target, dugaan kelebihan petugas, dan penjelasan bila simulasi berbeda jauh
  dari analitik karena distribusi layanan non-eksponensial.
- **Rekomendasi jumlah petugas**: sweep analitik 1..50 petugas, memilih jumlah
  terkecil yang stabil, p95-nya memenuhi target, dan utilisasinya maksimal
  85% — lengkap dengan tabel sweep dan grafik batang p95 per jumlah petugas
  (garis target + penanda rekomendasi).
- **Chart canvas tanpa library**: histogram waktu tunggu, panjang antrian
  sepanjang waktu (rata-rata dan maksimum per interval), dan sweep petugas.
  Semua chart sadar `devicePixelRatio` sehingga tajam di layar retina.
- **Kelola skenario**: cari/filter, pilih, tambah, duplikat, hapus, edit semua
  parameter lewat form dengan validasi berbahasa Indonesia (skenario tidak
  valid tidak pernah disimpan). Empat preset realistis: Kasir Minimarket Jam
  Sibuk, Loket Akademik Kampus, Klinik/Puskesmas, Bengkel Motor.
- **Bandingkan semua skenario** dengan peringkat biaya total per jam:
  biaya petugas + nilai waktu pelanggan yang menunggu
  (Rp50.000 per pelanggan-jam) + penalti pelanggan yang pergi
  (Rp100.000 per pelanggan). Jadi skenario murah tapi membuat pelanggan
  menunggu lama akan kalah dari skenario yang seimbang.
- **Ekspor/impor JSON dan CSV** (CSV menangani nama berkomma dan ber-quote),
  serta reset ke skenario contoh.

## Cara Menjalankan

Tidak ada proses build dan tidak ada dependensi. Pilih salah satu:

1. **Buka langsung**: klik dua kali `index.html` di browser.
2. **Server lokal** (disarankan agar persis seperti di hosting):

   ```bash
   cd 2026-12-20-pagi-antriku
   python3 -m http.server 8000
   # lalu buka http://localhost:8000
   ```

## Cara Menjalankan Test

Butuh Node.js (diuji dengan Node 24). Tidak perlu `npm install` karena tidak
ada dependensi:

```bash
npm test
# atau langsung:
node --test tests/core.test.js
```

Test mencakup: determinisme RNG, persentil/statistik dengan nilai persis,
M/M/1 melawan rumus tertutup, Erlang C untuk c besar dan kondisi tidak
stabil, simulasi deterministik yang dihitung tangan (tunggu [0, 4, 8] menit,
abandonment, warmup), rata-rata tunggu simulasi M/M/1 melawan analitik,
validasi tiap kelas error, monotonisitas sweep, rekomendasi terkecil dan
kasus mustahil, round-trip CSV termasuk nama berkomma, perbandingan skenario,
preset, dan insight.

## Cara Kerja Model

### Simulasi discrete-event

Pelanggan datang mengikuti proses Poisson dengan laju `lambdaPerHour`
(jarak antar-kedatangan eksponensial). Tiap pelanggan mengambil waktu layanan
dari distribusi pilihan:

- **Eksponensial** — asumsi klasik teori antrian (CV = 1).
- **Lognormal** — dikalibrasi dari mean dan CV (`serviceCv`): CV kecil berarti
  layanan stabil, CV besar berarti sesekali ada layanan sangat lama, seperti
  bengkel atau loket dengan berkas bermasalah.
- **Konstan** — semua layanan sama persis (mis. mesin otomatis).

Antrian FIFO, petugas identik. Bila `patienceMin > 0`, pelanggan yang harus
menunggu lebih lama dari itu meninggalkan antrian dan tidak dilayani.
Pelanggan yang tiba sebelum `warmupMin` tetap membebani sistem tetapi tidak
dihitung dalam statistik waktu tunggu, supaya kondisi awal yang kosong tidak
membuat hasil terlihat lebih bagus dari kenyataan.

Karena urutan mulai layanan pada antrian FIFO selalu sama dengan urutan
kedatangan, simulasi memproses pelanggan berurutan dan menugaskan petugas
yang paling cepat bebas — setara dengan simulasi event-driven penuh, tetapi
lebih sederhana dan cepat. Rata-rata panjang antrian dihitung
*time-weighted*: integral panjang antrian selama horizon dibagi durasi
horizon (jumlah durasi tiap pelanggan berada di antrian), bukan rata-rata
sampel asal. Utilisasi adalah total menit-petugas sibuk dibagi
`petugas x durasi`.

Horizon simulasi adalah `durationHours`: kedatangan hanya terjadi di dalam
horizon, dan pelanggan yang masih di sistem saat horizon berakhir dilaporkan
apa adanya.

### Analitik M/M/c (Erlang C)

Dengan laju kedatangan λ, laju layanan per petugas μ = 60 / rata-rata layanan
(menit), dan c petugas:

- Beban ditawarkan `a = λ/μ` (Erlang), utilisasi `rho = a/c`.
- Probabilitas menunggu `Pw` adalah rumus Erlang C, dihitung lewat rekursi
  Erlang B `B(n) = a·B(n-1) / (n + a·B(n-1))` lalu konversi
  `Pw = B(c) / (1 - rho·(1 - B(c)))`. Cara ini menghindari overflow
  `a^c/c!` untuk c besar.
- Rata-rata tunggu `Wq = Pw / (c·μ - λ)`, waktu di sistem `W = Wq + 1/μ`,
  dan hukum Little memberi `Lq = λ·Wq`, `L = λ·W`.
- Ekor distribusi tunggu `P(Wq > t) = Pw · exp(-(c·μ - λ)·t)` dipakai untuk
  p90/p95 tunggu.
- Bila `rho >= 1` sistem tidak stabil: antrian tumbuh tanpa batas, dan
  metrik waktu dikembalikan `null` (ditampilkan sebagai "-"), bukan
  Infinity/NaN.

Model analitik mengasumsikan layanan eksponensial dan pelanggan sabar tak
terbatas. Bila distribusimu lognormal/konstan atau pelanggan bisa pergi,
angka simulasi lebih bisa dipercaya — AntriKu memberi tahu bila selisihnya
besar.

### Rekomendasi

Sweep analitik mencoba c = 1..50. Rekomendasi adalah c terkecil yang
**stabil**, **p95 tunggu <= target**, dan **utilisasi <= 85%**. Batas 85%
menjaga ruang napas untuk lonjakan kedatangan: di atas itu, sedikit kenaikan
beban membuat waktu tunggu meledak secara non-linear.

## Struktur Folder

```
2026-12-20-pagi-antriku/
├── index.html          # struktur halaman & form
├── css/
│   └── style.css       # layout grid, kartu, tabel, responsif mobile
├── js/
│   ├── core.js         # logika murni: RNG, DES, Erlang C, sweep,
│   │                   # rekomendasi, CSV, insight (Node + browser)
│   ├── charts.js       # chart canvas: bar, line, histogram (DPR-aware)
│   └── app.js          # UI: localStorage, form, render hasil & chart
├── tests/
│   └── core.test.js    # unit test node:test untuk core.js
├── package.json        # script npm test (tanpa dependensi)
└── README.md
```

`js/core.js` tidak menyentuh DOM sama sekali dan memakai pola UMD sederhana
(`module.exports` di Node, `window.AntriCore` di browser), sehingga logika
yang sama persis yang diuji unit test adalah yang berjalan di halaman.

## Ide Pengembangan Lanjutan

- Kedatangan tidak homogen: laju berbeda per jam (profil jam sibuk vs sepi)
  dan jadwal petugas bergeser (shift) mengikuti profil itu.
- Prioritas pelanggan (mis. pasien gawat darurat, pelanggan prioritas) dan
  beberapa kelas layanan dengan distribusi berbeda.
- Antrian dengan kapasitas ruang tunggu terbatas (pelanggan ditolak saat
  penuh) dan pelanggan yang mencoba lagi (*retrial*).
- Optimasi biaya langsung: cari jumlah petugas yang meminimalkan biaya total
  (gaji + nilai waktu tunggu + penalti abandon) untuk tiap jam.
- Impor data kedatangan asli dari CSV POS/klinik untuk mengestimasi λ dan
  distribusi layanan secara otomatis, bukan menebak.
- Interval kepercayaan dari banyak replikasi seed, supaya rekomendasi
  dilengkapi rentang ketidakpastian, bukan satu angka.
