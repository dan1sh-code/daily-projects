# NadaKu — Lab Teori Musik & Progresi Akor 🎹

Belajar harmoni biasanya mentok di hafalan: akor apa ini, kenapa progresi ini
enak, akor berikutnya enaknya apa. NadaKu menjawabnya dari data yang kamu
mainkan sendiri — nyalakan nada di piano, akornya dikenali (termasuk inversi
dan ambiguitas seperti C6 vs Am7 yang dipecah oleh bass); susun progresi,
lalu lihat angka Romawi, fungsi harmoni, kadensa, saran akor berikutnya, dan
versi *voice leading* paling halus yang dihitung dengan program dinamis.
100% offline, suara disintesis WebAudio, tanpa API key.

## Fitur

- **Kunci & skala** — 12 nada dasar × 11 skala/mode (mayor, minor natural/
  harmonik/melodik, dorian, phrygian, lydian, mixolydian, pentatonik, blues)
  dengan ejaan diatonik yang benar (Eb mayor = Eb F G Ab Bb C D; F# mayor
  memakai E#), diputar sebagai tangga nada.
- **Circle of fifths interaktif (SVG)** — klik segmen untuk pindah kunci;
  info tanda mula (kres/mol), minor relatif, dominan, subdominan.
- **Akor diatonik** — triad + seventh tiap derajat beserta angka Romawi dan
  fungsi (Tonika/Subdominan/Dominan); klik untuk dengar atau tambah.
- **Piano 2 oktaf + deteksi akor** — 16 kualitas akor (mayor s.d. dominan 9,
  half-diminished, add9…), inversi terdeteksi dari bass, tafsir alternatif
  ditampilkan saat ambigu, nada dalam skala ditandai di tuts putih.
- **Pembuat progresi** — tambah dari diatonik/piano/manual (`Am7`, `F#dim`,
  `G/B`), tempel progresi utuh (`C Am F G`), geser/hapus, transpos ±1,
  salin teks, 6 contoh (pop, galau, jazz ii–V–I, andalusia, blues, Canon)
  yang dibangun ulang di kunci mana pun.
- **Analisis harmoni** — tabel angka Romawi (termasuk ♭VII kromatik), fungsi,
  nada penyusun, proporsi fungsi, deteksi kadensa (autentik/plagal/tipuan/
  setengah/ii–V), dan saran akor berikutnya beserta alasannya.
- **Voice leading optimal** — program dinamis memilih inversi/oktaf tiap akor
  yang meminimalkan total gerak suara (bass slash dihormati), dibandingkan
  dengan posisi dasar, dan bisa diputar.
- **Koleksi tersimpan** — simpan progresi bernama + tag di localStorage,
  cari multi-token (nama/akor/tag), urut, muat, putar, hapus,
  ekspor/impor JSON tervalidasi. Dua progresi contoh terisi saat pertama buka.
- **Latihan telinga** — soal interval & kualitas akor 3 level, putar ulang,
  riwayat akurasi/streak/per jenis tersimpan.

## Menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
npx serve .        # atau: python3 -m http.server
```

Tidak ada build step dan tidak ada dependensi.

## Test

```bash
npm test           # node --test, 16 unit test logika inti
```

Test mencakup ejaan skala kres/mol, deteksi akor & inversi & ambiguitas
C6/Am7, parsing simbol/progresi, transposisi, akor diatonik, angka Romawi
kromatik, kadensa, saran harmoni, voice leading DP (tidak pernah lebih buruk
dari posisi dasar, bass slash dihormati), circle of fifths, contoh progresi
lintas kunci, soal kuis deterministik (RNG ber-seed), statistik kuis, serta
validasi impor & pencarian koleksi.

## Struktur

```
index.html        struktur halaman & panel
css/style.css     tema gelap, piano, kartu, responsif
js/core.js        logika teori musik murni (skala, akor, harmoni, DP, kuis)
js/app.js         UI, WebAudio, localStorage, impor/ekspor
test/core.test.js 16 unit test (node:test)
package.json      skrip test
```

`core.js` tidak menyentuh DOM sehingga jalan di browser (`window.NadaCore`)
maupun Node (`module.exports`) — itulah yang diuji unit test.

## Ide pengembangan

- Ritme & metronom: progresi dengan birama, strumming pattern, ekspor MIDI.
- Deteksi kunci otomatis dari progresi (skor kecocokan diatonik semua kunci).
- Akor pinjaman modal & dominan sekunder diberi label fungsi khusus (V/V).
- Gitar: diagram fingering akor dan capo transposer.
- Mode tantangan: tebak progresi lagu dari bunyinya.
