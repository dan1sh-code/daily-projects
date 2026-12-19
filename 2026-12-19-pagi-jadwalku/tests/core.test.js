'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

let seq = 0;
function course(code, sks, priority, sections) {
  return { id: 'mk-' + code, code, name: 'MK ' + code, sks, priority,
           sections: sections.map((meetings, i) => ({
             id: 'sec-' + code + '-' + i, label: String.fromCharCode(65 + i),
             lecturer: 'Dosen ' + code,
             meetings: meetings.map((m) => ({ day: m[0], start: m[1], end: m[2], room: m[3] || '' })),
           })) };
}

test('timeToMin/minToTime bolak-balik dan menolak format rusak', () => {
  assert.equal(C.timeToMin('07:30'), 450);
  assert.equal(C.timeToMin('7:05'), 425);
  assert.equal(C.minToTime(450), '07:30');
  assert.ok(Number.isNaN(C.timeToMin('25:00')));
  assert.ok(Number.isNaN(C.timeToMin('pagi')));
  assert.equal(C.fmtDuration(90), '1j 30mnt');
  assert.equal(C.fmtDuration(45), '45 mnt');
});

test('kelas yang bersambungan persis tidak dianggap bentrok', () => {
  const a = { day: 0, start: '07:00', end: '09:30' };
  const b = { day: 0, start: '09:30', end: '12:00' };
  const c = { day: 0, start: '09:29', end: '12:00' };
  const d = { day: 1, start: '07:00', end: '09:30' };
  assert.equal(C.meetingsOverlap(a, b), false);
  assert.equal(C.meetingsOverlap(a, c), true);
  assert.equal(C.meetingsOverlap(a, d), false);
});

test('section multi-pertemuan bentrok bila salah satu pertemuannya bentrok', () => {
  const s1 = { meetings: [{ day: 0, start: '07:00', end: '09:00' },
                          { day: 2, start: '07:00', end: '09:00' }] };
  const s2 = { meetings: [{ day: 2, start: '08:00', end: '10:00' }] };
  const s3 = { meetings: [{ day: 4, start: '08:00', end: '10:00' }] };
  assert.equal(C.sectionsConflict(s1, s2), true);
  assert.equal(C.sectionsConflict(s1, s3), false);
  assert.equal(C.sectionConflicts(s1, s2).length, 1);
});

test('validasi menangkap jam terbalik, SKS aneh, dan bentrok internal', () => {
  const bad = course('XX', 9, 'wajib', [[[0, '10:00', '09:00']]]);
  assert.ok(C.validateCourse(bad).length >= 2);
  const selfClash = course('YY', 3, 'wajib',
    [[[0, '07:00', '09:00'], [0, '08:00', '10:00']]]);
  assert.ok(C.validateCourse(selfClash).some((e) => /dirinya sendiri/.test(e)));
  const ok = course('ZZ', 3, 'pilihan', [[[1, '07:00', '09:00']]]);
  assert.deepEqual(C.validateCourse(ok), []);
  const dup = C.validateDataset([ok, course('ZZ', 2, 'wajib', [[[2, '07:00', '08:00']]])]);
  assert.ok(dup.some((e) => /duplikat/.test(e)));
});

test('solver menemukan kombinasi bebas bentrok dan wajib selalu terambil', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:30']], [[1, '07:00', '09:30']]]),
    course('B', 3, 'wajib', [[[0, '07:00', '09:30']]]), // hanya Senin pagi
    course('C', 2, 'pilihan', [[[2, '13:00', '15:00']]]),
  ];
  const r = C.solve(courses, {}, { limit: 5 });
  assert.equal(r.feasible, true);
  for (const s of r.solutions) {
    assert.equal(C.selectionConflicts(courses, s.selection).length, 0);
    assert.ok(s.selection['mk-A'] && s.selection['mk-B'], 'wajib harus terambil');
    // B memaksa Senin, jadi A harus pindah ke Selasa (section index 1)
    assert.equal(s.selection['mk-A'], 'sec-A-1');
  }
});

test('solver melewati mata kuliah pilihan yang mustahil muat', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '12:00']]]),
    course('B', 3, 'pilihan', [[[0, '08:00', '10:00']]]), // selalu bentrok A
  ];
  const r = C.solve(courses, {});
  assert.equal(r.feasible, true);
  assert.equal(r.solutions[0].selection['mk-B'], undefined);
  assert.equal(r.solutions[0].analysis.skippedOptional, 1);
});

test('batas SKS ditegakkan; wajib melebihi batas = tidak feasible', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:00']]]),
    course('B', 3, 'wajib', [[[1, '07:00', '09:00']]]),
    course('C', 3, 'pilihan', [[[2, '07:00', '09:00']]]),
  ];
  const r = C.solve(courses, { maxSks: 6 });
  assert.equal(r.feasible, true);
  assert.equal(r.solutions[0].analysis.sks, 6);
  const r2 = C.solve(courses, { maxSks: 5 });
  assert.equal(r2.feasible, false);
  const ex = C.explainUnsat(courses, { maxSks: 5 });
  assert.equal(ex.overSks, true);
  assert.equal(ex.wajibSks, 6);
});

test('explainUnsat menunjuk pasangan wajib yang selalu bentrok', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:30']], [[0, '09:30', '12:00']]]),
    course('B', 3, 'wajib', [[[0, '08:00', '11:00']]]),
  ];
  assert.equal(C.solve(courses, {}).feasible, false);
  const ex = C.explainUnsat(courses, {});
  assert.equal(ex.impossiblePairs.length, 1);
  assert.equal(ex.impossiblePairs[0].a.code, 'A');
});

test('preferensi hari kosong menggeser solusi ke hari lain', () => {
  const courses = [
    course('A', 3, 'wajib', [[[4, '07:00', '09:30']], [[0, '07:00', '09:30']]]),
  ];
  const biasa = C.solve(courses, {});
  const hindariJumat = C.solve(courses, { avoidDays: [4] });
  assert.equal(hindariJumat.solutions[0].selection['mk-A'], 'sec-A-1');
  assert.ok(hindariJumat.solutions[0].score >
            C.scoreSelection(courses, { 'mk-A': 'sec-A-0' }, { avoidDays: [4] }).score);
  assert.ok(biasa.solutions.length >= 2);
});

test('preferensi ringkas memilih jadwal tanpa jeda panjang', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:30']]]),
    // B kelas A: jeda 3,5 jam; kelas B: langsung bersambungan
    course('B', 3, 'wajib', [[[0, '13:00', '15:30']], [[0, '09:30', '12:00']]]),
  ];
  const r = C.solve(courses, { preferCompact: true, preferFewDays: false });
  assert.equal(r.solutions[0].selection['mk-B'], 'sec-B-1');
  assert.equal(r.solutions[0].analysis.gapMinutes, 0);
});

test('analyzeSelection menghitung jeda, hari, dan beban per hari', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:30'], [2, '07:00', '08:40']]]),
    course('B', 2, 'wajib', [[[0, '13:00', '14:40']]]),
  ];
  const a = C.analyzeSelection(courses, { 'mk-A': 'sec-A-0', 'mk-B': 'sec-B-0' });
  assert.equal(a.sks, 5);
  assert.equal(a.daysUsed, 2);
  assert.equal(a.gapMinutes, 210); // 09:30 -> 13:00 di Senin
  assert.equal(a.perDay[0].count, 2);
  assert.equal(a.perDay[1].count, 0);
  assert.equal(C.minToTime(a.latest), '14:40');
});

test('skor breakdown menjumlah tepat ke skor total', () => {
  const courses = [
    course('A', 3, 'wajib', [[[0, '07:00', '09:30']]]),
    course('B', 2, 'pilihan', [[[0, '13:00', '14:40']]]),
  ];
  const { score, parts } = C.scoreSelection(
    courses, { 'mk-A': 'sec-A-0' }, { avoidDays: [4], preferMorning: true });
  assert.equal(parts.reduce((s, p) => s + p.value, 0), score);
});

test('CSV bolak-balik: ekspor lalu impor menghasilkan data setara', () => {
  const courses = [
    course('IF1', 3, 'wajib', [[[0, '07:00', '09:30', 'GKB 2.1'],
                                [2, '07:00', '08:40', 'Lab']],
                               [[1, '09:30', '12:00', 'GKB 2.1']]]),
    course('IF2', 2, 'pilihan', [[[4, '13:00', '14:40', 'Studio, Lt. 2']]]),
  ];
  courses[0].name = 'Basis Data, Lanjut';
  const csv = C.coursesToCSV(courses);
  const back = C.parseCoursesCSV(csv);
  assert.deepEqual(back.errors, []);
  assert.equal(back.courses.length, 2);
  const if1 = back.courses.find((c) => c.code === 'IF1');
  assert.equal(if1.name, 'Basis Data, Lanjut');
  assert.equal(if1.sections.length, 2);
  assert.equal(if1.sections[0].meetings.length, 2);
  const if2 = back.courses.find((c) => c.code === 'IF2');
  assert.equal(if2.priority, 'pilihan');
  assert.equal(if2.sections[0].meetings[0].room, 'Studio, Lt. 2');
  assert.equal(if2.sections[0].meetings[0].day, 4);
});

test('impor CSV melaporkan baris rusak tanpa membuang baris bagus', () => {
  const csv = C.CSV_HEADER + '\n' +
    'IF1,Basis Data,3,wajib,A,Dr. X,Sen,07:00,09:30,GKB\n' +
    'IF2,Rusak,3,wajib,A,Dr. Y,HariGaib,07:00,09:30,GKB\n';
  const r = C.parseCoursesCSV(csv);
  assert.equal(r.courses.length, 1);
  assert.ok(r.errors.some((e) => /tidak dikenal/.test(e)));
});

test('selectionToCSV terurut hari lalu jam', () => {
  const courses = [
    course('B', 3, 'wajib', [[[2, '07:00', '09:00']]]),
    course('A', 3, 'wajib', [[[0, '13:00', '15:00'], [0, '07:00', '09:00']]]),
  ];
  const csv = C.selectionToCSV(courses, { 'mk-A': 'sec-A-0', 'mk-B': 'sec-B-0' });
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^Senin,07:00/);
  assert.match(lines[2], /^Senin,13:00/);
  assert.match(lines[3], /^Rabu,07:00/);
});

test('solver skala data contoh: feasible, tanpa bentrok, cepat', () => {
  global.self = global;
  require('../js/data.js');
  const courses = global.JadwalSample;
  const t0 = Date.now();
  const r = C.solve(courses, { maxSks: 24, avoidDays: [4] }, { limit: 10 });
  const ms = Date.now() - t0;
  assert.equal(r.feasible, true);
  assert.ok(r.totalFound > 10, 'kombinasi ditemukan: ' + r.totalFound);
  for (const s of r.solutions) {
    assert.equal(C.selectionConflicts(courses, s.selection).length, 0);
    assert.ok(s.analysis.sks <= 24);
    for (const c of courses.filter((x) => x.priority === 'wajib'))
      assert.ok(s.selection[c.id], c.code + ' wajib harus terambil');
  }
  // Skor terurut menurun
  for (let i = 1; i < r.solutions.length; i++)
    assert.ok(r.solutions[i - 1].score >= r.solutions[i].score);
  assert.ok(ms < 2000, 'solver terlalu lambat: ' + ms + 'ms');
});
