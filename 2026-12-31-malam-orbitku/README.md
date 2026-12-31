# OrbitKu — Lab Mekanika Orbital

Simulator orbit interaktif untuk memahami dan merancang orbit satelit: atur elemen Kepler, lihat wahana bergerak mengikuti hukum Kepler (cepat di periapsis, lambat di apoapsis), hitung biaya transfer ke orbit lain, lalu cek berapa propelan yang dibutuhkan.

## Masalah yang diselesaikan

Angka-angka orbit sulit dibayangkan dari rumus saja: kenapa naik ke GEO butuh Δv ~3,9 km/s padahal sudah di orbit? Kenapa mengubah bidang orbit 28,5° di LEO lebih mahal daripada transfernya? Kenapa satelit pengamat Bumi miring 98,6°? OrbitKu menjawabnya dengan visualisasi hidup + perhitungan yang sama dengan yang dipakai perancang misi tahap awal (model dua-benda + koreksi J2), tanpa perlu software astrodinamika berat.

## Fitur

- **Visualisasi orbit animasi** (canvas): wahana terpropagasi lewat persamaan Kepler sungguhan (solver Newton), lengkap dengan jejak lintasan, penanda periapsis/apoapsis, dan kecepatan + ketinggian sesaat.
- **Empat benda pusat**: Bumi, Bulan, Mars, Venus (μ, jari-jari, J2 masing-masing).
- **Kontrol elemen orbit**: ketinggian periapsis, eksentrisitas, argumen periapsis ω, inklinasi i — semua statistik berubah langsung.
- **Preset nyata**: ISS, Starlink, sun-sync 800 km, GPS, GEO, Molniya, transfer GTO.
- **Analitik orbit**: periode, kecepatan di peri/apoapsis, energi spesifik, regresi node akibat J2, inklinasi sun-synchronous yang dibutuhkan, fraksi gerhana, klasifikasi LEO/MEO/GEO/HEO, dan peringatan orbit tak layak (periapsis di bawah permukaan / drag).
- **Perencana transfer**: Hohmann (Δv tiap bakar, waktu transfer, sudut fase target yang dibutuhkan, waktu tunggu jendela, periode sinodis), pembanding bi-eliptik, dan biaya plane change.
- **Persamaan roket**: dari Δv transfer + Isp + massa kering → rasio massa dan propelan yang dibutuhkan.
- **Grafik pindai Δv** terhadap ketinggian tujuan (skala log), dengan penanda target saat ini.
- **Skenario tersimpan** di `localStorage` (simpan/muat/hapus) dan **ekspor JSON/CSV**.

## Cara menjalankan

Tidak perlu build atau API key. Buka `index.html` di browser, atau sajikan folder ini:

```bash
npx serve .
# atau
python3 -m http.server 8000
```

## Cara menjalankan test

Logika inti (`js/orbit.js`) murni tanpa DOM dan diuji dengan test runner bawaan Node:

```bash
node --test tests/orbit.test.js
```

Test memverifikasi antara lain: residual persamaan Kepler untuk e sampai 0,99; periode ISS ≈ 92,4 menit dan GEO = satu hari sideris; kekekalan momentum sudut; Δv Hohmann LEO→GEO ≈ 3,86 km/s dan waktu transfer ≈ 5,28 jam; sudut fase yang benar-benar mempertemukan wahana dan target; regresi node ISS ≈ −5°/hari dan inklinasi sun-sync 800 km ≈ 98,6°; bi-eliptik mengalahkan Hohmann pada rasio jari-jari besar; serta persamaan roket bolak-balik.

## Struktur folder

```
index.html          halaman utama
css/style.css       tema antariksa gelap, layout responsif
js/orbit.js         inti mekanika orbital (murni, teruji)
js/app.js           UI: canvas animasi, panel, skenario, ekspor
tests/orbit.test.js unit test logika inti (node --test)
package.json        skrip test
```

## Catatan model

Gravitasi dua-benda (titik massa) untuk lintasan, koreksi J2 sekuler hanya untuk regresi node. Drag atmosfer, gravitasi benda ketiga, dan tekanan radiasi tidak dimodelkan — angka cocok untuk belajar dan perkiraan awal, bukan navigasi sungguhan.

## Ide pengembangan lanjutan

- Propagasi SGP4 dengan TLE satelit nyata dan peta jejak tanah (ground track).
- Transfer Lambert untuk rendezvous dua titik sembarang, bukan hanya lingkaran koplanar.
- Porkchop plot antarplanet (Bumi–Mars) dengan jendela peluncuran.
- Model drag + prediksi umur orbit (orbital lifetime) untuk LEO rendah.
- Visualisasi 3D bidang orbit (inklinasi & RAAN) dengan WebGL.
