'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { execute } = require('../js/engine.js');
const { parse, tokenize, SqlError } = require('../js/sql.js');
const { sampleDb, EXAMPLES, CHALLENGES } = require('../js/data.js');
const { parseCsv, toCsv, tableFromCsv } = require('../js/util.js');
const { checkAnswer } = require('../js/challenges.js');

const q = (sql, db) => execute(db || sampleDb(), sql);

test('tokenizer: string dengan kutip lolos, komentar, angka desimal', () => {
  const toks = tokenize("SELECT 'it''s ok', 3.5 -- komentar\nFROM t /* blok */");
  assert.deepEqual(toks.map((t) => t.value),
    ['SELECT', "it's ok", ',', 3.5, 'FROM', 't', '']);
});

test('parser menolak query kosong, sisa teks, dan string tak tertutup', () => {
  assert.throws(() => parse('   '), SqlError);
  assert.throws(() => parse('SELECT * FROM mahasiswa; SELECT 1'), /sisa teks/);
  assert.throws(() => parse("SELECT * FROM mahasiswa WHERE nama = 'Andini"), /tidak ditutup/);
  assert.throws(() => parse('HAPUS SEMUA'), /diawali/);
});

test('SELECT dasar + WHERE + ORDER BY + LIMIT/OFFSET', () => {
  const r = q("SELECT nama, ipk FROM mahasiswa WHERE jurusan = 'Informatika' ORDER BY ipk DESC LIMIT 2 OFFSET 1");
  assert.deepEqual(r.rows.map((x) => x.nama), ['Andini Putri', 'Laras Wulandari']);
  assert.deepEqual(r.columns, ['nama', 'ipk']);
});

test('NULL: perbandingan tidak pernah benar, IS NULL yang benar', () => {
  assert.equal(q('SELECT nama FROM mahasiswa WHERE ipk = NULL').rows.length, 0);
  assert.deepEqual(q('SELECT nama FROM mahasiswa WHERE ipk IS NULL').rows.map((r) => r.nama), ['Krisna Bayu']);
  // ipk NULL tidak lolos ipk > 3 maupun ipk <= 3
  const hi = q('SELECT COUNT(*) AS c FROM mahasiswa WHERE ipk > 3').rows[0].c;
  const lo = q('SELECT COUNT(*) AS c FROM mahasiswa WHERE ipk <= 3').rows[0].c;
  assert.equal(hi + lo, 11);
});

test('operator LIKE / IN / BETWEEN / NOT dan presedensi AND-OR', () => {
  assert.deepEqual(
    q("SELECT nama FROM mahasiswa WHERE nama LIKE '%wulandari' ORDER BY nama").rows.map((r) => r.nama),
    ['Laras Wulandari']);
  assert.equal(q("SELECT * FROM mahasiswa WHERE jurusan IN ('Matematika', 'Teknik Elektro')").rows.length, 4);
  assert.equal(q('SELECT * FROM mahasiswa WHERE angkatan BETWEEN 2022 AND 2023').rows.length, 5);
  // AND mengikat lebih kuat dari OR
  const r = q("SELECT nama FROM mahasiswa WHERE jurusan = 'Matematika' OR jurusan = 'Informatika' AND angkatan = 2024");
  assert.deepEqual(r.rows.map((x) => x.nama).sort(), ['Jihan Aulia', 'Krisna Bayu', 'Laras Wulandari']);
});

test('ekspresi aritmetika, fungsi skalar, bagi-nol jadi NULL', () => {
  const r = q("SELECT UPPER(nama) AS n, LENGTH(nama) AS p, ipk * 2 AS d, 1 / 0 AS z, COALESCE(ipk, 0) AS c FROM mahasiswa WHERE nim = '24102'");
  assert.equal(r.rows[0].n, 'KRISNA BAYU');
  assert.equal(r.rows[0].p, 11);
  assert.equal(r.rows[0].d, null);
  assert.equal(r.rows[0].z, null);
  assert.equal(r.rows[0].c, 0);
});

test('JOIN dalam + alias + kolom ambigu ditolak dengan pesan jelas', () => {
  const r = q('SELECT m.nama, mk.nama AS mk, n.nilai FROM nilai n JOIN mahasiswa m ON m.nim = n.nim JOIN mata_kuliah mk ON mk.kode = n.kode_mk');
  assert.equal(r.rows.length, 24);
  assert.throws(
    () => q('SELECT nim FROM mahasiswa JOIN nilai ON nilai.nim = mahasiswa.nim'),
    /ambigu/);
  assert.throws(() => q('SELECT x.nama FROM mahasiswa m'), /tidak ada/);
  assert.throws(() => q('SELECT hobi FROM mahasiswa'), /tidak ditemukan/);
});

test('LEFT JOIN mengisi NULL dan COUNT(kolom) mengabaikannya', () => {
  const r = q('SELECT m.nama AS nama, COUNT(n.kode_mk) AS jml, COUNT(*) AS semua FROM mahasiswa m LEFT JOIN nilai n ON n.nim = m.nim GROUP BY m.nama ORDER BY m.nama');
  const krisna = r.rows.find((x) => x.nama === 'Krisna Bayu');
  assert.equal(krisna.jml, 0);
  assert.equal(krisna.semua, 1); // satu baris gabungan berisi NULL
  const andini = r.rows.find((x) => x.nama === 'Andini Putri');
  assert.equal(andini.jml, 4);
});

test('GROUP BY + agregat + HAVING; agregat di WHERE ditolak', () => {
  const r = q('SELECT jurusan, COUNT(*) AS jml, ROUND(AVG(ipk), 2) AS rata FROM mahasiswa GROUP BY jurusan HAVING COUNT(*) >= 3 ORDER BY jurusan');
  assert.deepEqual(r.rows.map((x) => x.jurusan), ['Informatika', 'Sistem Informasi']);
  assert.equal(r.rows[0].jml, 5);
  assert.throws(() => q('SELECT jurusan FROM mahasiswa WHERE COUNT(*) > 1 GROUP BY jurusan'), /HAVING/);
});

test('agregat tanpa GROUP BY atas hasil kosong tetap satu baris', () => {
  const r = q("SELECT COUNT(*) AS c, AVG(ipk) AS a, MAX(ipk) AS m FROM mahasiswa WHERE jurusan = 'Kedokteran'");
  assert.deepEqual(r.rows, [{ c: 0, a: null, m: null }]);
});

test('DISTINCT dan ORDER BY alias hasil + urutan NULL paling kecil', () => {
  assert.equal(q('SELECT DISTINCT jurusan FROM mahasiswa').rows.length, 4);
  const r = q('SELECT nama, ipk AS skor FROM mahasiswa ORDER BY skor ASC LIMIT 1');
  assert.equal(r.rows[0].nama, 'Krisna Bayu'); // NULL duluan saat ASC
  const d = q('SELECT nama, ipk FROM mahasiswa ORDER BY ipk DESC LIMIT 1');
  assert.equal(d.rows[0].nama, 'Citra Lestari');
});

test('bintang per tabel dan label duplikat diberi akhiran', () => {
  const r = q('SELECT m.*, mk.nama FROM mahasiswa m JOIN nilai n ON n.nim = m.nim JOIN mata_kuliah mk ON mk.kode = n.kode_mk LIMIT 1');
  assert.ok(r.columns.includes('m.nim'));
  assert.ok(r.columns.includes('mk.nama'));
  const dup = q('SELECT nama, nama FROM mahasiswa LIMIT 1');
  assert.deepEqual(dup.columns, ['nama', 'nama_2']);
});

test('INSERT multi-baris + koersi tipe + kolom tak dikenal ditolak', () => {
  const db = sampleDb();
  const r = execute(db, "INSERT INTO dosen (id, nama, jurusan) VALUES (6, 'Dr. Tes', 'Informatika'), (7, 'Dr. Uji', 'Matematika')");
  assert.equal(r.affected, 2);
  assert.equal(db.tables.dosen.rows.length, 7);
  execute(db, "INSERT INTO mahasiswa VALUES ('99999', 'Tanpa Kolom', 'Informatika', '2025', '3.5')");
  const row = db.tables.mahasiswa.rows.find((x) => x.nim === '99999');
  assert.equal(row.angkatan, 2025);
  assert.equal(row.ipk, 3.5);
  assert.throws(() => execute(db, "INSERT INTO dosen (id, hobi) VALUES (8, 'x')"), /tidak ada/);
  assert.throws(() => execute(db, "INSERT INTO dosen (id, nama) VALUES (8)"), /nilai untuk/);
});

test('UPDATE memakai nilai lama untuk semua SET (tukar nilai bekerja)', () => {
  const db = sampleDb();
  execute(db, "UPDATE mahasiswa SET nama = jurusan, jurusan = nama WHERE nim = '21101'");
  const row = db.tables.mahasiswa.rows[0];
  assert.equal(row.nama, 'Informatika');
  assert.equal(row.jurusan, 'Andini Putri');
  const r = execute(db, 'UPDATE nilai SET nilai = nilai + 5 WHERE kode_mk = \'MT101\' AND nilai IS NOT NULL');
  assert.equal(r.affected, 5);
});

test('DELETE dengan dan tanpa WHERE', () => {
  const db = sampleDb();
  assert.equal(execute(db, "DELETE FROM nilai WHERE nim = '21104'").affected, 3);
  assert.equal(execute(db, 'DELETE FROM nilai').affected, 21);
  assert.equal(db.tables.nilai.rows.length, 0);
});

test('CREATE TABLE + INSERT + DROP TABLE (+ IF EXISTS)', () => {
  const db = sampleDb();
  execute(db, 'CREATE TABLE beasiswa (id INT PRIMARY KEY, nama VARCHAR(50) NOT NULL, jumlah DECIMAL(10))');
  assert.deepEqual(db.tables.beasiswa.columns.map((c) => c.type), ['INT', 'TEXT', 'REAL']);
  execute(db, "INSERT INTO beasiswa VALUES (1, 'KIP Kuliah', 2400000)");
  assert.equal(q('SELECT * FROM beasiswa', db).rows[0].jumlah, 2400000);
  assert.throws(() => execute(db, 'CREATE TABLE beasiswa (id INT)'), /sudah ada/);
  execute(db, 'DROP TABLE beasiswa');
  assert.equal(db.tables.beasiswa, undefined);
  assert.match(execute(db, 'DROP TABLE IF EXISTS beasiswa').message, /tidak ada/);
  assert.throws(() => execute(db, 'DROP TABLE beasiswa'), /tidak ditemukan/);
});

test('nama tabel & kolom case-insensitive, nilai string tetap peka huruf', () => {
  assert.equal(q("select NAMA from MAHASISWA where JURUSAN = 'Informatika'").rows.length, 5);
  assert.equal(q("SELECT nama FROM mahasiswa WHERE jurusan = 'informatika'").rows.length, 0);
});

test('rencana eksekusi mengikuti urutan tahap SQL', () => {
  const r = q('SELECT jurusan, COUNT(*) AS c FROM mahasiswa WHERE angkatan >= 2022 GROUP BY jurusan HAVING COUNT(*) >= 2 ORDER BY c DESC LIMIT 2');
  const stages = r.plan.map((p) => p.split(' ')[0]);
  assert.deepEqual(stages, ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT']);
});

test('semua contoh query berjalan di data contoh', () => {
  for (const ex of EXAMPLES) {
    const r = execute(sampleDb(), ex.sql);
    assert.ok(r.message, ex.title);
    if (r.kind === 'select') assert.ok(r.rows.length > 0, ex.title + ' menghasilkan baris');
  }
});

test('CSV bolak-balik: kutip, koma di dalam field, NULL', () => {
  const columns = ['nama', 'catatan', 'skor'];
  const rows = [
    { nama: 'Andini, Putri', catatan: 'dia bilang "halo"', skor: 90 },
    { nama: 'Bagas', catatan: null, skor: null },
  ];
  const parsed = parseCsv(toCsv(columns, rows));
  assert.deepEqual(parsed[0], columns);
  assert.deepEqual(parsed[1], ['Andini, Putri', 'dia bilang "halo"', '90']);
  assert.deepEqual(parsed[2], ['Bagas', '', '']);
});

test('impor CSV: inferensi tipe, header dibersihkan, sel kosong jadi NULL', () => {
  const t = tableFromCsv('Nama Lengkap,Umur (tahun),Skor Akhir\nAndini,21,88.5\nBagas,,70\n');
  assert.deepEqual(t.columns, [
    { name: 'Nama_Lengkap', type: 'TEXT' },
    { name: 'Umur_tahun', type: 'INT' },
    { name: 'Skor_Akhir', type: 'REAL' },
  ]);
  assert.equal(t.rows[1].Umur_tahun, null);
  const db = sampleDb();
  db.tables.impor = t;
  assert.equal(q('SELECT Nama_Lengkap FROM impor WHERE Skor_Akhir > 80', db).rows[0].Nama_Lengkap, 'Andini');
});

test('penilaian tantangan: referensi benar, alias/urutan bebas, yang salah ditolak', () => {
  for (const c of CHALLENGES) {
    assert.equal(checkAnswer(c, c.reference).ok, true, c.id);
  }
  const c1 = CHALLENGES[0];
  assert.equal(checkAnswer(c1,
    'SELECT nama AS siapa, jurusan AS prodi FROM mahasiswa WHERE angkatan = 2024 ORDER BY nama DESC').ok, true);
  assert.equal(checkAnswer(c1,
    'SELECT nama, jurusan FROM mahasiswa WHERE angkatan = 2023').ok, false);
  assert.match(checkAnswer(c1, 'SELECT nama FROM mahasiswa').message, /kolom/);
  assert.match(checkAnswer(c1, 'DELETE FROM mahasiswa').message, /SELECT/);
  assert.match(checkAnswer(c1, 'SELECT dari mahasiswa').message, /error/);
});

test('tantangan dinilai di data bersih, bukan database yang sudah diubah user', () => {
  // checkAnswer selalu memakai sampleDb() segar: menghapus data di tempat lain
  // tidak memengaruhi penilaian.
  const db = sampleDb();
  execute(db, 'DELETE FROM mahasiswa');
  assert.equal(checkAnswer(CHALLENGES[0], CHALLENGES[0].reference).ok, true);
});

test('skala: JOIN + GROUP BY atas ribuan baris tetap benar', () => {
  const db = { tables: {
    a: { columns: [{ name: 'id', type: 'INT' }, { name: 'grup', type: 'TEXT' }], rows: [] },
    b: { columns: [{ name: 'a_id', type: 'INT' }, { name: 'v', type: 'INT' }], rows: [] },
  } };
  for (let i = 1; i <= 2000; i++) {
    db.tables.a.rows.push({ id: i, grup: 'g' + (i % 10) });
    db.tables.b.rows.push({ a_id: i, v: i % 7 });
  }
  const r = q('SELECT a.grup, COUNT(*) AS c, SUM(b.v) AS s FROM a JOIN b ON b.a_id = a.id GROUP BY a.grup ORDER BY a.grup', db);
  assert.equal(r.rows.length, 10);
  assert.ok(r.rows.every((x) => x.c === 200));
  assert.equal(r.rows.reduce((acc, x) => acc + x.s, 0),
    db.tables.b.rows.reduce((acc, x) => acc + x.v, 0));
});
