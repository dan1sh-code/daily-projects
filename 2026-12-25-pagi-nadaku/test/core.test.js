'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

test('ejaan skala diatonik benar untuk kunci kres dan mol', () => {
  assert.deepEqual(C.scaleNotes('C', 'mayor').map((n) => n.name),
    ['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  assert.deepEqual(C.scaleNotes('Eb', 'mayor').map((n) => n.name),
    ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D']);
  assert.deepEqual(C.scaleNotes('F#', 'mayor').map((n) => n.name),
    ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#']);
  assert.deepEqual(C.scaleNotes('A', 'minor').map((n) => n.name),
    ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(C.scaleNotes('C', 'blues').map((n) => n.name),
    ['C', 'Eb', 'F', 'Gb', 'G', 'Bb']);
  assert.equal(C.scaleNotes('H', 'mayor'), null);
  assert.equal(C.scaleNotes('C', 'ngawur'), null);
});

test('frekuensi dan nama MIDI', () => {
  assert.equal(C.midiToFreq(69), 440);
  assert.ok(Math.abs(C.midiToFreq(60) - 261.63) < 0.01);
  assert.equal(C.midiName(60), 'C4');
  assert.equal(C.midiName(70, true), 'Bb4');
  assert.equal(C.midiName(70, false), 'A#4');
});

test('deteksi akor dasar, inversi, dan slash', () => {
  assert.equal(C.detectChord([0, 4, 7], 0)[0].name, 'C');
  const inv1 = C.detectChord([4, 7, 0], 4)[0];
  assert.equal(inv1.name, 'C/E');
  assert.equal(inv1.inversion, 1);
  const inv2 = C.detectChord([7, 0, 4], 7)[0];
  assert.equal(inv2.name, 'C/G');
  assert.equal(inv2.inversion, 2);
  assert.equal(C.detectChord([9, 0, 4, 7], 9)[0].name, 'Am7');
  assert.equal(C.detectChord([11, 2, 5, 9], 11)[0].name, 'Bm7b5');
  assert.deepEqual(C.detectChord([0], 0), []);
  assert.deepEqual(C.detectChord([0, 1, 2], 0), []); // cluster bukan akor baku
});

test('ambiguitas C6 vs Am7 dipecah oleh bass', () => {
  const pcs = [0, 4, 7, 9];
  assert.equal(C.detectChord(pcs, 0)[0].name, 'C6');
  assert.equal(C.detectChord(pcs, 9)[0].name, 'Am7');
  // kandidat lain tetap dilaporkan sebagai tafsir alternatif
  assert.ok(C.detectChord(pcs, 0).some((c) => c.name === 'Am7/C'));
});

test('parse simbol akor dan progresi teks', () => {
  assert.deepEqual(C.parseChordSymbol('Am7'),
    { rootPc: 9, quality: 'm7', bassPc: null, preferFlat: false });
  assert.equal(C.parseChordSymbol('F#dim').quality, 'dim');
  assert.equal(C.parseChordSymbol('Bb').rootPc, 10);
  assert.equal(C.parseChordSymbol('Bb').preferFlat, true);
  assert.equal(C.parseChordSymbol('G/B').bassPc, 11);
  assert.equal(C.parseChordSymbol('H7'), null);
  assert.equal(C.parseChordSymbol('Cxyz'), null);
  const { chords, errors } = C.parseProgressionText('C, Am | F G');
  assert.equal(errors.length, 0);
  assert.equal(C.formatProgression(chords), 'C Am F G');
  assert.deepEqual(C.parseProgressionText('C H7 G').errors, ['H7']);
});

test('transposisi menjaga kualitas dan bass', () => {
  const p = C.parseProgressionText('C Am F G/B').chords;
  assert.equal(C.formatProgression(C.transposeChords(p, 2)), 'D Bm G A/C#');
  assert.equal(C.formatProgression(C.transposeChords(p, 12)), 'C Am F G/B');
  assert.equal(C.formatProgression(C.transposeChords(p, -2)), 'A# Gm D# F/A');
});

test('akor diatonik mayor dan minor', () => {
  const mayor = C.diatonicChords('C', 'mayor');
  assert.deepEqual(mayor.map((d) => d.roman), ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
  assert.deepEqual(mayor.map((d) => C.chordName(d.rootPc, d.quality)),
    ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
  assert.equal(mayor[1].quality7, 'm7');
  assert.equal(mayor[4].quality7, '7');
  assert.equal(mayor[0].quality7, 'maj7');
  const minor = C.diatonicChords('A', 'minor');
  assert.deepEqual(minor.map((d) => d.roman), ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII']);
});

test('angka Romawi, fungsi, dan akor kromatik', () => {
  assert.equal(C.romanFor(7, '7', 0, 'mayor').roman, 'V7');
  assert.equal(C.romanFor(9, 'minor', 0, 'mayor').fn, 'Tonika');
  assert.equal(C.romanFor(5, 'mayor', 0, 'mayor').fn, 'Subdominan');
  const flatVII = C.romanFor(10, 'mayor', 0, 'mayor'); // Bb di kunci C
  assert.equal(flatVII.roman, '♭VII');
  assert.equal(flatVII.chromatic, true);
  const secondary = C.romanFor(2, '7', 0, 'mayor'); // D7 di kunci C
  assert.equal(secondary.roman, 'II7');
  assert.equal(secondary.chromatic, false); // root diatonik, kualitas pinjaman
});

test('analisis progresi dan kadensa', () => {
  const pop = C.parseProgressionText('C G Am F').chords;
  const a = C.analyzeProgression(pop, 0, 'mayor');
  assert.deepEqual(a.rows.map((r) => r.roman), ['I', 'V', 'vi', 'IV']);
  assert.equal(a.cadence.id, 'terbuka');
  assert.equal(C.analyzeProgression(C.parseProgressionText('F G C').chords, 0, 'mayor').cadence.id, 'autentik');
  assert.equal(C.analyzeProgression(C.parseProgressionText('C F C').chords, 0, 'mayor').cadence.id, 'plagal');
  assert.equal(C.analyzeProgression(C.parseProgressionText('C G Am').chords, 0, 'mayor').cadence.id, 'tipuan');
  assert.equal(C.analyzeProgression(C.parseProgressionText('C F G').chords, 0, 'mayor').cadence.id, 'setengah');
  assert.equal(C.detectCadence([1]), null);
});

test('saran akor berikutnya mengikuti gerak harmoni baku', () => {
  const afterV = C.suggestNext(C.parseProgressionText('C G').chords, 0, 'mayor', 'C');
  assert.deepEqual(afterV.map((s) => s.name), ['C', 'Am']);
  const empty = C.suggestNext([], 0, 'mayor', 'C');
  assert.equal(empty[0].name, 'C');
  const inBb = C.suggestNext(C.parseProgressionText('Bb').chords, 10, 'mayor', 'Bb');
  assert.ok(inBb.some((s) => s.name === 'Eb')); // ejaan mol dipertahankan
});

test('voice leading DP tidak pernah lebih buruk dari posisi dasar', () => {
  const p = C.parseProgressionText('C Am F G').chords;
  const vl = C.smoothVoiceLeading(p);
  assert.equal(vl.voicings.length, 4);
  assert.ok(vl.totalCost < vl.naiveCost, `${vl.totalCost} < ${vl.naiveCost}`);
  vl.voicings.forEach((v, i) => {
    assert.deepEqual([...new Set(v.map(C.mod12))].sort((a, b) => a - b),
      [...new Set(C.chordPcs(p[i].rootPc, p[i].quality))].sort((a, b) => a - b));
  });
  // bass slash dihormati sebagai nada terendah
  const slash = C.smoothVoiceLeading(C.parseProgressionText('C G/B Am').chords);
  assert.equal(C.mod12(slash.voicings[1][0]), 11);
  assert.deepEqual(C.smoothVoiceLeading([]), { voicings: [], totalCost: 0, naiveCost: 0 });
});

test('circle of fifths: tanda mula dan minor relatif', () => {
  assert.equal(C.circleInfo('C').accidentals, 0);
  assert.equal(C.circleInfo('G').accidentals, 1);
  assert.equal(C.circleInfo('F#').accidentals, 6);
  assert.equal(C.circleInfo('F').accidentals, -1);
  assert.equal(C.circleInfo('Eb').accidentals, -3);
  assert.equal(C.circleInfo('Eb').relativeMinor, 'Cm');
  assert.equal(C.circleInfo('C').relativeMinor, 'Am');
  assert.equal(C.circleInfo('C').dominant, 'G');
  assert.equal(C.circleInfo('C').subdominant, 'F');
});

test('contoh progresi dibangun di kunci mana pun', () => {
  const pop = C.sampleProgression('pop', 'G');
  assert.equal(C.formatProgression(pop.chords), 'G D Em C');
  const jazz = C.sampleProgression('jazz', 'Bb');
  assert.equal(C.formatProgression(jazz.chords), 'Cm7 F7 Bbmaj7');
  const andalusia = C.sampleProgression('andalusia', 'A');
  assert.equal(C.formatProgression(andalusia.chords), 'Am G F E');
  assert.equal(andalusia.mode, 'minor');
  assert.equal(C.sampleProgression('ngawur', 'C'), null);
});

test('soal latihan telinga deterministik dan valid', () => {
  const q1 = C.intervalQuestion(C.mulberry32(42), 2);
  const q2 = C.intervalQuestion(C.mulberry32(42), 2);
  assert.deepEqual(q1, q2);
  assert.equal(q1.notes[1] - q1.notes[0], q1.semis);
  assert.equal(q1.answer, C.INTERVALS[q1.semis]);
  assert.ok(q1.options.includes(q1.answer));
  assert.equal(new Set(q1.options).size, q1.options.length);
  const cq = C.chordQuestion(C.mulberry32(7), 3);
  assert.ok(cq.options.includes(cq.answer));
  assert.deepEqual(cq.notes.map(C.mod12).sort((a, b) => a - b),
    C.chordPcs(cq.rootPc, cq.quality).sort((a, b) => a - b));
});

test('statistik kuis: akurasi, streak, per jenis', () => {
  const h = [
    { type: 'interval', correct: true }, { type: 'interval', correct: true },
    { type: 'akor', correct: false }, { type: 'akor', correct: true },
    { type: 'akor', correct: true }, { type: 'akor', correct: true },
  ];
  const s = C.quizStats(h);
  assert.equal(s.total, 6);
  assert.equal(s.correct, 5);
  assert.equal(s.bestStreak, 3);
  assert.deepEqual(s.byType.interval, { total: 2, correct: 2 });
  assert.equal(C.quizStats([]).accuracy, 0);
});

test('validasi impor dan pencarian koleksi', () => {
  const good = C.validateSaved([{
    name: 'Lagu', tags: ['pop'], keyRoot: 'G', mode: 'mayor',
    chords: [{ rootPc: 7, quality: 'mayor' }, { rootPc: 4, quality: 'minor', bassPc: 11 }],
  }]);
  assert.equal(good.ok, true);
  assert.equal(good.items[0].chords[1].bassPc, 11);
  assert.equal(C.validateSaved('bukan array').ok, false);
  assert.equal(C.validateSaved([{ name: '', chords: [{ rootPc: 0, quality: 'mayor' }] }]).ok, false);
  assert.equal(C.validateSaved([{ name: 'X', chords: [{ rootPc: 99, quality: 'mayor' }] }]).ok, false);
  assert.equal(C.validateSaved([{ name: 'X', chords: [{ rootPc: 0, quality: 'ngawur' }] }]).ok, false);

  const items = good.items.concat(C.validateSaved([{
    name: 'Jazz malam', tags: ['jazz'], keyRoot: 'Bb', mode: 'mayor', createdAt: 9999999999999,
    chords: [{ rootPc: 0, quality: 'm7' }, { rootPc: 5, quality: '7' }, { rootPc: 10, quality: 'maj7' }],
  }]).items);
  assert.equal(C.searchSaved(items, 'jazz').length, 1);
  assert.equal(C.searchSaved(items, 'cm7').length, 1); // cari lewat nama akor
  assert.equal(C.searchSaved(items, 'pop lagu').length, 1); // multi-token AND
  assert.equal(C.searchSaved(items, '', 'panjang')[0].name, 'Jazz malam');
  assert.equal(C.searchSaved(items, '', 'nama')[0].name, 'Jazz malam');
});
