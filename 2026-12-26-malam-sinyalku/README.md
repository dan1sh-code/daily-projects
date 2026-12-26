# 📡 SinyalKu — Lab Pengolahan Sinyal Digital

Lab DSP (Digital Signal Processing) yang berjalan 100% offline di browser:
bangkitkan sinyal, lihat spektrumnya lewat FFT yang ditulis dari nol, saring
dengan filter FIR/biquad, dan baca spektrogramnya — tanpa server, tanpa
library, tanpa API key.

## Masalah yang diselesaikan

Konsep DSP seperti aliasing, kebocoran spektrum (spectral leakage), THD, dan
perbedaan filter FIR vs IIR sulit dipahami dari rumus saja. SinyalKu membuat
semuanya bisa dimainkan langsung: geser frekuensi melewati Nyquist dan lihat
nadanya terlipat (alias) persis seperti di ADC sungguhan, ganti jendela FFT
dan lihat lantai spektrum berubah, atau tambahkan noise lalu buktikan filter
lowpass benar-benar membuangnya. Data sampel CSV dari sensor/rekaman sendiri
juga bisa dimuat dan dianalisis dengan alat yang sama.

## Fitur

- **Generator sinyal** — sinus, campuran dua nada, kotak, gergaji, segitiga,
  noise putih ber-seed (deterministik), chirp sapuan linear, modulasi AM dan
  FM (fase diakumulasi agar frekuensi sesaatnya benar); amplitudo, level
  noise, sample rate 8–44,1 kHz, durasi 0,1–1 detik.
- **FFT dari nol** — radix-2 Cooley–Tukey iteratif (bit-reversal + butterfly),
  zero-padding, jendela Hann/Hamming/Blackman/rectangular, spektrum satu sisi
  ternormalisasi coherent-gain sehingga nada sinus amplitudo A terbaca ≈ A.
- **Deteksi puncak** — puncak lokal dengan interpolasi parabolik domain dB,
  jadi nada di antara dua bin tetap terbaca frekuensi dan amplitudonya akurat
  (mengoreksi scalloping jendela).
- **Analisis** — RMS, puncak sampel + headroom, crest factor, offset DC,
  THD terhadap fundamental (harmonik 2–10 dengan batang dB), dan insight
  otomatis berbahasa santai (peringatan aliasing, clipping, DC, sideband).
- **Filter** — FIR lowpass windowed-sinc (5–255 tap, fase linear), FIR
  highpass inversi spektral, biquad RBJ low/high/bandpass dengan faktor Q,
  dan moving average; waveform asli ditampilkan sebagai bayangan pembanding.
- **Spektrogram STFT** — heatmap waktu × frekuensi (frame 256, hop 64),
  jejak chirp dan sideband AM/FM terlihat jelas.
- **Audio & ekspor** — putar sinyal lewat WebAudio (dinormalisasi lembut agar
  tidak clipping di speaker), unduh WAV PCM 16-bit mono hasil encoder sendiri,
  dan unduh sampel sebagai CSV.
- **Impor CSV** — satu kolom nilai atau dua kolom waktu;nilai, pemisah `;`
  berarti desimal koma, baris header non-angka dilewati dan dilaporkan.
- **Koleksi eksperimen** — simpan pengaturan sebagai eksperimen bernama di
  localStorage, cari/filter per jenis gelombang/urut, muat, ganti nama,
  hapus, ekspor-impor JSON tervalidasi (entri rusak dilewati, duplikat id
  tidak digandakan).
- **7 preset** — nada murni 440 Hz, dua nada, gelombang kotak, chirp,
  modulasi AM, nada berisik + FIR lowpass, dan demo aliasing 7 kHz @ fs 8 kHz.
- Tampilan gelap responsif, keadaan kosong ditangani, canvas HiDPI dengan
  desimasi min/max per piksel agar puncak waveform tidak hilang.

## Cara menjalankan

Tidak perlu build atau server — cukup buka `index.html` di browser:

```bash
# atau lewat server statis lokal bila lebih suka
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Cara menjalankan test

Inti DSP (`assets/dsp.js`) tidak bergantung pada DOM, jadi diuji langsung
dengan test runner bawaan Node (tanpa `npm install`):

```bash
node --test tests/dsp.test.js
```

26 unit test mencakup: RMS/puncak sinus, determinisme noise ber-seed, FFT
impuls dan penolakan panjang bukan pangkat 2, akurasi spektrum tepat-di-bin
dan interpolasi antar-bin, pemisahan dua nada, lipatan aliasing, THD sinus
vs gelombang kotak, gain DC dan redaman FIR/biquad (termasuk bandpass),
moving average, zero-crossing chirp, sideband AM, dimensi dan jejak
spektrogram, parsing CSV (header, dua kolom, desimal koma), header dan
clamping WAV, round-trip CSV, insight aliasing/clipping, validasi eksperimen
impor, dan semua preset.

## Struktur folder

```
2026-12-26-malam-sinyalku/
├── index.html          # struktur halaman & kontrol
├── assets/
│   ├── dsp.js          # inti DSP murni (FFT, filter, STFT, CSV/WAV) — bisa diuji Node
│   ├── app.js          # lapisan UI: canvas, WebAudio, localStorage, impor/ekspor
│   └── styles.css      # tema gelap responsif
├── tests/
│   └── dsp.test.js     # 26 unit test node --test
└── README.md
```

## Catatan teknis

- Spektrum dinormalisasi dengan jumlah jendela (coherent gain), bukan jumlah
  sampel, sehingga amplitudo terbaca benar untuk semua jendela.
- FIR memakai jumlah tap ganjil agar fase linear dan inversi spektral untuk
  highpass tepat; konvolusi `same` dengan zero-pad di tepi.
- Biquad memakai rumus RBJ Audio EQ Cookbook dan dijalankan sebagai
  Direct Form I; transien awal memang terlihat di waveform, seperti filter
  IIR sungguhan.
- Frekuensi di atas Nyquist sengaja **tidak** dicegah — aliasing-nya adalah
  bahan belajarnya, dan insight otomatis menjelaskan lipatannya.

## Ide pengembangan lanjutan

- Impor file WAV (decode PCM 16/24-bit) selain CSV.
- Respons frekuensi filter (magnitude/phase) digambar dari koefisiennya.
- Perbandingan dua sinyal berdampingan dan pengukuran SNR sebelum/sesudah filter.
- Filter notch dan peaking EQ, serta desain FIR dengan metode Parks–McClellan.
- Deteksi nada dengan autokorelasi (YIN) untuk membandingkan dengan puncak FFT.
