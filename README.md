# Daily Projects 🚀

Two small projects a day — built and uploaded every day at **07.00** and **19.00 WIB**.

Each project lives in its own dated folder (`YYYY-MM-DD-pagi-<slug>` /
`YYYY-MM-DD-malam-<slug>`) with working code and a README explaining how to run it.
Themes rotate: web mini-apps, Python tools, small games, PHP utilities,
C++ programs, IoT simulations, and more.

## Projects

<!-- newest first; one line per project: - [YYYY-MM-DD pagi/malam — Title](folder) — one-line description -->
- [2026-12-19 malam — QueryLab](2026-12-19-malam-querylab) — Playground SQL mini offline dengan parser & mesin SQL sendiri (tokenizer → parser recursive-descent → eksekutor): SELECT/DISTINCT, JOIN & LEFT JOIN, WHERE LIKE/IN/BETWEEN/IS NULL, GROUP BY/HAVING + agregat, fungsi skalar, INSERT/UPDATE/DELETE/CREATE/DROP, semantik NULL yang benar, database contoh kampus + rencana eksekusi, 8 contoh query, 6 tantangan berpenilaian otomatis, grafik batang hasil, impor CSV jadi tabel (inferensi tipe), ekspor CSV/JSON, riwayat & query tersimpan di localStorage, 24 unit test
- [2026-12-19 pagi — JadwalKu](2026-12-19-pagi-jadwalku) — Penyusun jadwal kuliah anti-bentrok offline: solver backtracking fail-first memeriksa semua kombinasi kelas (4.212 kombinasi valid di data contoh), skor preferensi transparan (batas SKS, jeda, hari kuliah, hari dikosongkan) + rincian alasan, penjelasan pasangan wajib yang selalu bentrok, CRUD mata kuliah multi-kelas/multi-pertemuan, grid mingguan + penanda jeda + beban per hari, impor/ekspor JSON/CSV, 16 unit test
- [2026-12-18 malam — RuteKu](2026-12-18-malam-ruteku) — Optimizer rute kurir offline: multi-start nearest-neighbor + 2-opt + or-opt dibandingkan optimal eksak brute-force (n≤9), peta rute canvas, jadwal tiba per titik dengan jendela waktu & peringatan telat, estimasi BBM/CO₂, CRUD titik + cari/filter, impor/ekspor CSV/JSON, 18 unit test
- [2026-12-18 pagi — StokKu](2026-12-18-pagi-stokku) — Manajemen inventaris UMKM offline: stok diturunkan dari lapisan FIFO (HPP & nilai persediaan selalu konsisten), transaksi masuk/keluar/opname, klasifikasi ABC Pareto, peringatan menipis/habis, rekomendasi pesan ulang + EOQ, deteksi stok mati & margin tipis, grafik nilai per kategori, impor/ekspor CSV/JSON, 17 unit test
- [2026-12-17 malam — NilaiKu](2026-12-17-malam-nilaiku) — Gradebook & simulator target nilai offline: CRUD mata kuliah per komponen berbobot (validasi total 100%), solver "butuh berapa di komponen sisa/UAS buat target huruf" + status terkunci/tidak terjangkau, IP/IPK berbobot SKS & predikat cum laude, tren semester + distribusi huruf SVG, insight berisiko, impor/ekspor CSV/JSON, 16 unit test
- [2026-12-17 pagi — DapurKu](2026-12-17-pagi-dapurku) — Perencana menu mingguan & daftar belanja cerdas offline: CRUD resep + cari/filter, susun menu otomatis sadar anggaran & variasi, agregasi bahan lintas resep dengan konversi satuan (g/kg, ml/l, sdm/sdt) dikurangi stok dapur, estimasi biaya/kalori/protein, analitik per hari, ekspor-impor JSON/CSV, 16 unit test
- [2026-12-16 malam — GitPulse](2026-12-16-malam-gitpulse) — Analyzer profil GitHub publik tanpa API key: skor kesehatan repo & profil (grade A–E), bahasa dominan berbobot, aktivitas push 12 bulan, insight portofolio, banding dua akun, ekspor/impor snapshot JSON + CSV, fallback data contoh offline, 18 unit test
- [2026-12-16 pagi — AlurKu](2026-12-16-pagi-alurku) — Kanban drag-and-drop offline dengan batas WIP yang ditegakkan, dependensi antar kartu + deteksi siklus, skor prioritas backlog, analitik cycle/lead time, throughput 14 hari & ramalan penyelesaian, impor/ekspor JSON/CSV, 22 unit test
- [2026-12-15 malam — Leksika](2026-12-15-malam-leksika) — Belajar kosakata Inggris dengan spaced repetition SM-2 offline: flashcard + batas kartu baru, dasbor ramalan review & streak, kuis pilihan ganda/ketik toleran typo, CRUD deck + impor/ekspor JSON/CSV, 21 unit test
- [2026-12-15 pagi — SubnetLab](2026-12-15-pagi-subnetlab) — Visualizer subnet IPv4 & perencana VLSM offline: kalkulator CIDR + visualisasi bit, pecah subnet, alokasi VLSM CRUD + sisa ruang bebas, kuis subnetting 3 level, ekspor CSV, 28 unit test
- [2026-12-14 malam — LogLens](2026-12-14-malam-loglens) — Analyzer log server Python offline: parser Apache/Nginx/JSON + .gz, deteksi brute-force/scanner/SQLi, skor risiko, laporan HTML/JSON/CSV, generator log contoh, 31 unit test
- [2026-12-14 pagi — PathLab](2026-12-14-pagi-pathlab) — Visualizer pathfinding interaktif: editor grid dinding & medan berat, animasi A*/Dijkstra/BFS/Greedy, tabel perbandingan algoritma, labirin otomatis, skenario localStorage + share link, 16 unit test
- [2026-12-13 malam — PatunganKu](2026-12-13-malam-patunganku) — Split-bill multi-grup: bagi rata/berbobot/nominal persis, penyelesaian utang transfer minimal, grafik kategori, ekspor CSV/JSON, 15 unit test
- [2026-12-13 bonus — ArusKas](2026-12-13-bonus-aruskas) — Dashboard keuangan pribadi: CRUD transaksi, grafik arus kas canvas, anggaran per kategori, insight otomatis, impor/ekspor CSV, unit test
- [2026-12-13 pagi — Generator Kata Sandi Aman](2026-12-13-pagi-generator-kata-sandi-aman) — Tool CLI Python buat kata sandi acak kriptografis, frasa sandi Bahasa Indonesia, dan cek kekuatan kata sandi
- [2026-12-12 malam — Pomodoro Fokus](2026-12-12-malam-pomodoro-fokus) — Timer Pomodoro satu file HTML dengan siklus otomatis, daftar tugas, dan statistik harian
