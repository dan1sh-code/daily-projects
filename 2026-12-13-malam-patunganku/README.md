# 🧾 PatunganKu — Bagi Biaya & Selesaikan Utang Tanpa Drama

Aplikasi web patungan (split-bill) untuk liburan bareng, kos, arisan, atau makan
bareng: catat siapa nalangin apa, bagi biayanya dengan adil, lalu selesaikan
utang dengan **transfer seminimal mungkin** — bukan tiap orang transfer ke tiap
orang.

## Masalah yang diselesaikan

Setelah trip bareng biasanya muncul drama klasik: "kemarin aku yang bayar hotel,
kamu yang bayar bensin, dia yang bayar makan…" dan akhirnya semua orang
transfer ke semua orang, atau ada yang diam-diam rugi karena pembulatan.
PatunganKu menghitung saldo bersih tiap orang lalu menyederhanakan jaringan
utang jadi daftar transfer terpendek (algoritma greedy kreditur–debitur
terbesar, maksimal `n-1` transfer untuk `n` orang), dengan pembagian rupiah
bulat yang jumlahnya selalu tepat sama dengan total (metode largest-remainder,
tidak ada selisih pecahan).

## Fitur

- **Multi-grup** — pisahkan "Liburan Jogja", "Kos Blok C", dll.; tiap grup punya
  anggota & pengeluaran sendiri.
- **Tiga cara bagi**: rata, **berbobot** (mis. yang pesan dobel bobot 2), dan
  **nominal persis** per orang (divalidasi harus sama dengan total), lengkap
  dengan pratinjau jatah tiap orang sebelum disimpan.
- **Saldo per orang** (nalangin vs jatah vs bersih) dengan bar visual.
- **Rencana penyelesaian** transfer minimal + tandai "sudah transfer" +
  tombol salin teks siap tempel ke grup WhatsApp.
- **Tautan berbagi grup** — satu grup di-encode ke URL (`#share=...`),
  teman yang membuka tautannya langsung melihat grup itu sebagai grup baru
  di browsernya, tanpa akun dan tanpa server.
- **Grafik donat** pengeluaran per kategori (canvas, tanpa library) dan
  insight otomatis (kategori terbesar, siapa paling sering nalangin, dst.).
- **CRUD penuh**: tambah/edit/hapus pengeluaran, cari judul, filter kategori
  & pembayar; anggota yang terlibat pengeluaran dilindungi dari penghapusan.
- **Ekspor CSV** (rekap + jatah per peserta), **ekspor/impor JSON** untuk
  cadangan, data contoh sekali klik.
- Data tersimpan di **localStorage** browser — gratis, tanpa server, tanpa
  API key, dan tidak ada data yang dikirim ke mana pun.
- Tampilan responsif, keadaan kosong ditangani, format Rupiah `Rp1.250.000`.

## Cara menjalankan

Buka `index.html` di browser. Selesai — tidak perlu instalasi atau server.
(Atau sajikan folder ini dengan server statis apa pun, mis. `npx serve .`.)

## Cara menjalankan test

Logika inti (`assets/split.js`) murni tanpa DOM dan diuji dengan test runner
bawaan Node.js:

```bash
node --test "tests/*.test.js"
```

17 test mencakup: tautan berbagi (roundtrip unicode + penolakan tautan rusak), pembagian rata/berbobot dengan sisa pembulatan, validasi
nominal persis, saldo, penyederhanaan utang (termasuk rantai melingkar yang
impas dan jaminan saldo nol setelah semua transfer), ringkasan kategori,
filter, ekspor CSV, dan teks penyelesaian.

## Struktur folder

```
2026-12-13-malam-patunganku/
├── index.html          # struktur halaman
├── assets/
│   ├── styles.css      # tampilan (responsif, tanpa framework)
│   ├── split.js        # logika inti murni: bagi biaya, saldo, penyelesaian utang
│   └── app.js          # UI: render, form, localStorage, grafik canvas
├── tests/
│   └── split.test.js   # unit test logika inti (node --test)
└── README.md
```

## Ide pengembangan lanjutan

- Multi-mata-uang dengan kurs manual untuk trip luar negeri.
- Foto struk + OCR nominal, pengingat otomatis untuk yang belum transfer.
- Mode "tandai lunas sebagian" untuk cicilan penyelesaian.
