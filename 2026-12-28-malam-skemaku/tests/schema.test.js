'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/schema.js');

const fd = (lhs, rhs) => ({ lhs: lhs.split(','), rhs: rhs.split(',') });
const sorted = (a) => a.slice().sort();

test('parseAttrs & parseFDs: panah varian, komentar, error per baris', () => {
  assert.deepEqual(S.parseAttrs('a, b  c;a'), ['a', 'b', 'c']);
  const ok = S.parseFDs('# komentar\nnim -> nama\nkode => mk, dosen\nx → y', ['nim', 'nama', 'kode', 'mk', 'dosen', 'x', 'y']);
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.fds.length, 3);
  const bad = S.parseFDs('nim nama\nnim -> asing\n-> nilai', ['nim', 'nama', 'nilai']);
  assert.equal(bad.fds.length, 0);
  assert.equal(bad.errors.length, 3);
});

test('dedupeFDs membuang FD trivial dan duplikat', () => {
  const out = S.dedupeFDs([fd('a', 'a,b'), fd('a', 'b'), fd('a', 'a')], ['a', 'b']);
  assert.deepEqual(out, [{ lhs: ['a'], rhs: ['b'] }]);
});

test('closure berantai dan closureSteps urut', () => {
  const fds = [fd('a', 'b'), fd('b', 'c'), fd('c,d', 'e')];
  assert.deepEqual(sorted(S.closure(['a'], fds)), ['a', 'b', 'c']);
  assert.deepEqual(sorted(S.closure(['a', 'd'], fds)), ['a', 'b', 'c', 'd', 'e']);
  const steps = S.closureSteps(['a', 'd'], fds, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(steps.steps.length, 3);
  assert.deepEqual(steps.steps[2].added, ['e']);
});

test('candidateKeys: kunci komposit klasik nilai kuliah', () => {
  const p = S.PRESETS[0];
  assert.deepEqual(S.candidateKeys(p.attrs, p.fds), [['nim', 'kode_mk']]);
});

test('candidateKeys: dua kunci pada kasus BCNF vs 3NF', () => {
  const p = S.PRESETS.find((x) => x.id === 'bcnf-vs-3nf');
  const keys = S.candidateKeys(p.attrs, p.fds).map((k) => k.join('+')).sort();
  assert.deepEqual(keys, ['mahasiswa+dosen', 'mahasiswa+mata_kuliah']);
});

test('candidateKeys tanpa FD = semua atribut; atribut tak pernah di RHS wajib masuk', () => {
  assert.deepEqual(S.candidateKeys(['a', 'b', 'c'], []), [['a', 'b', 'c']]);
  assert.deepEqual(S.candidateKeys(['a', 'b', 'c'], [fd('a', 'b')]), [['a', 'c']]);
});

test('candidateKeys tidak mengembalikan superset kunci lain', () => {
  const keys = S.candidateKeys(['a', 'b', 'c'], [fd('a', 'b,c'), fd('b', 'a')]);
  assert.deepEqual(keys.map((k) => k.join('')).sort(), ['a', 'b']);
});

test('minimalCover: atribut LHS berlebih dibuang', () => {
  // a->b, ab->c  =>  a->b, a->c
  const cover = S.minimalCover(['a', 'b', 'c'], [fd('a', 'b'), fd('a,b', 'c')]);
  // b berlebih di LHS ab->c; hasilnya digabung per LHS: a -> b, c
  assert.deepEqual(cover.map(S.formatFD), ['a -> b, c']);
});

test('minimalCover: FD redundan dibuang, ekuivalen closure-nya', () => {
  const attrs = ['a', 'b', 'c'];
  const fds = [fd('a', 'b'), fd('b', 'c'), fd('a', 'c')];
  const cover = S.minimalCover(attrs, fds);
  assert.deepEqual(cover.map(S.formatFD).sort(), ['a -> b', 'b -> c']);
  for (const seed of [['a'], ['b'], ['c'], ['a', 'b']]) {
    assert.deepEqual(sorted(S.closure(seed, cover)), sorted(S.closure(seed, fds)));
  }
});

test('analisis NF: nilai kuliah 1NF dengan dependensi parsial terdeteksi', () => {
  const p = S.PRESETS[0];
  const a = S.analyze(p.attrs, p.fds);
  assert.equal(a.highest, '1NF');
  assert.equal(a.forms['2NF'].ok, false);
  const deps = a.forms['2NF'].violations.map((v) => v.dependent).sort();
  assert.deepEqual(deps, ['dosen', 'nama_mhs', 'nama_mk'].sort());
  assert.deepEqual(a.prime, ['nim', 'kode_mk']);
});

test('analisis NF: karyawan 2NF (transitif), produk BCNF, kasus dosen 3NF bukan BCNF', () => {
  const byId = (id) => S.PRESETS.find((p) => p.id === id);
  assert.equal(S.analyze(byId('karyawan').attrs, byId('karyawan').fds).highest, '2NF');
  assert.equal(S.analyze(byId('sudah-bcnf').attrs, byId('sudah-bcnf').fds).highest, 'BCNF');
  const kasus = S.analyze(byId('bcnf-vs-3nf').attrs, byId('bcnf-vs-3nf').fds);
  assert.equal(kasus.highest, '3NF');
  assert.equal(kasus.forms.BCNF.violations.length, 1);
  assert.equal(kasus.forms['3NF'].ok, true);
});

test('dependensi parsial tersirat (lewat rantai) tetap tertangkap 2NF', () => {
  // kunci {a,d}; a->b, b->c (c non-prima): a menentukan c secara tersirat.
  const a = S.analyze(['a', 'b', 'c', 'd'], [fd('a', 'b'), fd('b', 'c'), fd('a,d', 'b')]);
  assert.deepEqual(a.keys, [['a', 'd']]);
  assert.equal(a.forms['2NF'].ok, false);
  assert.ok(a.forms['2NF'].violations.some((v) => v.dependent === 'c'));
});

test('sintesis 3NF nilai kuliah: 3 relasi, lossless, semua FD terjaga', () => {
  const p = S.PRESETS[0];
  const a = S.analyze(p.attrs, p.fds);
  assert.equal(a.synthesis3NF.relations.length, 3);
  assert.equal(a.synthesis3NF.chase.lossless, true);
  assert.ok(a.synthesis3NF.preservation.every((x) => x.preserved));
  const union = new Set(a.synthesis3NF.relations.flatMap((r) => r.attrs));
  assert.deepEqual(sorted([...union]), sorted(p.attrs));
});

test('sintesis 3NF menambahkan relasi kunci bila minimal cover tidak memuatnya', () => {
  // a->b pada {a,b,c}: cover hanya {a,b}; kunci {a,c} harus ditambahkan.
  const rels = S.synthesize3NF(['a', 'b', 'c'], [fd('a', 'b')]);
  const sets = rels.map((r) => r.attrs.join(',')).sort();
  assert.deepEqual(sets, ['a,b', 'a,c']);
});

test('dekomposisi BCNF kasus dosen: lossless tetapi FD mahasiswa,mk->dosen hilang', () => {
  const p = S.PRESETS.find((x) => x.id === 'bcnf-vs-3nf');
  const a = S.analyze(p.attrs, p.fds);
  assert.equal(a.bcnf.relations.length, 2);
  assert.equal(a.bcnf.chase.lossless, true);
  const lost = a.bcnf.preservation.filter((x) => !x.preserved).map((x) => S.formatFD(x.fd));
  assert.deepEqual(lost, ['mahasiswa, mata_kuliah -> dosen']);
});

test('semua preset: sintesis 3NF & BCNF lossless, relasi BCNF bebas pelanggaran', () => {
  for (const p of S.PRESETS) {
    const a = S.analyze(p.attrs, p.fds);
    assert.equal(a.synthesis3NF.chase.lossless, true, p.id + ' sintesis lossless');
    assert.equal(a.bcnf.chase.lossless, true, p.id + ' BCNF lossless');
    assert.ok(a.synthesis3NF.preservation.every((x) => x.preserved), p.id + ' sintesis menjaga FD');
    for (const rel of a.bcnf.relations) {
      assert.equal(S.findBCNFViolation(rel.attrs, p.fds, p.attrs), null,
        p.id + ' ' + rel.name + ' harus BCNF');
    }
    // setiap relasi hasil punya minimal satu kunci
    for (const rel of [...a.synthesis3NF.relations, ...a.bcnf.relations]) {
      assert.ok(rel.keys.length >= 1, p.id + ' ' + rel.name + ' punya kunci');
    }
  }
});

test('chase menolak dekomposisi yang tidak lossless', () => {
  // R(a,b,c), a->b. Dekomposisi {a,c},{b,c}: join pada c tidak dijamin -> lossy.
  const res = S.chase(['a', 'b', 'c'], [fd('a', 'b')], [['a', 'c'], ['b', 'c']]);
  assert.equal(res.lossless, false);
  const good = S.chase(['a', 'b', 'c'], [fd('a', 'b')], [['a', 'b'], ['a', 'c']]);
  assert.equal(good.lossless, true);
});

test('dependencyPreservation: algoritma closure terproyeksi', () => {
  const fds = [fd('a', 'b'), fd('b', 'c')];
  const kept = S.dependencyPreservation(['a', 'b', 'c'], fds, [['a', 'b'], ['b', 'c']]);
  assert.ok(kept.every((x) => x.preserved));
  const lost = S.dependencyPreservation(['a', 'b', 'c'], fds, [['a', 'c'], ['b', 'c']]);
  assert.equal(lost.find((x) => x.fd.rhs[0] === 'b').preserved, false);
});

test('relationKeys sub-relasi memakai closure global', () => {
  const fds = [fd('a', 'b'), fd('b', 'c')];
  assert.deepEqual(S.relationKeys(['a', 'b'], fds, ['a', 'b', 'c']), [['a']]);
  assert.deepEqual(S.relationKeys(['b', 'c'], fds, ['a', 'b', 'c']), [['b']]);
});

test('skor kesehatan: BCNF 100, skema berantakan lebih rendah, selalu 5..100', () => {
  for (const p of S.PRESETS) {
    const a = S.analyze(p.attrs, p.fds);
    assert.ok(a.score >= 5 && a.score <= 100, p.id);
  }
  const rapi = S.PRESETS.find((p) => p.id === 'sudah-bcnf');
  assert.equal(S.analyze(rapi.attrs, rapi.fds).score, 100);
  assert.ok(S.analyze(S.PRESETS[0].attrs, S.PRESETS[0].fds).score < 60);
});

test('validateSchema menangkap atribut asing dan batas 16', () => {
  assert.ok(S.validateSchema(['a'], []).length > 0);
  assert.ok(S.validateSchema(['a', 'b'], [fd('a', 'z')]).length > 0);
  const many = Array.from({ length: 17 }, (_, i) => 'a' + i);
  assert.ok(S.validateSchema(many, []).length > 0);
  assert.deepEqual(S.validateSchema(['a', 'b'], [fd('a', 'b')]), []);
});

test('ekspor/impor JSON round-trip dan impor rusak ditolak', () => {
  const p = S.PRESETS[1];
  const back = S.importSchema(JSON.parse(JSON.stringify(S.exportSchema(p.name, p.attrs, p.fds))));
  assert.deepEqual(back.attrs, p.attrs);
  assert.deepEqual(back.fds, S.dedupeFDs(p.fds, p.attrs));
  assert.throws(() => S.importSchema(null));
  assert.throws(() => S.importSchema({ attrs: ['a'] }));
  assert.throws(() => S.importSchema({ attrs: ['a', 'b'], fds: [{ lhs: ['a'], rhs: ['z'] }] }));
});

test('reportMarkdown memuat kunci, NF, dekomposisi, dan FD hilang', () => {
  const p = S.PRESETS.find((x) => x.id === 'bcnf-vs-3nf');
  const md = S.reportMarkdown(p.name, p.attrs, p.fds);
  assert.match(md, /Candidate key: \{mahasiswa, dosen\}/);
  assert.match(md, /Bentuk normal tertinggi: \*\*3NF\*\*/);
  assert.match(md, /FD yang hilang di BCNF: mahasiswa, mata_kuliah -> dosen/);
  assert.match(md, /## Sintesis 3NF \(lossless: ya\)/);
});

test('isSuperkey dan closure himpunan kosong', () => {
  const fds = [fd('a', 'b')];
  assert.equal(S.isSuperkey(['a', 'b'], fds, ['a']), true);
  assert.equal(S.isSuperkey(['a', 'b'], fds, ['b']), false);
  assert.deepEqual(S.closure([], fds), []);
});

test('preset valid semua dan analisisnya konsisten (NF tertinggi vs pelanggaran)', () => {
  for (const p of S.PRESETS) {
    assert.deepEqual(S.validateSchema(p.attrs, p.fds), [], p.id);
    const a = S.analyze(p.attrs, p.fds);
    if (a.highest === 'BCNF') assert.equal(a.forms.BCNF.ok, true, p.id);
    if (a.highest === '3NF') { assert.equal(a.forms['3NF'].ok, true); assert.equal(a.forms.BCNF.ok, false); }
    if (a.highest === '2NF') { assert.equal(a.forms['2NF'].ok, true); assert.equal(a.forms['3NF'].ok, false); }
    if (a.highest === '1NF') assert.equal(a.forms['2NF'].ok, false, p.id);
    assert.ok(a.insights.length >= 2, p.id + ' insight');
  }
});
