# OtomataKu — Lab Regex & Automata

OtomataKu adalah lab interaktif teori automata yang berjalan sepenuhnya di
browser. Tulis sebuah regex, lalu lihat bagaimana regex itu diubah menjadi
**epsilon-NFA** (konstruksi Thompson), **DFA** (subset construction), dan
**DFA minimal** (partition refinement). Kamu bisa mensimulasikan string
langkah demi langkah di atas grafnya, menganalisis bahasanya, dan memeriksa
apakah dua regex menerima bahasa yang sama — lengkap dengan string pembeda
terpendek bila tidak.

## Masalah yang diselesaikan

Di kuliah teori bahasa & automata, mengubah regex menjadi NFA/DFA dan
meminimalkannya biasanya dikerjakan manual di kertas: rawan salah, sulit
memverifikasi, dan tidak ada umpan balik apakah dua regex benar-benar
ekuivalen. OtomataKu mengotomatiskan seluruh rantai konstruksi itu dan
membuatnya bisa dieksplorasi: setiap tahap digambar sebagai graf SVG,
simulasi menyorot state aktif, dan klaim ekuivalensi dibuktikan (atau
disangkal dengan contoh penyangkal terpendek) oleh product BFS.

## Fitur

- **Parser regex recursive-descent** dengan pesan error Bahasa Indonesia yang
  menunjukkan posisi karakter bermasalah.
- **Konstruksi Thompson** menjadi ε-NFA dengan tepat satu accept state.
- **Subset construction** menjadi DFA (hanya state terjangkau), dengan opsi
  menampilkan dead state (DFA lengkap/complete).
- **Minimisasi DFA** dengan partition refinement; sink non-accepting dibuang
  dari tampilan bila aman.
- **Graf SVG** untuk ketiga representasi (tab): layout berlapis BFS, panah
  start, accept state lingkaran ganda, self-loop, label transisi digabung dan
  dikompresi menjadi range (mis. `a-c`), serta zoom in/out/reset.
- **Simulasi langkah demi langkah** (putar/jeda, langkah, ulangi) yang
  menyorot state aktif di graf, menampilkan trace per langkah, dan memberi
  verdict diterima/ditolak. Berlaku di tab NFA (subset state aktif), DFA, dan
  DFA minimal.
- **Analisis bahasa**: alfabet, jumlah state/transisi NFA vs DFA vs minimal,
  menerima string kosong?, bahasa kosong?, string diterima terpendek (BFS),
  dan enumerasi string diterima sampai panjang tertentu (dibatasi 100 hasil).
- **Cek ekuivalensi dua regex** via product BFS pada DFA lengkap: menghasilkan
  string pembeda terpendek beserta regex mana yang menerimanya, atau
  menyatakan keduanya ekuivalen.
- **Preset contoh**: berakhiran `abb`, identifier, biner habis dibagi 3,
  email sederhana, bilangan desimal, kata sandi mini.
- **Suite uji**: tambah/edit/hapus kasus (string + ekspektasi terima/tolak),
  jalankan semua dengan ringkasan lulus/gagal, tersimpan di `localStorage`.
- **Mesin tersimpan**: simpan/muat/hapus pola bernama di `localStorage`.
- **Ekspor/impor JSON** untuk suite uji + mesin tersimpan + regex aktif.
- Keadaan kosong dan error ditangani rapi; tampilan responsif untuk ponsel.
- Tanpa dependensi eksternal, tanpa API key, tanpa CDN.

## Sintaks regex yang didukung

| Sintaks | Arti |
| --- | --- |
| `a` | literal `a` |
| `ab` | konkatenasi |
| `a\|b` | alternasi |
| `(ab)` | grup (grup non-capturing `(?:ab)` juga diterima) |
| `a*` `a+` `a?` | nol/lebih, satu/lebih, nol/satu |
| `a{3}` `a{2,}` `a{2,5}` | pengulangan terbatas (maksimum 20) |
| `[abc]` `[a-z]` | kelas karakter dan rentang |
| `[^a-z]` | negasi kelas, dihitung atas semesta `a-z`, `0-9`, `_` |
| `\d` `\w` `\s` | digit, huruf/digit/underscore, spasi |
| `\.` `\*` `\\` dll. | escape literal |
| `.` | satu karakter dari `a-z` atau `0-9` |
| `^...$` | jangkar di awal/akhir ditoleransi (diabaikan) |
| *(kosong)* | hanya menerima string kosong |

Catatan: karena negasi kelas dan titik dibatasi pada semesta di atas, alfabet
selalu berhingga dan eksplisit — inilah yang membuat DFA, minimisasi, dan cek
ekuivalensi selalu dapat diputuskan secara eksak.

## Cara menjalankan

Karena memakai ES module, sajikan folder ini lewat server statis lokal:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

atau `npm start` (perintah yang sama). Membuka `index.html` langsung dari
file (`file://`) dapat diblokir browser karena aturan CORS untuk ES module,
jadi cara server lokal di atas yang disarankan.

## Cara menjalankan test

Membutuhkan Node.js 18+ (tanpa dependensi yang perlu diinstal):

```bash
npm test
# atau langsung:
node --test
```

Test memakai `node:test` + `node:assert` dan mencakup parser (precedence,
kelas, `{m,n}`, error berposisi), konstruksi Thompson dan simulasi NFA,
kebenaran DFA hasil subset terhadap NFA pada ribuan string enumerasi,
minimisasi (termasuk `(a|b)*abb` → DFA minimal tepat 4 state dan biner
habis dibagi 3 → 3 state), ekuivalensi beserta string pembeda, string
terpendek, enumerasi, dan epsilon closure.

## Struktur folder

```
2026-12-27-malam-otomataku/
├── index.html              # halaman utama (UI Bahasa Indonesia)
├── css/
│   └── style.css           # tampilan, layout responsif, gaya graf SVG
├── js/
│   ├── regex.js            # parser recursive-descent + AST (ES module)
│   ├── automata.js         # Thompson, subset, minimisasi, simulasi,
│   │                       # analisis, ekuivalensi (tanpa DOM)
│   ├── graph.js            # layout berlapis BFS + render SVG
│   └── app.js              # pengkabelan UI, localStorage, ekspor/impor
├── tests/
│   └── automata.test.js    # unit test node:test untuk regex.js & automata.js
├── package.json            # {"type": "module", scripts: test/start}
└── README.md
```

Logika inti (`regex.js`, `automata.js`) sengaja dipisah dari DOM supaya bisa
diuji langsung di Node dan dipakai ulang di luar UI.

## Ide pengembangan lanjutan

- Konversi balik DFA → regex (state elimination) dan menampilkan langkahnya.
- Mode langkah demi langkah untuk subset construction dan partition
  refinement (animasi penggabungan state ekuivalen).
- Ekspor graf sebagai PNG/SVG dan tabel transisi sebagai CSV/Markdown.
- Dukungan backreference terlarang secara eksplisit dengan penjelasan mengapa
  bahasa non-reguler tidak bisa direpresentasikan DFA.
- Tantangan belajar: tebak apakah string diterima, atau lengkapi DFA yang
  sebagian state-nya disembunyikan.
- Perbandingan visual dua DFA berdampingan dengan sorotan pasangan state
  product saat mencari string pembeda.
