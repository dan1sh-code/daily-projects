# 💧 FluidaKu — Lab Mekanika Fluida & Aliran Pipa

Kenapa air di lantai tiga lemah? Berapa besar pipa dan pompa yang cukup — dan
kapan pompa mulai kavitasi? FluidaKu menjawabnya dari persamaan aslinya, bukan
kalkulator asal: faktor gesek **Colebrook diselesaikan iteratif**, kurva Moody
digambar dari persamaan yang sama, titik operasi pompa adalah perpotongan kurva
pompa dengan kurva sistem sungguhan, dan saluran terbuka memakai Manning dengan
solver kedalaman normal.

Tanpa dependensi, tanpa API key, jalan offline. Buka `index.html` langsung,
atau jalankan server statis:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

## Fitur

### 1 · Aliran pipa & rugi head
- 7 fluida (air dengan sifat dari suhu 0–100°C: densitas, viskositas Vogel,
  tekanan uap Antoine; air laut, oli, gliserin, bensin, air raksa, udara).
- 8 bahan pipa dengan kekasaran absolut ε buku teks, 12 jenis fitting dengan
  koefisien rugi minor K dan jumlahnya.
- Darcy–Weisbach + Colebrook iteratif (konvergen 1e-13); Haaland dan
  Swamee–Jain ditampilkan sebagai pembanding, bukan pengganti.
- Rezim laminar/transisi/turbulen, animasi partikel dengan profil kecepatan
  parabolik (laminar) vs rata bergetar (turbulen), rincian head per komponen,
  penurunan tekanan, daya terbuang, tegangan geser dinding, panjang masuk.
- Peringatan praktis: zona transisi, kecepatan > 3 m/s (water hammer),
  pipa kebesaran, aliran belum berkembang penuh.
- 5 preset: keran rumah ½″, tandon lantai 3, pipa proses baja 4″,
  oli kental laminar, duct udara.

### 2 · Diagram Moody & sapuan diameter
- Kurva f(Re) log-log untuk 9 kekasaran relatif, zona transisi disorot,
  titik operasi pipa kamu ditandai; garis ε/D terdekat ditebalkan.
- Sapuan diameter: rugi head runtuh kira-kira sebanding 1/D⁵ — tabel
  0,6×–1,6× diameter sekarang dengan kecepatan dan daya terbuang.

### 3 · Pompa: titik operasi & kavitasi
- Kurva pompa H = H₀ − aQ² vs kurva sistem yang dihitung ulang dari pipa
  Bagian 1 di setiap debit (f berubah mengikuti Re, bukan parabola tebakan).
- Titik operasi, daya hidrolik, daya poros dari efisiensi.
- NPSH tersedia dari tekanan uap pada suhu fluida dan angkat isap,
  dibandingkan NPSH<sub>r</sub>: status aman / marginal / kavitasi.
- Deteksi pompa yang tidak akan mengalir (H₀ ≤ head statis).

### 4 · Saluran terbuka (Manning)
- Penampang persegi, trapesium, segitiga; 7 permukaan dengan n Manning.
- Debit, kecepatan, jari-jari hidrolik, bilangan Froude dan rezim
  subkritis/kritis/superkritis, gambar penampang berskala.
- Mode terbalik: kedalaman normal untuk debit target (bisection),
  kedalaman kritis persegi.

### 5 · Drag, kecepatan terminal & hidrostatika
- Cd bola korelasi Clift–Gauvin; kecepatan terminal diselesaikan dari
  keseimbangan drag = berat bersih, dibandingkan prediksi Stokes
  (yang meleset puluhan kali di Re besar — ditunjukkan angkanya).
- Gaya hidrostatik pada pelat/pintu air miring + pusat tekanan.
- Manometer U air raksa: beda tekanan dan head setara.

### 6 · Eksperimen tersimpan
- Simpan konfigurasi pipa + pompa ke localStorage, cari, muat kembali, hapus.
- Ekspor/impor JSON (tervalidasi) dan ekspor CSV.

## Menjalankan test

```bash
node --test tests/core.test.js
# atau
npm test
```

26 unit test untuk inti fisika, termasuk: sifat air 20°C vs tabel referensi,
f laminar eksak 64/Re, Colebrook memenuhi persamaan implisitnya sendiri,
nilai buku teks f ≈ 0,0222 (Re=10⁵, ε/D=0,001), zona kasar penuh,
inversi masalah tipe-2 (debit dari head), titik operasi pompa memenuhi kedua
kurva, NPSH air panas memicu kavitasi, kedalaman normal membalik Manning
untuk 3 bentuk penampang, dan keseimbangan drag pada kecepatan terminal.

## Struktur

```
index.html        halaman & semua kontrol
css/styles.css    tema biru laut, layout responsif
js/core.js        inti fisika murni (tanpa DOM) — dipakai browser & Node
js/app.js         UI: render, canvas (pipa/Moody/sapuan/pompa/saluran), eksperimen
tests/core.test.js 26 unit test node:test
package.json      skrip test/start
```

`js/core.js` memakai pola UMD sederhana sehingga file yang sama persis yang
jalan di browser juga yang diuji di Node — tidak ada salinan rumus kedua.

## Catatan & batasan

- Nilai ε dan K adalah nilai tengah buku teks (Munson/White); untuk desain
  sungguhan cek data pabrikan dan kondisi pipa aktual.
- Faktor gesek zona transisi (Re 2.300–4.000) diinterpolasi log — di dunia
  nyata memang tak tentu; UI memperingatkan agar desain menghindari zona ini.
- NPSH<sub>a</sub> di sini belum mengurangkan rugi head pipa isap secara
  terpisah (parameter `suctionLossHead` tersedia di inti).
- Aliran diasumsikan tunak, tak-termampatkan, pipa bundar penuh.

## Ide pengembangan

- Jaringan pipa bercabang (Hardy–Cross / Newton loop).
- Water hammer (persamaan Joukowsky + metode karakteristik).
- Pompa seri/paralel dan kurva efisiensi terhadap debit.
- Aliran saluran tak-seragam: profil muka air metode langkah standar.
