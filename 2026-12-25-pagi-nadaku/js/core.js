'use strict';
/* NadaKu core — logika teori musik murni (tanpa DOM), dipakai browser & node --test. */

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/* 12 nada dasar dengan ejaan yang lazim untuk kunci mayor. */
const ROOTS = [
  { name: 'C', pc: 0 }, { name: 'Db', pc: 1 }, { name: 'D', pc: 2 },
  { name: 'Eb', pc: 3 }, { name: 'E', pc: 4 }, { name: 'F', pc: 5 },
  { name: 'F#', pc: 6 }, { name: 'G', pc: 7 }, { name: 'Ab', pc: 8 },
  { name: 'A', pc: 9 }, { name: 'Bb', pc: 10 }, { name: 'B', pc: 11 },
];

const mod12 = (n) => ((n % 12) + 12) % 12;
const nameForPc = (pc, preferFlat) => (preferFlat ? FLAT : SHARP)[mod12(pc)];
const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const midiName = (midi, preferFlat) => nameForPc(midi, preferFlat) + (Math.floor(midi / 12) - 1);

function parseNoteName(text) {
  const m = /^([A-Ga-g])(#|b)?(-?\d)?$/.exec(String(text).trim());
  if (!m) return null;
  let pc = LETTER_PC[m[1].toUpperCase()];
  if (m[2] === '#') pc += 1;
  if (m[2] === 'b') pc -= 1;
  return { pc: mod12(pc), letter: m[1].toUpperCase(), octave: m[3] === undefined ? null : Number(m[3]) };
}

/* ---------------- Skala ---------------- */
/* letterOffsets: huruf nada ke-i relatif huruf nada dasar (ejaan diatonik benar). */
const SCALES = {
  mayor:      { label: 'Mayor (Ionian)',      steps: [0, 2, 4, 5, 7, 9, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  minor:      { label: 'Minor natural (Aeolian)', steps: [0, 2, 3, 5, 7, 8, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  harmonik:   { label: 'Minor harmonik',      steps: [0, 2, 3, 5, 7, 8, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  melodik:    { label: 'Minor melodik',       steps: [0, 2, 3, 5, 7, 9, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  dorian:     { label: 'Dorian',              steps: [0, 2, 3, 5, 7, 9, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  phrygian:   { label: 'Phrygian',            steps: [0, 1, 3, 5, 7, 8, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  lydian:     { label: 'Lydian',              steps: [0, 2, 4, 6, 7, 9, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  mixolydian: { label: 'Mixolydian',          steps: [0, 2, 4, 5, 7, 9, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  pentMayor:  { label: 'Pentatonik mayor',    steps: [0, 2, 4, 7, 9],        letters: [0, 1, 2, 4, 5] },
  pentMinor:  { label: 'Pentatonik minor',    steps: [0, 3, 5, 7, 10],       letters: [0, 2, 3, 4, 6] },
  blues:      { label: 'Blues',               steps: [0, 3, 5, 6, 7, 10],    letters: [0, 2, 3, 4, 4, 6] },
};

function spellDegree(rootName, rootPc, step, letterOffset) {
  const rootLetterIdx = LETTERS.indexOf(rootName[0].toUpperCase());
  const letter = LETTERS[(rootLetterIdx + letterOffset) % 7];
  let diff = mod12(rootPc + step) - LETTER_PC[letter];
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  const acc = diff === 0 ? '' : diff > 0 ? '#'.repeat(diff) : 'b'.repeat(-diff);
  return letter + acc;
}

function scaleNotes(rootName, scaleId) {
  const scale = SCALES[scaleId];
  const root = ROOTS.find((r) => r.name === rootName) || parseNoteName(rootName);
  if (!scale || !root) return null;
  return scale.steps.map((step, i) => ({
    degree: i + 1,
    step,
    pc: mod12(root.pc + step),
    name: spellDegree(rootName, root.pc, step, scale.letters[i]),
  }));
}

/* ---------------- Akor ---------------- */
/* Urutan = prioritas deteksi (yang umum didahulukan saat ambigu, mis. C6 vs Am7). */
const CHORDS = {
  mayor:  { suffix: '',      label: 'Mayor',            intervals: [0, 4, 7] },
  minor:  { suffix: 'm',     label: 'Minor',            intervals: [0, 3, 7] },
  dim:    { suffix: 'dim',   label: 'Diminished',       intervals: [0, 3, 6] },
  aug:    { suffix: 'aug',   label: 'Augmented',        intervals: [0, 4, 8] },
  sus4:   { suffix: 'sus4',  label: 'Suspended 4',      intervals: [0, 5, 7] },
  sus2:   { suffix: 'sus2',  label: 'Suspended 2',      intervals: [0, 2, 7] },
  '7':    { suffix: '7',     label: 'Dominan 7',        intervals: [0, 4, 7, 10] },
  maj7:   { suffix: 'maj7',  label: 'Mayor 7',          intervals: [0, 4, 7, 11] },
  m7:     { suffix: 'm7',    label: 'Minor 7',          intervals: [0, 3, 7, 10] },
  m7b5:   { suffix: 'm7b5',  label: 'Half-diminished 7', intervals: [0, 3, 6, 10] },
  dim7:   { suffix: 'dim7',  label: 'Diminished 7',     intervals: [0, 3, 6, 9] },
  mMaj7:  { suffix: 'mMaj7', label: 'Minor mayor 7',    intervals: [0, 3, 7, 11] },
  '6':    { suffix: '6',     label: 'Mayor 6',          intervals: [0, 4, 7, 9] },
  m6:     { suffix: 'm6',    label: 'Minor 6',          intervals: [0, 3, 7, 9] },
  add9:   { suffix: 'add9',  label: 'Add 9',            intervals: [0, 4, 7, 2] },
  '9':    { suffix: '9',     label: 'Dominan 9',        intervals: [0, 4, 7, 10, 2] },
};
const QUALITY_ORDER = Object.keys(CHORDS);

const chordPcs = (rootPc, quality) =>
  CHORDS[quality].intervals.map((i) => mod12(rootPc + i));

function chordName(rootPc, quality, opts = {}) {
  let name = nameForPc(rootPc, opts.preferFlat) + CHORDS[quality].suffix;
  if (opts.bassPc !== undefined && opts.bassPc !== null && mod12(opts.bassPc) !== mod12(rootPc)) {
    name += '/' + nameForPc(opts.bassPc, opts.preferFlat);
  }
  return name;
}

/**
 * Kenali akor dari sekumpulan pitch class. Bass menentukan inversi dan
 * memecah ambiguitas (C-E-G-A dengan bass C = C6, bass A = Am7).
 * Mengembalikan kandidat terurut, terbaik dulu.
 */
function detectChord(pcsInput, bassPc) {
  const pcs = [...new Set(pcsInput.map(mod12))];
  if (pcs.length < 2) return [];
  const bass = bassPc === undefined || bassPc === null ? null : mod12(bassPc);
  const found = [];
  for (const rootPc of pcs) {
    const rel = new Set(pcs.map((pc) => mod12(pc - rootPc)));
    for (const quality of QUALITY_ORDER) {
      const iv = CHORDS[quality].intervals;
      if (iv.length !== rel.size || !iv.every((i) => rel.has(i))) continue;
      const tones = chordPcs(rootPc, quality);
      const inversion = bass === null ? 0 : tones.indexOf(bass);
      if (bass !== null && inversion < 0) continue;
      found.push({
        rootPc, quality, inversion,
        name: chordName(rootPc, quality, { bassPc: bass }),
        label: nameForPc(rootPc) + ' ' + CHORDS[quality].label,
        score: (bass !== null && rootPc === bass ? 0 : 100)
          + inversion * 10 + QUALITY_ORDER.indexOf(quality),
      });
    }
  }
  return found.sort((a, b) => a.score - b.score)
    .map(({ score, ...rest }) => rest);
}

const SUFFIX_TO_QUALITY = {
  '': 'mayor', maj: 'mayor', M: 'mayor', m: 'minor', min: 'minor', '-': 'minor',
  dim: 'dim', '°': 'dim', aug: 'aug', '+': 'aug', sus4: 'sus4', sus: 'sus4',
  sus2: 'sus2', 7: '7', maj7: 'maj7', M7: 'maj7', m7: 'm7', min7: 'm7',
  m7b5: 'm7b5', 'ø7': 'm7b5', dim7: 'dim7', '°7': 'dim7', mMaj7: 'mMaj7',
  mmaj7: 'mMaj7', 6: '6', m6: 'm6', add9: 'add9', 9: '9',
};

/** Parse simbol akor: "Am7", "F#dim", "Bb", "G/B". null kalau tidak dikenal. */
function parseChordSymbol(text) {
  const m = /^([A-Ga-g])(#|b)?([^/]*)(?:\/([A-Ga-g])(#|b)?)?$/.exec(String(text).trim());
  if (!m) return null;
  const quality = SUFFIX_TO_QUALITY[m[3]];
  if (!quality) return null;
  const root = parseNoteName(m[1] + (m[2] || ''));
  const bass = m[4] ? parseNoteName(m[4] + (m[5] || '')) : null;
  return {
    rootPc: root.pc, quality,
    bassPc: bass ? bass.pc : null,
    preferFlat: m[2] === 'b' || (m[5] === 'b'),
  };
}

/** Parse "C Am F G" / "C, Am, F, G" / "C | Am | F | G". */
function parseProgressionText(text) {
  const tokens = String(text).split(/[\s,|]+/).filter(Boolean);
  const chords = [];
  const errors = [];
  for (const tok of tokens) {
    const c = parseChordSymbol(tok);
    if (c) chords.push(c); else errors.push(tok);
  }
  return { chords, errors };
}

const formatChord = (c) =>
  chordName(c.rootPc, c.quality, { bassPc: c.bassPc, preferFlat: c.preferFlat });
const formatProgression = (chords) => chords.map(formatChord).join(' ');

const transposeChords = (chords, semitones) => chords.map((c) => ({
  ...c,
  rootPc: mod12(c.rootPc + semitones),
  bassPc: c.bassPc === null || c.bassPc === undefined ? null : mod12(c.bassPc + semitones),
}));

/* ---------------- Harmoni diatonik & angka Romawi ---------------- */
const MODE_STEPS = { mayor: SCALES.mayor.steps, minor: SCALES.minor.steps };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const FUNCTIONS = {
  mayor: ['Tonika', 'Subdominan', 'Tonika', 'Subdominan', 'Dominan', 'Tonika', 'Dominan'],
  minor: ['Tonika', 'Subdominan', 'Tonika', 'Subdominan', 'Dominan', 'Subdominan', 'Dominan'],
};

function qualityFromIntervals(rel) {
  const key = [...rel].sort((a, b) => a - b).join(',');
  for (const q of QUALITY_ORDER) {
    if ([...CHORDS[q].intervals].sort((a, b) => a - b).join(',') === key) return q;
  }
  return null;
}

/** Akor triad + seventh diatonik untuk kunci mayor/minor natural. */
function diatonicChords(rootName, mode) {
  const notes = scaleNotes(rootName, mode);
  if (!notes) return [];
  const pcs = notes.map((n) => n.pc);
  return notes.map((note, i) => {
    const stack = (count) => Array.from({ length: count },
      (_, k) => pcs[(i + k * 2) % 7]);
    const rel = (arr) => arr.map((pc) => mod12(pc - note.pc));
    const quality = qualityFromIntervals(rel(stack(3)));
    const quality7 = qualityFromIntervals(rel(stack(4)));
    return {
      degree: i + 1, rootPc: note.pc, rootName: note.name, quality, quality7,
      roman: romanFor(note.pc, quality, ROOTS.find((r) => r.name === rootName).pc, mode).roman,
      fn: FUNCTIONS[mode][i],
    };
  });
}

function romanFor(rootPc, quality, keyRootPc, mode) {
  const steps = MODE_STEPS[mode] || MODE_STEPS.mayor;
  const interval = mod12(rootPc - keyRootPc);
  let degree = steps.indexOf(interval) + 1;
  let prefix = '';
  if (degree === 0) { // kromatik: bX atau #X relatif derajat terdekat
    const flatIdx = steps.findIndex((s) => mod12(s - 1) === interval);
    const sharpIdx = steps.findIndex((s) => mod12(s + 1) === interval);
    if (flatIdx >= 0) { degree = flatIdx + 1; prefix = '♭'; }
    else if (sharpIdx >= 0) { degree = sharpIdx + 1; prefix = '♯'; }
    else degree = 1;
  }
  const minorish = ['minor', 'dim', 'm7', 'm7b5', 'dim7', 'm6', 'mMaj7'].includes(quality);
  let roman = ROMAN[degree - 1];
  if (minorish) roman = roman.toLowerCase();
  if (quality === 'dim' || quality === 'dim7') roman += '°';
  if (quality === 'm7b5') roman += 'ø';
  if (quality === 'aug') roman += '+';
  if (['7', 'maj7', 'm7', 'm7b5', 'dim7', 'mMaj7', '9'].includes(quality)) roman += '7';
  if (quality === '6' || quality === 'm6') roman += '6';
  if (quality === 'sus4' || quality === 'sus2') roman += quality;
  if (quality === 'add9') roman += 'add9';
  return {
    roman: prefix + roman, degree, chromatic: prefix !== '',
    fn: FUNCTIONS[mode === 'minor' ? 'minor' : 'mayor'][degree - 1],
  };
}

function detectCadence(degrees) {
  if (degrees.length < 2) return null;
  const [a, b] = degrees.slice(-2);
  if (a === 5 && b === 1) return { id: 'autentik', label: 'Kadensa autentik (V–I) — penutup paling tegas' };
  if (a === 4 && b === 1) return { id: 'plagal', label: 'Kadensa plagal (IV–I) — penutup lembut ala “amin”' };
  if (a === 5 && b === 6) return { id: 'tipuan', label: 'Kadensa tipuan (V–vi) — ekspektasi pulang dibelokkan' };
  if (b === 5) return { id: 'setengah', label: 'Kadensa setengah (…–V) — menggantung, minta dilanjutkan' };
  if (a === 2 && b === 5) return { id: 'ii-v', label: 'Gerak ii–V — persiapan dominan, khas jazz' };
  return { id: 'terbuka', label: 'Belum ada kadensa baku di dua akor terakhir' };
}

function analyzeProgression(chords, keyRootPc, mode) {
  const rows = chords.map((c) => ({
    chord: c, name: formatChord(c),
    ...romanFor(c.rootPc, c.quality, keyRootPc, mode),
  }));
  const fnCounts = { Tonika: 0, Subdominan: 0, Dominan: 0 };
  rows.forEach((r) => { fnCounts[r.fn] += 1; });
  return {
    rows, fnCounts,
    chromatic: rows.filter((r) => r.chromatic).length,
    cadence: detectCadence(rows.map((r) => r.degree)),
  };
}

const NEXT_MOVES = {
  1: [[4, 'bergerak ke subdominan, membuka cerita'], [5, 'naik ke dominan, membangun ketegangan'],
      [6, 'turun ke vi, nuansa lebih sendu'], [2, 'ke ii sebagai persiapan dominan']],
  2: [[5, 'ii–V, gerak harmoni terkuat'], [1, 'kembali pulang lebih awal']],
  3: [[6, 'iii–vi, rantai turun sepertiga'], [4, 'ke IV, tetap terang']],
  4: [[5, 'IV–V, menanjak menuju klimaks'], [1, 'kadensa plagal, pulang lembut'],
      [2, 'IV–ii, memutar sebelum dominan']],
  5: [[1, 'resolusi V–I, pulang tuntas'], [6, 'kadensa tipuan V–vi, kejutan sendu']],
  6: [[4, 'vi–IV, pola pop paling umum'], [2, 'vi–ii, menuju ii–V'], [5, 'vi–V, dorongan langsung']],
  7: [[1, 'vii°–I, resolusi tegang ke tonika'], [3, 'vii°–iii, resolusi lembut']],
};

/** Saran akor berikutnya berdasarkan derajat akor terakhir. */
function suggestNext(chords, keyRootPc, mode, rootName) {
  const diatonic = diatonicChords(rootName, mode);
  if (!diatonic.length) return [];
  if (!chords.length) {
    return [{ degree: 1, chord: { rootPc: diatonic[0].rootPc, quality: diatonic[0].quality, bassPc: null },
      name: chordName(diatonic[0].rootPc, diatonic[0].quality), roman: diatonic[0].roman,
      reason: 'mulai dari tonika, rumah harmoninya' }];
  }
  const last = romanFor(chords[chords.length - 1].rootPc, chords[chords.length - 1].quality, keyRootPc, mode);
  return (NEXT_MOVES[last.degree] || []).map(([degree, reason]) => {
    const d = diatonic[degree - 1];
    return {
      degree, reason, roman: d.roman,
      chord: { rootPc: d.rootPc, quality: d.quality, bassPc: null },
      name: chordName(d.rootPc, d.quality, { preferFlat: rootName.includes('b') }),
    };
  });
}

/* ---------------- Voice leading (DP inversi) ---------------- */
function voicingsFor(chord) {
  const tones = chordPcs(chord.rootPc, chord.quality);
  const seen = new Set();
  const out = [];
  for (let rot = 0; rot < tones.length; rot += 1) {
    const seq = tones.slice(rot).concat(tones.slice(0, rot));
    let start = 50;
    while (mod12(start) !== seq[0]) start += 1;
    for (const shift of [-12, 0]) {
      const notes = [start + shift];
      for (let i = 1; i < seq.length; i += 1) {
        let n = notes[i - 1] + 1;
        while (mod12(n) !== seq[i]) n += 1;
        notes.push(n);
      }
      if (notes[0] < 43 || notes[notes.length - 1] > 77) continue;
      const key = notes.join(',');
      if (!seen.has(key)) { seen.add(key); out.push(notes); }
    }
  }
  return out;
}

function movementCost(a, b) {
  const n = Math.max(a.length, b.length);
  let cost = Math.abs(a.length - b.length) * 6;
  for (let i = 0; i < n; i += 1) {
    const x = a[Math.min(i, a.length - 1)];
    const y = b[Math.min(i, b.length - 1)];
    cost += Math.abs(x - y);
  }
  return cost;
}

/**
 * Pilih inversi/oktaf tiap akor yang meminimalkan total gerak suara
 * (program dinamis atas semua voicing). Bass slash dihormati sebagai
 * nada terendah bila ada di akor.
 */
function smoothVoiceLeading(chords) {
  if (!chords.length) return { voicings: [], totalCost: 0, naiveCost: 0 };
  const options = chords.map((c) => {
    let vs = voicingsFor(c);
    if (c.bassPc !== null && c.bassPc !== undefined) {
      const withBass = vs.filter((v) => mod12(v[0]) === mod12(c.bassPc));
      if (withBass.length) vs = withBass;
    }
    return vs;
  });
  let dp = options[0].map(() => 0);
  const parents = [];
  for (let i = 1; i < chords.length; i += 1) {
    const next = [];
    const par = [];
    options[i].forEach((v) => {
      let best = Infinity; let bestJ = 0;
      options[i - 1].forEach((u, j) => {
        const c = dp[j] + movementCost(u, v);
        if (c < best) { best = c; bestJ = j; }
      });
      next.push(best); par.push(bestJ);
    });
    dp = next; parents.push(par);
  }
  let idx = dp.indexOf(Math.min(...dp));
  const totalCost = dp[idx];
  const voicings = new Array(chords.length);
  for (let i = chords.length - 1; i >= 0; i -= 1) {
    voicings[i] = options[i][idx];
    if (i > 0) idx = parents[i - 1][idx];
  }
  const naive = chords.map((c) => voicingsFor(c).find((v) => mod12(v[0]) === mod12(c.rootPc) && v[0] >= 55)
    || voicingsFor(c)[0]);
  let naiveCost = 0;
  for (let i = 1; i < naive.length; i += 1) naiveCost += movementCost(naive[i - 1], naive[i]);
  return { voicings, totalCost, naiveCost };
}

/* ---------------- Circle of fifths ---------------- */
const CIRCLE = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
function circleInfo(rootName) {
  const idx = CIRCLE.indexOf(rootName);
  if (idx < 0) return null;
  const pc = ROOTS.find((r) => r.name === rootName).pc;
  const relMinorPc = mod12(pc + 9);
  const accidentals = idx <= 6 ? idx : idx - 12; // + kres, − mol
  return {
    index: idx, accidentals,
    relativeMinor: nameForPc(relMinorPc, accidentals < 0) + 'm',
    dominant: CIRCLE[(idx + 1) % 12],
    subdominant: CIRCLE[(idx + 11) % 12],
  };
}

/* ---------------- Contoh progresi ---------------- */
const SAMPLES = [
  { id: 'pop', label: 'Pop ceria I–V–vi–IV', mode: 'mayor', degrees: [[1, null], [5, null], [6, null], [4, null]] },
  { id: 'galau', label: 'Galau vi–IV–I–V', mode: 'mayor', degrees: [[6, null], [4, null], [1, null], [5, null]] },
  { id: 'jazz', label: 'Jazz ii7–V7–Imaj7', mode: 'mayor', degrees: [[2, 'm7'], [5, '7'], [1, 'maj7']] },
  { id: 'andalusia', label: 'Andalusia i–♭VII–♭VI–V', mode: 'minor', degrees: [[1, null], [7, 'mayor'], [6, 'mayor'], [5, 'mayor']] },
  { id: 'blues', label: 'Blues 12-bar ringkas I7–IV7–V7', mode: 'mayor', degrees: [[1, '7'], [4, '7'], [1, '7'], [5, '7'], [4, '7'], [1, '7']] },
  { id: 'pachelbel', label: 'Canon I–V–vi–iii–IV–I–IV–V', mode: 'mayor', degrees: [[1, null], [5, null], [6, null], [3, null], [4, null], [1, null], [4, null], [5, null]] },
];

function sampleProgression(sampleId, rootName) {
  const s = SAMPLES.find((x) => x.id === sampleId);
  if (!s) return null;
  const diatonic = diatonicChords(rootName, s.mode);
  return {
    mode: s.mode,
    chords: s.degrees.map(([degree, quality]) => ({
      rootPc: diatonic[degree - 1].rootPc,
      quality: quality || diatonic[degree - 1].quality,
      bassPc: null, preferFlat: rootName.includes('b'),
    })),
  };
}

/* ---------------- Latihan telinga ---------------- */
const INTERVALS = ['Unison', 'Sekon minor', 'Sekon mayor', 'Terts minor', 'Terts mayor',
  'Kuart sempurna', 'Triton', 'Kuint sempurna', 'Sekst minor', 'Sekst mayor',
  'Septim minor', 'Septim mayor', 'Oktaf'];
const INTERVAL_LEVELS = { 1: [0, 4, 5, 7, 12], 2: [2, 3, 4, 5, 7, 9, 12], 3: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
const CHORD_LEVELS = {
  1: ['mayor', 'minor'],
  2: ['mayor', 'minor', 'dim', 'aug', 'sus4'],
  3: ['mayor', 'minor', 'dim', '7', 'maj7', 'm7', 'm7b5'],
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickOptions(pool, answer, rng, count = 4) {
  const others = shuffled(pool.filter((x) => x !== answer), rng).slice(0, count - 1);
  return shuffled([answer, ...others], rng);
}

function intervalQuestion(rng, level = 1) {
  const pool = INTERVAL_LEVELS[level] || INTERVAL_LEVELS[1];
  const semis = pool[Math.floor(rng() * pool.length)];
  const rootMidi = 55 + Math.floor(rng() * 10);
  return {
    type: 'interval', semis, rootMidi, notes: [rootMidi, rootMidi + semis],
    answer: INTERVALS[semis],
    options: pickOptions(pool.map((s) => INTERVALS[s]), INTERVALS[semis], rng),
  };
}

function chordQuestion(rng, level = 1) {
  const pool = CHORD_LEVELS[level] || CHORD_LEVELS[1];
  const quality = pool[Math.floor(rng() * pool.length)];
  const rootPc = Math.floor(rng() * 12);
  let rootMidi = 60 + rootPc; // pc nada dasar harus sama dengan rootPc
  if (rootMidi > 67) rootMidi -= 12;
  return {
    type: 'akor', quality, rootPc,
    notes: CHORDS[quality].intervals.map((i) => rootMidi + i),
    answer: CHORDS[quality].label,
    options: pickOptions(pool.map((q) => CHORDS[q].label), CHORDS[quality].label, rng),
  };
}

function quizStats(history) {
  const total = history.length;
  const correct = history.filter((h) => h.correct).length;
  let streak = 0; let best = 0;
  for (const h of history) { streak = h.correct ? streak + 1 : 0; best = Math.max(best, streak); }
  const byType = {};
  for (const h of history) {
    byType[h.type] = byType[h.type] || { total: 0, correct: 0 };
    byType[h.type].total += 1;
    if (h.correct) byType[h.type].correct += 1;
  }
  return { total, correct, accuracy: total ? correct / total : 0, bestStreak: best, byType };
}

/* ---------------- Koleksi tersimpan: validasi & pencarian ---------------- */
function validateSaved(data) {
  if (!Array.isArray(data)) return { ok: false, error: 'Data harus berupa array progresi.' };
  const items = [];
  for (const [i, item] of data.entries()) {
    if (!item || typeof item.name !== 'string' || !item.name.trim()
      || !Array.isArray(item.chords) || !item.chords.length) {
      return { ok: false, error: `Entri ke-${i + 1} tidak valid (nama/akor kosong).` };
    }
    for (const c of item.chords) {
      if (!c || !Number.isInteger(c.rootPc) || c.rootPc < 0 || c.rootPc > 11 || !CHORDS[c.quality]) {
        return { ok: false, error: `Entri “${item.name}” punya akor tidak dikenal.` };
      }
    }
    items.push({
      id: String(item.id || `impor-${i}`), name: item.name.trim(),
      tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
      keyRoot: ROOTS.some((r) => r.name === item.keyRoot) ? item.keyRoot : 'C',
      mode: item.mode === 'minor' ? 'minor' : 'mayor',
      chords: item.chords.map((c) => ({
        rootPc: c.rootPc, quality: c.quality,
        bassPc: Number.isInteger(c.bassPc) ? mod12(c.bassPc) : null,
        preferFlat: !!c.preferFlat,
      })),
      createdAt: Number(item.createdAt) || Date.now(),
    });
  }
  return { ok: true, items };
}

function searchSaved(items, query, sort = 'baru') {
  const q = String(query || '').trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (!q) return true;
    const hay = [item.name, item.tags.join(' '), formatProgression(item.chords),
      item.keyRoot, item.mode].join(' ').toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  });
  const sorted = [...filtered];
  if (sort === 'nama') sorted.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'panjang') sorted.sort((a, b) => b.chords.length - a.chords.length);
  else sorted.sort((a, b) => b.createdAt - a.createdAt);
  return sorted;
}

const api = {
  SHARP, FLAT, ROOTS, SCALES, CHORDS, SAMPLES, INTERVALS,
  mod12, nameForPc, midiToFreq, midiName, parseNoteName, scaleNotes,
  chordPcs, chordName, detectChord, parseChordSymbol, parseProgressionText,
  formatChord, formatProgression, transposeChords, diatonicChords, romanFor,
  detectCadence, analyzeProgression, suggestNext, voicingsFor, movementCost,
  smoothVoiceLeading, circleInfo, CIRCLE, sampleProgression, mulberry32,
  intervalQuestion, chordQuestion, quizStats, validateSaved, searchSaved,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.NadaCore = api;
