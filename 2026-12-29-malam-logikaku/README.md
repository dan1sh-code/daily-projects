# LogikaKu — Lab Logika Proposisional & Minimisasi Boolean

Aplikasi web offline (tanpa dependensi, tanpa API key) untuk belajar dan
memeriksa logika proposisional sekaligus menyederhanakan fungsi Boolean
seperti di mata kuliah logika/matematika diskret dan sistem digital.

## Masalah yang diselesaikan

Mengerjakan tabel kebenaran, membuktikan ekuivalensi dua rumus, dan
meminimalkan fungsi Boolean dengan peta Karnaugh/Quine–McCluskey secara
manual itu lambat dan rawan salah — apalagi memeriksa apakah penyederhanaan
kita benar-benar ekuivalen. LogikaKu mengerjakan semuanya dari rumus yang
diketik bebas, menunjukkan langkah antara (kolom sub-rumus, prime implicant,
grup Karnaugh), dan memberi contoh pembeda kalau dua rumus tidak ekuivalen.

## Fitur

- **Parser rumus recursive-descent** dengan precedence yang benar
  (`¬` > `∧` > `⊕` > `∨` > `→` asosiatif kanan > `↔`), menerima simbol
  ASCII (`! & | ^ -> <->`), unicode (`¬ ∧ ∨ ⊕ → ↔`), dan kata Bahasa
  Indonesia (`dan`, `atau`, `tidak`). Error dilaporkan dengan posisi karakter.
- **Tabel kebenaran lengkap** dengan kolom untuk setiap sub-rumus unik,
  baris yang memenuhi ditandai; bisa disalin sebagai Markdown atau diunduh CSV.
- **Klasifikasi** tautologi / kontradiksi / kontingen + contoh penugasan
  yang memenuhi.
- **Bentuk normal**: NNF (negasi didorong ke daun), DNF & CNF kanonik,
  daftar minterm Σm dan maxterm ΠM.
- **Minimisasi Quine–McCluskey dari nol**: prime implicant, implicant
  esensial, dan cover eksak branch-and-bound (meminimalkan jumlah suku lalu
  literal, setara metode Petrick), termasuk dukungan don't-care di level
  modul. Hasil SOP dan POS minimal + perkiraan jumlah gerbang.
- **Peta Karnaugh 2–4 variabel** urutan Gray dengan grup hasil minimisasi
  diwarnai per suku.
- **Rangkaian gerbang SVG** untuk SOP minimal (NOT → AND per suku → OR → F).
- **Cek ekuivalensi** dua rumus: kalau tidak ekuivalen, ditampilkan contoh
  pembeda konkret dan apakah implikasi satu arah tetap berlaku.
- **Koleksi rumus** di `localStorage`: simpan, cari, muat, hapus,
  ekspor/impor JSON tervalidasi. 8 preset (modus ponens, De Morgan,
  mayoritas, full-adder carry, konsensus, …).

## Cara menjalankan

Buka `index.html` di browser (klik dua kali cukup), atau:

```bash
npx serve .   # opsional, kalau ingin lewat http://localhost
```

## Cara menjalankan test

```bash
node --test
```

20 unit test (`node:test`, tanpa dependensi) mencakup precedence &
asosiatif kanan implikasi, error berposisi, klasifikasi, ekuivalensi +
contoh pembeda, DNF/CNF kanonik, NNF, minimisasi QMC (distributif,
konsensus, mayoritas, don't-care, konstanta, contoh buku teks
Σm(0,1,2,5,6,7,8,9,10,14)), verifikasi acak deterministik 60 fungsi
4 variabel bahwa hasil minimisasi selalu ekuivalen, dan peta Karnaugh.

## Struktur folder

```
index.html          halaman utama
css/style.css       tema gelap responsif
js/logic.js         tokenizer + parser + evaluasi + tabel kebenaran + NNF
js/minimize.js      Quine–McCluskey, cover eksak, POS, Karnaugh
js/app.js           UI: render tabel/Karnaugh/rangkaian, koleksi localStorage
tests/logikaku.test.js
package.json        script test
```

Modul `js/logic.js` dan `js/minimize.js` ditulis UMD sederhana sehingga
dipakai bersama oleh browser dan Node (untuk test).

## Ide pengembangan lanjutan

- Input don't-care dari UI dan fungsi multi-output (minimisasi bersama).
- Pembuktian deduksi alami / resolusi langkah demi langkah.
- Solver SAT DPLL dengan trace unit propagation untuk rumus besar.
- Ekspor rangkaian ke Verilog/VHDL.
- Peta Karnaugh 5 variabel.
