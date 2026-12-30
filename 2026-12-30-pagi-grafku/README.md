# GrafKu 🕸️ — Lab Teori Graf & Optimasi Jaringan

Editor graf interaktif yang berjalan **100% offline tanpa dependensi**: gambar
grafnya di kanvas SVG, jalankan algoritmanya, dan lihat langkah demi langkah
penjelasannya dalam Bahasa Indonesia — simpul/sisi yang terlibat disorot
langsung di kanvas.

## Masalah yang diselesaikan

Algoritma graf biasanya diajarkan sebagai pseudocode kering, padahal pertanyaan
nyata di baliknya sangat praktis: rute termurah antar kota, kabel termurah yang
menghubungkan semua titik, urutan mengerjakan tugas berprasyarat, kapasitas
maksimum jaringan pipa, titik mana yang kalau mati memutus jaringan, dan berapa
slot waktu ujian yang dibutuhkan. GrafKu membuat semua itu bisa dicoba langsung
pada graf buatan sendiri, bukan cuma contoh di buku.

## Fitur

- **Editor SVG**: tambah simpul (klik), tambah sisi (klik dua simpul), seret
  untuk memindah, hapus, edit label & bobot, toggle berarah/tak-berarah,
  susun melingkar otomatis.
- **15 algoritma** dengan langkah penjelasan + sorotan visual:
  - Jalur terpendek: Dijkstra (binary heap), Bellman–Ford (bobot negatif +
    deteksi siklus negatif beserta saksinya), Floyd–Warshall (matriks semua
    pasangan, diameter, rekonstruksi jalur).
  - Penelusuran: BFS & DFS dengan urutan kunjungan dan simpul tak terjangkau.
  - Pohon rentang minimum: Kruskal (union-find) & Prim, termasuk peringatan
    hutan rentang saat graf terputus.
  - Berarah: urutan topologis Kahn (deteksi siklus), SCC Kosaraju,
    aliran maksimum Edmonds–Karp lengkap dengan potongan minimum
    (teorema max-flow min-cut) dan aliran per sisi.
  - Struktur: cek bipartit (saksi konflik siklus ganjil), artikulasi &
    jembatan Tarjan lowlink, lintasan/sirkuit Euler Hierholzer,
    pewarnaan Welsh–Powell, betweenness centrality Brandes.
- **6 preset siap coba**: jaringan kota Lampung, dependensi tugas kuliah,
  jaringan pipa air (aliran maksimum 23), jaringan pertemanan, rute dengan
  diskon (Bellman–Ford), jadwal ujian (pewarnaan).
- **Statistik & insight otomatis**: derajat, kepadatan, komponen, simpul
  terisolasi, hub terhubung, titik rawan putus, status DAG/bipartit/pohon,
  tabel derajat, matriks ketetanggaan.
- **Koleksi graf** di `localStorage`: simpan, cari, muat, duplikat, hapus;
  graf aktif tersimpan otomatis.
- **Impor/ekspor**: JSON (tervalidasi), CSV daftar sisi, dan editor teks
  daftar sisi (`A B 5` / `A -> B : 5`, desimal koma diterima).

## Cara menjalankan

Buka `index.html` di peramban — selesai. Tidak perlu server, tidak perlu
internet, tidak ada API key.

## Cara menjalankan test

```bash
npm test        # atau: node --test
```

23 unit test mencakup: validasi graf, konsistensi Dijkstra vs Floyd–Warshall,
siklus negatif, kesepakatan Kruskal vs Prim di semua preset, urutan topologis
menghormati prasyarat, SCC, aliran maksimum = min-cut + kekekalan aliran,
artikulasi/jembatan diverifikasi brute-force cabut-satu, Euler, pewarnaan
sah (termasuk K4 = 4 warna), betweenness bintang, parser daftar sisi, dan
roundtrip ekspor–impor.

## Struktur folder

```
2026-12-30-pagi-grafku/
├── index.html          # kerangka UI
├── css/style.css       # tampilan (tema gelap, responsif)
├── js/graf.js          # inti murni: model, validasi, 15 algoritma, preset
├── js/app.js           # UI: editor SVG, panel algoritma, koleksi, impor/ekspor
├── tests/grafku.test.js
└── package.json
```

`js/graf.js` tidak menyentuh DOM sama sekali sehingga bisa dipakai ulang dari
Node maupun peramban.

## Ide pengembangan lanjutan

- Animasi langkah demi langkah (play/pause) untuk tiap algoritma.
- Algoritma tambahan: A* dengan heuristik posisi, pencocokan bipartit
  (Hopcroft–Karp), klik maksimum Bron–Kerbosch, PageRank.
- Tata letak force-directed otomatis dan ekspor PNG/SVG kanvas.
- Berbagi graf lewat URL terkompresi.
