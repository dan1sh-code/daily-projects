# DapurKu 🍳 — Perencana Menu & Daftar Belanja Cerdas

Masak di rumah sering gagal bukan karena resepnya, tapi karena belanjanya:
bahan yang sama dibeli berkali-kali dalam satuan berbeda, stok di rumah
terlupa, dan anggaran mingguan jebol tanpa terasa. **DapurKu** menyelesaikan
itu: susun menu seminggu, dan daftar belanja teragregasi otomatis —
bahan digabung lintas resep, satuan dikonversi (g↔kg, ml↔l, sdm/sdt→ml),
dikurangi stok dapur, lengkap dengan estimasi biaya dan nutrisi.

Sepenuhnya offline, tanpa API key, tanpa build step. Data tersimpan di
`localStorage` browser.

## Fitur

- **📖 Koleksi resep** — 10 resep Indonesia siap pakai; CRUD resep sendiri
  (bahan ditulis bebas per baris, mis. `200 g ayam fillet`, `2 butir telur`),
  pencarian multi-kata (nama/bahan/tag), filter tag, waktu masak, favorit.
  Tiap resep menampilkan kkal, protein, dan biaya per porsi.
- **🗓️ Rencana mingguan** — grid Senin–Minggu, porsi per masakan bisa diubah
  (bahan & biaya ikut terskala), ringkasan biaya/kalori/protein/waktu dan
  sisa anggaran. Tombol **Susun otomatis** memilih menu 7 hari dengan
  algoritma greedy yang mengutamakan variasi tag, favorit, dan hemat,
  sambil menghormati anggaran serta batas waktu masak.
- **🛒 Daftar belanja teragregasi** — bahan sama dari resep berbeda digabung
  dalam satuan dasar, lalu dikurangi **stok dapur (pantry)** yang kamu catat;
  bahan yang tercukupi stok ditandai dan biayanya dinolkan proporsional.
  Bisa dicentang saat belanja, disalin sebagai teks (buat dikirim ke
  WhatsApp), diunduh CSV, atau dicetak.
- **📊 Analitik** — grafik biaya dan kalori per hari, komposisi tag menu,
  biaya per porsi, total protein dan waktu masak seminggu.
- **Ekspor/impor JSON** untuk backup atau pindah perangkat, dengan validasi
  file dan resep.

## Menjalankan

Buka `index.html` langsung di browser, atau sajikan folder ini:

```bash
npx serve .        # lalu buka http://localhost:3000
# atau
python3 -m http.server 8080
```

## Menjalankan test

Logika inti (`js/core.js`) adalah fungsi murni yang diuji dengan test
runner bawaan Node (tanpa dependensi):

```bash
npm test           # node --test tests/core.test.js — 16 test
```

Test mencakup konversi & format satuan, parser baris bahan, validasi resep,
skala porsi, agregasi belanja lintas resep dan lintas satuan, pengurangan
stok dapur, ringkasan rencana, pencarian/filter, penyusun menu otomatis
(variasi, larangan tag, anggaran ketat), ekspor CSV/teks, dan roundtrip
ekspor-impor JSON.

## Struktur

```
index.html        # struktur 4 tab: Resep, Rencana, Belanja, Analitik
css/styles.css    # tema hangat, responsif, ramah cetak
js/core.js        # logika inti murni (satuan, agregasi, nutrisi, saran menu)
js/data.js        # 10 resep contoh + stok awal
js/app.js         # UI, state localStorage, CRUD, grafik
tests/core.test.js# 16 unit test (node:test)
```

## Catatan & ide pengembangan

- Estimasi kalori, protein, dan harga per bahan adalah perkiraan untuk
  perencanaan, bukan data gizi/harga resmi.
- Ide lanjutan: harga bahan yang bisa diedit per daerah, mode "masak dari
  stok yang ada", daftar belanja dikelompokkan per lorong supermarket,
  target kalori harian dengan peringatan, dan sinkronisasi antarperangkat.
