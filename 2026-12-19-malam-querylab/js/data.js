'use strict';
/* QueryLab — database contoh "kampus" + daftar contoh query & tantangan.
   Data sengaja mengandung kasus tepi: mahasiswa tanpa nilai (untuk LEFT JOIN),
   nilai NULL (belum dinilai), dosen tanpa mata kuliah, nama mirip (LIKE). */
(function (root) {
  function sampleDb() {
    return {
      tables: {
        dosen: {
          columns: [
            { name: 'id', type: 'INT' }, { name: 'nama', type: 'TEXT' },
            { name: 'jurusan', type: 'TEXT' },
          ],
          rows: [
            { id: 1, nama: 'Dr. Sari Wulandari', jurusan: 'Informatika' },
            { id: 2, nama: 'Prof. Budi Hartono', jurusan: 'Informatika' },
            { id: 3, nama: 'Dr. Maya Kusuma', jurusan: 'Sistem Informasi' },
            { id: 4, nama: 'Ir. Andi Pratama', jurusan: 'Teknik Elektro' },
            { id: 5, nama: 'Dr. Rina Amelia', jurusan: 'Matematika' },
          ],
        },
        mata_kuliah: {
          columns: [
            { name: 'kode', type: 'TEXT' }, { name: 'nama', type: 'TEXT' },
            { name: 'sks', type: 'INT' }, { name: 'dosen_id', type: 'INT' },
            { name: 'semester', type: 'INT' },
          ],
          rows: [
            { kode: 'IF101', nama: 'Dasar Pemrograman', sks: 3, dosen_id: 1, semester: 1 },
            { kode: 'IF201', nama: 'Struktur Data', sks: 3, dosen_id: 1, semester: 3 },
            { kode: 'IF301', nama: 'Basis Data', sks: 3, dosen_id: 2, semester: 5 },
            { kode: 'IF302', nama: 'Sistem Operasi', sks: 3, dosen_id: 2, semester: 5 },
            { kode: 'SI201', nama: 'Analisis Sistem', sks: 2, dosen_id: 3, semester: 3 },
            { kode: 'SI301', nama: 'Manajemen Proyek TI', sks: 2, dosen_id: 3, semester: 5 },
            { kode: 'EL101', nama: 'Rangkaian Listrik', sks: 3, dosen_id: 4, semester: 1 },
            { kode: 'MT101', nama: 'Kalkulus I', sks: 3, dosen_id: 5, semester: 1 },
          ],
        },
        mahasiswa: {
          columns: [
            { name: 'nim', type: 'TEXT' }, { name: 'nama', type: 'TEXT' },
            { name: 'jurusan', type: 'TEXT' }, { name: 'angkatan', type: 'INT' },
            { name: 'ipk', type: 'REAL' },
          ],
          rows: [
            { nim: '21101', nama: 'Andini Putri', jurusan: 'Informatika', angkatan: 2021, ipk: 3.82 },
            { nim: '21102', nama: 'Bagas Nugraha', jurusan: 'Informatika', angkatan: 2021, ipk: 3.41 },
            { nim: '21103', nama: 'Citra Lestari', jurusan: 'Informatika', angkatan: 2022, ipk: 3.95 },
            { nim: '21104', nama: 'Dimas Prasetyo', jurusan: 'Informatika', angkatan: 2022, ipk: 2.87 },
            { nim: '22101', nama: 'Eka Saputra', jurusan: 'Sistem Informasi', angkatan: 2022, ipk: 3.55 },
            { nim: '22102', nama: 'Fitri Rahmawati', jurusan: 'Sistem Informasi', angkatan: 2021, ipk: 3.67 },
            { nim: '22103', nama: 'Gilang Ramadhan', jurusan: 'Sistem Informasi', angkatan: 2023, ipk: 3.12 },
            { nim: '23101', nama: 'Hana Safitri', jurusan: 'Teknik Elektro', angkatan: 2023, ipk: 3.74 },
            { nim: '23102', nama: 'Ilham Akbar', jurusan: 'Teknik Elektro', angkatan: 2021, ipk: 2.95 },
            { nim: '24101', nama: 'Jihan Aulia', jurusan: 'Matematika', angkatan: 2024, ipk: 3.88 },
            { nim: '24102', nama: 'Krisna Bayu', jurusan: 'Matematika', angkatan: 2024, ipk: null },
            { nim: '24103', nama: 'Laras Wulandari', jurusan: 'Informatika', angkatan: 2024, ipk: 3.6 },
          ],
        },
        nilai: {
          columns: [
            { name: 'nim', type: 'TEXT' }, { name: 'kode_mk', type: 'TEXT' },
            { name: 'nilai', type: 'REAL' },
          ],
          rows: [
            { nim: '21101', kode_mk: 'IF101', nilai: 92 }, { nim: '21101', kode_mk: 'IF201', nilai: 88 },
            { nim: '21101', kode_mk: 'IF301', nilai: 95 }, { nim: '21101', kode_mk: 'MT101', nilai: 85 },
            { nim: '21102', kode_mk: 'IF101', nilai: 78 }, { nim: '21102', kode_mk: 'IF201', nilai: 81 },
            { nim: '21102', kode_mk: 'IF301', nilai: 74 },
            { nim: '21103', kode_mk: 'IF101', nilai: 97 }, { nim: '21103', kode_mk: 'IF201', nilai: 94 },
            { nim: '21103', kode_mk: 'MT101', nilai: 91 },
            { nim: '21104', kode_mk: 'IF101', nilai: 65 }, { nim: '21104', kode_mk: 'IF201', nilai: 58 },
            { nim: '21104', kode_mk: 'IF301', nilai: null },
            { nim: '22101', kode_mk: 'SI201', nilai: 84 }, { nim: '22101', kode_mk: 'SI301', nilai: 89 },
            { nim: '22101', kode_mk: 'IF101', nilai: 80 },
            { nim: '22102', kode_mk: 'SI201', nilai: 90 }, { nim: '22102', kode_mk: 'SI301', nilai: 86 },
            { nim: '22103', kode_mk: 'SI201', nilai: 72 },
            { nim: '23101', kode_mk: 'EL101', nilai: 93 }, { nim: '23101', kode_mk: 'MT101', nilai: 88 },
            { nim: '23102', kode_mk: 'EL101', nilai: 69 }, { nim: '23102', kode_mk: 'MT101', nilai: 61 },
            { nim: '24101', kode_mk: 'MT101', nilai: 96 },
            // 24102 & 24103 sengaja belum punya nilai sama sekali (bahan LEFT JOIN)
          ],
        },
      },
    };
  }

  const EXAMPLES = [
    {
      title: '1 · SELECT dasar + WHERE + ORDER BY',
      desc: 'Mahasiswa Informatika dengan IPK di atas 3,5, urut IPK tertinggi.',
      sql: "SELECT nim, nama, ipk\nFROM mahasiswa\nWHERE jurusan = 'Informatika' AND ipk > 3.5\nORDER BY ipk DESC;",
    },
    {
      title: '2 · JOIN tiga tabel',
      desc: 'Transkrip mini: nama mahasiswa, mata kuliah, dan nilainya.',
      sql: 'SELECT m.nama AS mahasiswa, mk.nama AS mata_kuliah, n.nilai\nFROM nilai n\nJOIN mahasiswa m ON m.nim = n.nim\nJOIN mata_kuliah mk ON mk.kode = n.kode_mk\nORDER BY m.nama, mk.nama;',
    },
    {
      title: '3 · LEFT JOIN — siapa yang belum punya nilai?',
      desc: 'COUNT(n.kode_mk) mengabaikan NULL hasil LEFT JOIN, jadi yang 0 berarti belum ambil apa-apa.',
      sql: 'SELECT m.nama, m.jurusan, COUNT(n.kode_mk) AS jumlah_mk\nFROM mahasiswa m\nLEFT JOIN nilai n ON n.nim = m.nim\nGROUP BY m.nama, m.jurusan\nORDER BY jumlah_mk, m.nama;',
    },
    {
      title: '4 · GROUP BY + HAVING',
      desc: 'Rata-rata nilai per mata kuliah, hanya yang diikuti minimal 3 mahasiswa.',
      sql: 'SELECT mk.nama AS mata_kuliah, COUNT(*) AS peserta,\n       ROUND(AVG(n.nilai), 1) AS rata_rata, MAX(n.nilai) AS tertinggi\nFROM nilai n\nJOIN mata_kuliah mk ON mk.kode = n.kode_mk\nGROUP BY mk.nama\nHAVING COUNT(*) >= 3\nORDER BY rata_rata DESC;',
    },
    {
      title: '5 · Beban mengajar dosen',
      desc: 'Total SKS dan jumlah mata kuliah per dosen (termasuk yang belum mengajar).',
      sql: 'SELECT d.nama AS dosen, COUNT(mk.kode) AS mk_diampu,\n       COALESCE(SUM(mk.sks), 0) AS total_sks\nFROM dosen d\nLEFT JOIN mata_kuliah mk ON mk.dosen_id = d.id\nGROUP BY d.nama\nORDER BY total_sks DESC, d.nama;',
    },
    {
      title: '6 · LIKE, IN, BETWEEN, IS NULL',
      desc: 'Empat operator filter sekaligus — coba ubah polanya.',
      sql: "SELECT nama, jurusan, angkatan, ipk\nFROM mahasiswa\nWHERE (nama LIKE '%wulandari%' OR jurusan IN ('Matematika', 'Teknik Elektro'))\n  AND angkatan BETWEEN 2021 AND 2024\nORDER BY angkatan, nama;",
    },
    {
      title: '7 · Ekspresi & fungsi skalar',
      desc: 'Kolom hitungan: poin = nilai × SKS, plus UPPER dan LENGTH.',
      sql: 'SELECT UPPER(m.nama) AS nama, mk.kode,\n       n.nilai, mk.sks, n.nilai * mk.sks AS poin\nFROM nilai n\nJOIN mahasiswa m ON m.nim = n.nim\nJOIN mata_kuliah mk ON mk.kode = n.kode_mk\nWHERE n.nilai IS NOT NULL\nORDER BY poin DESC\nLIMIT 10;',
    },
    {
      title: '8 · Ubah data (INSERT / UPDATE / DELETE)',
      desc: 'Jalankan satu-satu. Perubahan tersimpan di browser; tombol Reset mengembalikan data contoh.',
      sql: "INSERT INTO mahasiswa (nim, nama, jurusan, angkatan, ipk)\nVALUES ('24104', 'Made Wirawan', 'Informatika', 2024, 3.25);",
    },
  ];

  /* Tantangan: jawaban dicek dengan menjalankan query referensi pada salinan
     database contoh yang bersih, lalu membandingkan himpunan baris hasil
     (urutan & nama alias bebas, nilai dibulatkan 2 desimal). */
  const CHALLENGES = [
    {
      id: 'c1', level: 'Mudah',
      title: 'Mahasiswa angkatan 2024',
      task: 'Tampilkan nama dan jurusan semua mahasiswa angkatan 2024.',
      reference: 'SELECT nama, jurusan FROM mahasiswa WHERE angkatan = 2024',
      hint: 'SELECT ... FROM mahasiswa WHERE angkatan = ...',
    },
    {
      id: 'c2', level: 'Mudah',
      title: 'IPK tertinggi per jurusan',
      task: 'Untuk tiap jurusan, tampilkan jurusan dan IPK tertinggi di jurusan itu.',
      reference: 'SELECT jurusan, MAX(ipk) FROM mahasiswa GROUP BY jurusan',
      hint: 'GROUP BY jurusan + MAX(ipk).',
    },
    {
      id: 'c3', level: 'Sedang',
      title: 'Nilai Basis Data di atas 80',
      task: 'Tampilkan nama mahasiswa dan nilai mereka di mata kuliah IF301 yang nilainya di atas 80.',
      reference: "SELECT m.nama, n.nilai FROM nilai n JOIN mahasiswa m ON m.nim = n.nim WHERE n.kode_mk = 'IF301' AND n.nilai > 80",
      hint: 'JOIN nilai dengan mahasiswa lewat nim, lalu WHERE kode_mk dan nilai.',
    },
    {
      id: 'c4', level: 'Sedang',
      title: 'Belum pernah ambil mata kuliah',
      task: 'Tampilkan nama mahasiswa yang belum punya satu pun baris di tabel nilai.',
      reference: 'SELECT m.nama FROM mahasiswa m LEFT JOIN nilai n ON n.nim = m.nim WHERE n.nim IS NULL',
      hint: 'LEFT JOIN lalu saring yang sisi kanannya IS NULL.',
    },
    {
      id: 'c5', level: 'Sulit',
      title: 'Rata-rata nilai tiap mahasiswa (min. 3 MK)',
      task: 'Tampilkan nama dan rata-rata nilai mahasiswa yang sudah dinilai di minimal 3 mata kuliah.',
      reference: 'SELECT m.nama, AVG(n.nilai) FROM nilai n JOIN mahasiswa m ON m.nim = n.nim GROUP BY m.nama HAVING COUNT(n.nilai) >= 3',
      hint: 'GROUP BY nama, AVG(nilai), HAVING COUNT(nilai) >= 3. COUNT(kolom) mengabaikan NULL.',
    },
    {
      id: 'c6', level: 'Sulit',
      title: 'Dosen dengan total SKS terbanyak',
      task: 'Tampilkan nama dosen dan total SKS yang diampunya, hanya dosen dengan total SKS paling besar (boleh lebih dari satu baris bila seri).',
      reference: 'SELECT d.nama, SUM(mk.sks) FROM dosen d JOIN mata_kuliah mk ON mk.dosen_id = d.id GROUP BY d.nama HAVING SUM(mk.sks) >= 6',
      hint: 'JOIN + GROUP BY + SUM(sks), lalu HAVING untuk menyaring yang terbesar. Hitung dulu total tiap dosen.',
    },
  ];

  const api = { sampleDb, EXAMPLES, CHALLENGES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.QueryLabData = api;
})(typeof window !== 'undefined' ? window : globalThis);
