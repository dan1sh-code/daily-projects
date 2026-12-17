'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const mk = (name, sks, semester, comps) => ({
  id: name, name, code: '', sks, semester,
  components: comps.map(([n, w, s], i) => ({ id: `${name}-${i}`, name: n, weight: w, score: s })),
});

test('letterFor mengikuti skala A/AB/B/BC/C/D/E di batasnya', () => {
  assert.equal(C.letterFor(100).letter, 'A');
  assert.equal(C.letterFor(85).letter, 'A');
  assert.equal(C.letterFor(84.99).letter, 'AB');
  assert.equal(C.letterFor(80).points, 3.5);
  assert.equal(C.letterFor(75).letter, 'B');
  assert.equal(C.letterFor(70).letter, 'BC');
  assert.equal(C.letterFor(65).letter, 'C');
  assert.equal(C.letterFor(50).letter, 'D');
  assert.equal(C.letterFor(49.9).letter, 'E');
  assert.equal(C.letterFor(null), null);
});

test('finalScore berbobot dan null bila belum lengkap', () => {
  const c = mk('Kalkulus', 3, 1, [['Tugas', 20, 90], ['UTS', 30, 80], ['UAS', 50, 70]]);
  assert.equal(C.finalScore(c), 77); // 18+24+35
  const open = mk('OS', 3, 3, [['UTS', 40, 80], ['UAS', 60, null]]);
  assert.equal(C.finalScore(open), null);
  assert.equal(C.isComplete(open), false);
});

test('possibleRange dan currentPace untuk mata kuliah berjalan', () => {
  const c = mk('Jarkom', 3, 3, [['Tugas', 20, 80], ['UTS', 30, 70], ['UAS', 50, null]]);
  assert.deepEqual(C.possibleRange(c), { min: 37, max: 87 });
  assert.equal(C.currentPace(c), 74); // (1600+2100)/50
  assert.equal(C.remainingWeight(c), 50);
});

test('neededForTarget: possible menghitung rata-rata sisa yang dibutuhkan', () => {
  // terkunci 37 poin, sisa bobot 50%, target 75 -> butuh (75-37)*2 = 76
  const c = mk('Jarkom', 3, 3, [['Tugas', 20, 80], ['UTS', 30, 70], ['UAS', 50, null]]);
  const r = C.neededForTarget(c, 75);
  assert.equal(r.status, 'possible');
  assert.equal(r.neededAverage, 76);
});

test('neededForTarget: secured, impossible, dan complete', () => {
  const secured = mk('A', 2, 1, [['UTS', 90, 100], ['UAS', 10, null]]);
  assert.equal(C.neededForTarget(secured, 85).status, 'secured');
  const hopeless = mk('B', 2, 1, [['UTS', 90, 40], ['UAS', 10, null]]);
  const r = C.neededForTarget(hopeless, 85);
  assert.equal(r.status, 'impossible');
  assert.ok(r.neededAverage > 100);
  const done = mk('C', 2, 1, [['UAS', 100, 88]]);
  const rc = C.neededForTarget(done, 85);
  assert.equal(rc.status, 'complete');
  assert.equal(rc.achieved, true);
});

test('neededOnComponent memakai asumsi untuk komponen kosong lain', () => {
  // Proyek 30% kosong, UAS 30% kosong; terkunci Tugas20*90 + UTS20*85 = 35
  // target 85, asumsi UAS=75 -> kontribusi lain 35+22.5=57.5, butuh (85-57.5)/0.3
  const c = mk('AI', 3, 3, [['Tugas', 20, 90], ['Proyek', 30, null], ['UTS', 20, 85], ['UAS', 30, null]]);
  const proyek = c.components[1];
  const r = C.neededOnComponent(c, proyek.id, 85, 75);
  assert.equal(r.status, 'possible');
  assert.equal(r.needed, 91.67);
  const impossible = C.neededOnComponent(c, proyek.id, 98, 75);
  assert.equal(impossible.status, 'impossible');
});

test('validateCourse menolak bobot tidak 100 dan nilai di luar rentang', () => {
  assert.deepEqual(C.validateCourse(mk('Ok', 3, 1, [['UAS', 100, 80]])), []);
  const badWeight = C.validateCourse(mk('X', 3, 1, [['UTS', 40, 80], ['UAS', 50, null]]));
  assert.ok(badWeight.some((e) => e.includes('Total bobot 90%')));
  const badScore = C.validateCourse(mk('Y', 3, 1, [['UAS', 100, 120]]));
  assert.ok(badScore.some((e) => e.includes('0–100')));
  assert.ok(C.validateCourse(mk('', 9, 99, [])).length >= 3);
});

test('gpa berbobot SKS hanya menghitung yang lengkap', () => {
  const courses = [
    mk('A-course', 3, 1, [['UAS', 100, 90]]),   // A = 4.0
    mk('B-course', 2, 1, [['UAS', 100, 76]]),   // B = 3.0
    mk('Open', 3, 1, [['UAS', 100, null]]),     // diabaikan
  ];
  const g = C.gpa(courses);
  assert.equal(g.value, 3.6); // (12+6)/5
  assert.equal(g.credits, 5);
  assert.equal(g.totalCredits, 8);
  assert.equal(C.gpa([]).value, null);
});

test('semesterStats menghitung IP per semester dan IPK kumulatif', () => {
  const courses = [
    mk('S1a', 3, 1, [['UAS', 100, 90]]), // A
    mk('S1b', 3, 1, [['UAS', 100, 76]]), // B -> IP sem1 = 3.5
    mk('S2a', 2, 2, [['UAS', 100, 82]]), // AB -> IPK = (12+9+7)/8 = 3.5
  ];
  const rows = C.semesterStats(courses);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ip, 3.5);
  assert.equal(rows[1].ip, 3.5);
  assert.equal(rows[1].ipk, 3.5);
});

test('distribution dan predicate', () => {
  const courses = [
    mk('a', 3, 1, [['UAS', 100, 90]]),
    mk('b', 2, 1, [['UAS', 100, 86]]),
    mk('c', 3, 1, [['UAS', 100, 66]]),
    mk('d', 3, 1, [['UAS', 100, null]]),
  ];
  const dist = C.distribution(courses);
  assert.equal(dist.find((d) => d.letter === 'A').count, 2);
  assert.equal(dist.find((d) => d.letter === 'A').sks, 5);
  assert.equal(dist.find((d) => d.letter === 'C').count, 1);
  assert.match(C.predicate(3.6), /Cum Laude/);
  assert.equal(C.predicate(3.2), 'Sangat Memuaskan');
  assert.equal(C.predicate(null), null);
});

test('insights menandai terkuat, terlemah, dan yang berisiko', () => {
  const courses = [
    mk('Kuat', 3, 1, [['UAS', 100, 95]]),
    mk('Lemah', 3, 1, [['UAS', 100, 66]]),
    mk('Risiko', 3, 2, [['UTS', 50, 55], ['UAS', 50, null]]), // pace 55 < 65
    mk('Aman', 3, 2, [['UTS', 50, 90], ['UAS', 50, null]]),
  ];
  const ins = C.insights(courses);
  assert.equal(ins.strongest.course.name, 'Kuat');
  assert.equal(ins.weakest.course.name, 'Lemah');
  assert.deepEqual(ins.atRisk.map((c) => c.name), ['Risiko']);
  assert.equal(ins.incomplete, 2);
});

test('filterCourses: cari, semester, status, urutan nilai', () => {
  const courses = [
    mk('Basis Data', 3, 2, [['UAS', 100, 88]]),
    mk('Struktur Data', 3, 2, [['UAS', 100, null]]),
    mk('Kalkulus', 3, 1, [['UAS', 100, 70]]),
  ];
  courses[0].code = 'KOM202';
  assert.equal(C.filterCourses(courses, { query: 'kom202' }).length, 1);
  assert.equal(C.filterCourses(courses, { semester: 2 }).length, 2);
  assert.equal(C.filterCourses(courses, { status: 'progress' })[0].name, 'Struktur Data');
  assert.equal(C.filterCourses(courses, { sort: 'scoreDesc' })[0].name, 'Basis Data');
  assert.equal(C.filterCourses(courses, { sort: 'scoreAsc' })[0].name, 'Struktur Data');
});

test('CSV round-trip mempertahankan komponen dan nilai kosong', () => {
  const courses = [
    { ...mk('Sistem, Basis Data', 3, 2, [['Praktikum', 30, 93], ['UAS', 70, null]]), code: 'KOM202' },
    mk('Kalkulus', 3, 1, [['UAS', 100, 85]]),
  ];
  const back = C.fromCSV(C.toCSV(courses));
  assert.equal(back.length, 2);
  assert.equal(back[0].name, 'Sistem, Basis Data');
  assert.equal(back[0].code, 'KOM202');
  assert.equal(back[0].components[0].score, 93);
  assert.equal(back[0].components[1].score, null);
  assert.equal(C.finalScore(back[1]), 85);
});

test('fromCSV menolak header yang salah dan file kosong', () => {
  assert.throws(() => C.fromCSV(''), /kosong/);
  assert.throws(() => C.fromCSV('a,b,c\n1,2,3\n'), /Header CSV/);
});

test('sanitizeCourse membersihkan data impor yang berantakan', () => {
  const c = C.sanitizeCourse({
    name: '  OS  ', sks: 99, semester: 0,
    components: [{ name: 'UAS', weight: '100', score: 140 }, null, { name: 'UTS', weight: 0, score: '' }],
  });
  assert.equal(c.name, 'OS');
  assert.equal(c.sks, 6);
  assert.equal(c.semester, 1);
  assert.equal(c.components[0].score, 100);
  assert.equal(c.components[1].score, null);
  assert.equal(C.sanitizeCourse({ name: '', components: [] }), null);
  assert.equal(C.sanitizeCourse(null), null);
});

test('seedCourses valid semua dan menghasilkan IPK masuk akal', () => {
  const seed = C.seedCourses();
  assert.ok(seed.length >= 8);
  for (const c of seed) assert.deepEqual(C.validateCourse(c), [], c.name);
  const g = C.gpa(seed);
  assert.ok(g.value > 3 && g.value <= 4, `IPK contoh ${g.value}`);
  assert.ok(seed.some((c) => !C.isComplete(c)), 'ada mata kuliah berjalan untuk simulator');
});
