'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');
const M = require('../js/minimize.js');

test('precedence: & mengikat lebih kuat dari |, ! paling kuat', () => {
  assert.equal(L.pretty(L.parse('A | B & !C')), 'A ∨ B ∧ ¬C');
  assert.equal(L.evaluate(L.parse('1 | 0 & 0'), {}), true);
});

test('implikasi asosiatif kanan', () => {
  const ast = L.parse('A -> B -> C');
  // A=1,B=1,C=0: kanan: 1->(1->0)=0 ; kiri: (1->1)->0=0 ; pembeda A=0,B=1,C=0: kanan 0->0=1, kiri (0->1)->0=0
  assert.equal(L.evaluate(ast, { A: false, B: true, C: false }), true);
});

test('kata Indonesia dan unicode diterima', () => {
  assert.equal(L.compare(L.parse('A dan tidak B'), L.parse('A ∧ ¬B')).equivalent, true);
});

test('error parse membawa posisi', () => {
  assert.throws(() => L.parse('A &'), (e) => e instanceof L.ParseError && e.pos === 3);
  assert.throws(() => L.parse('(A | B'), /Kurung tutup/);
  assert.throws(() => L.parse('A B'), /operator hilang/);
  assert.throws(() => L.parse(''), /kosong/);
});

test('klasifikasi tautologi, kontradiksi, kontingen', () => {
  assert.equal(L.classify(L.parse('((A -> B) & A) -> B')).kind, 'tautologi');
  assert.equal(L.classify(L.parse('A & !A')).kind, 'kontradiksi');
  const c = L.classify(L.parse('A & B'));
  assert.equal(c.kind, 'kontingen'); assert.equal(c.trueCount, 1); assert.equal(c.total, 4);
});

test('tabel kebenaran punya kolom sub-rumus', () => {
  const t = L.truthTable(L.parse('(A -> B) & A'));
  assert.deepEqual(t.vars, ['A', 'B']);
  assert.ok(t.subs.some(s => s.label === 'A → B'));
  assert.equal(t.rows.length, 4);
});

test('ekuivalensi De Morgan & contoh pembeda', () => {
  assert.equal(L.compare(L.parse('!(A & B)'), L.parse('!A | !B')).equivalent, true);
  const c = L.compare(L.parse('A -> B'), L.parse('B -> A'));
  assert.equal(c.equivalent, false);
  assert.notEqual(c.counterexample.a, c.counterexample.b);
});

test('implikasi satu arah terdeteksi', () => {
  const c = L.compare(L.parse('A & B'), L.parse('A | B'));
  assert.equal(c.aImpliesB, true); assert.equal(c.bImpliesA, false);
});

test('DNF/CNF kanonik xor', () => {
  assert.equal(L.canonicalDNF(L.parse('A ^ B')), '(¬A ∧ B) ∨ (A ∧ ¬B)');
  assert.equal(L.canonicalCNF(L.parse('A ^ B')), '(A ∨ B) ∧ (¬A ∨ ¬B)');
  assert.deepEqual(L.minterms(L.parse('A ^ B')).terms, [1, 2]);
  assert.deepEqual(L.maxterms(L.parse('A ^ B')).terms, [0, 3]);
});

test('NNF mendorong negasi ke daun dan ekuivalen', () => {
  for (const src of ['!(A -> B)', '!(A <-> B)', '!!A', '!(A | (B & !C))']) {
    const ast = L.parse(src), nnf = L.toNNF(ast);
    assert.equal(L.compare(ast, nnf).equivalent, true, src);
    assert.ok(!/[→↔]/.test(L.pretty(nnf)), src);
  }
});

test('QMC: distributif jadi A∧B ∨ A∧C', () => {
  const ast = L.parse('(A & B) | (A & C)');
  const sop = M.minimizeSOP(['A', 'B', 'C'], L.minterms(ast).terms, []);
  assert.equal(sop.termCount, 2); assert.equal(sop.literalTotal, 4);
  assert.equal(L.compare(ast, L.parse(sop.expression.replaceAll('¬', '!').replaceAll('∧', '&').replaceAll('∨', '|'))).equivalent, true);
});

test('QMC: konsensus menghilangkan suku redundan B∧C', () => {
  const ast = L.parse('(A & B) | (!A & C) | (B & C)');
  const sop = M.minimizeSOP(['A', 'B', 'C'], L.minterms(ast).terms, []);
  assert.equal(sop.termCount, 2);
  assert.ok(!sop.expression.includes('B∧C'));
});

test('QMC: mayoritas 3 suara = 3 suku 2 literal', () => {
  const ast = L.parse('(A & B) | (B & C) | (A & C)');
  const sop = M.minimizeSOP(['A', 'B', 'C'], L.minterms(ast).terms, []);
  assert.equal(sop.termCount, 3); assert.equal(sop.literalTotal, 6);
});

test("QMC don't-care memperkecil hasil", () => {
  // f = Σm(1,3) tanpa dc: ¬A∧C ; dengan dc(5,7) cukup C saja? m1=001,m3=011,m5=101,m7=111 -> C
  const plain = M.minimizeSOP(['A', 'B', 'C'], [1, 3], []);
  const withDc = M.minimizeSOP(['A', 'B', 'C'], [1, 3], [5, 7]);
  assert.equal(plain.literalTotal, 2);
  assert.equal(withDc.expression, 'C');
});

test('QMC konstanta 0 dan 1', () => {
  assert.equal(M.minimizeSOP(['A', 'B'], [], []).expression, '0');
  assert.equal(M.minimizeSOP(['A', 'B'], [0, 1, 2, 3], []).expression, '1');
});

test('POS minimal distributif = A ∧ (B ∨ C)', () => {
  const ast = L.parse('(A & B) | (A & C)');
  const pos = M.minimizePOS(['A', 'B', 'C'], L.maxterms(ast).terms, []);
  assert.equal(pos.expression, '(A) ∧ (B ∨ C)');
});

test('hasil minimisasi selalu ekuivalen (acak deterministik)', () => {
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let trial = 0; trial < 60; trial++) {
    const vars = ['A', 'B', 'C', 'D'];
    const terms = [];
    for (let m = 0; m < 16; m++) if (rnd() < 0.5) terms.push(m);
    const sop = M.minimizeSOP(vars, terms, []);
    if (sop.expression === '0') { assert.equal(terms.length, 0); continue; }
    if (sop.expression === '1') { assert.equal(terms.length, 16); continue; }
    const back = L.parse(sop.expression.replaceAll('¬', '!').replaceAll('∧', '&').replaceAll('∨', '|'));
    assert.deepEqual(L.minterms(back).terms.sort((a, b) => a - b), terms, sop.expression);
  }
});

test('prime implicant contoh buku teks Σm(0,1,2,5,6,7,8,9,10,14)', () => {
  const primes = M.primeImplicants([0, 1, 2, 5, 6, 7, 8, 9, 10, 14], [], 4);
  const terms = primes.map(p => M.implicantToTerm(p, ['A', 'B', 'C', 'D'])).sort();
  assert.ok(terms.includes('¬B∧¬C'));
  assert.ok(terms.includes('C∧¬D'));
  const sop = M.minimizeSOP(['A', 'B', 'C', 'D'], [0, 1, 2, 5, 6, 7, 8, 9, 10, 14], []);
  assert.equal(sop.termCount, 3);
});

test('Karnaugh 4 variabel urutan Gray dan grup menutup minterm', () => {
  const vars = ['A', 'B', 'C', 'D'];
  const terms = [0, 1, 2, 5, 6, 7, 8, 9, 10, 14];
  const sop = M.minimizeSOP(vars, terms, []);
  const km = M.karnaugh(vars, terms, [], sop.selected);
  assert.deepEqual(km.rowOrder, [0, 1, 3, 2]);
  assert.deepEqual(km.colOrder, [0, 1, 3, 2]);
  const covered = new Set(km.groups.flatMap(g => g.minterms));
  terms.forEach(m => assert.ok(covered.has(m), 'm' + m));
  assert.equal(M.karnaugh(['A'], [1], [], []), null);
});

test('variabel banyak ditolak untuk tabel, bukan diam-diam salah', () => {
  assert.throws(() => L.truthTable(L.parse('A&B&C&D&E&F&G&H&I')), /Terlalu banyak/);
});
