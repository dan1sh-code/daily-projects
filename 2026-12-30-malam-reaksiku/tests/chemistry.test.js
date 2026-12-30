import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFormula, molarMass, composition, hillFormula, empiricalFromPercent,
  molecularFormula, parseEquation, balanceEquation, limitingReagent,
  percentYield, atomEconomy, dilution, titrationPH, titrationSummary,
  titrationCurve, ChemError,
} from '../js/chemistry.js';
import { ELEMENTS, BY_SYMBOL } from '../js/elements.js';

const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

test('data unsur: 118 entri, simbol & nomor unik', () => {
  assert.equal(ELEMENTS.length, 118);
  assert.equal(new Set(ELEMENTS.map(e => e.symbol)).size, 118);
  assert.equal(new Set(ELEMENTS.map(e => e.number)).size, 118);
  assert.equal(BY_SYMBOL.get('Fe').name, 'Besi');
});

test('parser rumus: kurung bersarang dan hidrat', () => {
  assert.deepEqual([...parseFormula('Ca(OH)2')], [['Ca', 1], ['O', 2], ['H', 2]]);
  const alum = parseFormula('Al2(SO4)3');
  assert.equal(alum.get('Al'), 2); assert.equal(alum.get('S'), 3); assert.equal(alum.get('O'), 12);
  const hydrate = parseFormula('CuSO4·5H2O');
  assert.equal(hydrate.get('Cu'), 1); assert.equal(hydrate.get('H'), 10); assert.equal(hydrate.get('O'), 9);
  const prussian = parseFormula('Fe4[Fe(CN)6]3');
  assert.equal(prussian.get('Fe'), 7); assert.equal(prussian.get('C'), 18); assert.equal(prussian.get('N'), 18);
});

test('parser rumus: Co (kobalt) berbeda dari CO (karbon monoksida)', () => {
  assert.deepEqual([...parseFormula('Co').keys()], ['Co']);
  assert.deepEqual([...parseFormula('CO').keys()], ['C', 'O']);
});

test('parser rumus menolak unsur tak dikenal & kurung tak seimbang', () => {
  assert.throws(() => parseFormula('Xx2'), ChemError);
  assert.throws(() => parseFormula('Ca(OH2'), ChemError);
  assert.throws(() => parseFormula('H2O)'), ChemError);
  assert.throws(() => parseFormula(''), ChemError);
});

test('massa molar senyawa umum', () => {
  assert.ok(near(molarMass(parseFormula('H2O')), 18.015));
  assert.ok(near(molarMass(parseFormula('C6H12O6')), 180.16, 0.05));
  assert.ok(near(molarMass(parseFormula('CuSO4·5H2O')), 249.68, 0.05));
  assert.ok(near(molarMass(parseFormula('C8H10N4O2')), 194.19, 0.05)); // kafein
});

test('komposisi persen berjumlah 100 dan urutan menurun', () => {
  const comp = composition(parseFormula('H2SO4'));
  assert.ok(near(comp.reduce((s, c) => s + c.percent, 0), 100, 1e-9));
  assert.equal(comp[0].symbol, 'O');
  assert.ok(near(comp.find(c => c.symbol === 'S').percent, 32.69, 0.05));
});

test('rumus Hill: C dulu, H kedua', () => {
  assert.equal(hillFormula(parseFormula('H12C6O6')), 'C6H12O6');
  assert.equal(hillFormula(parseFormula('O4SNa2')), 'Na2O4S');
});

test('rumus empiris dari persen massa glukosa', () => {
  const emp = empiricalFromPercent({ C: 40.0, H: 6.7, O: 53.3 });
  assert.equal(hillFormula(emp), 'CH2O');
  assert.equal(hillFormula(molecularFormula(emp, 180.16)), 'C6H12O6');
});

test('rumus empiris dengan pengali pecahan (etana dari %C/%H)', () => {
  // C2H6: %C 79.9, %H 20.1 -> rasio 1 : 3 setelah dibagi
  const emp = empiricalFromPercent({ C: 79.89, H: 20.11 });
  assert.equal(hillFormula(emp), 'CH3');
});

test('penyetaraan: pembakaran metana & propana', () => {
  assert.deepEqual(balanceEquation('CH4 + O2 -> CO2 + H2O').coefficients, [1, 2, 1, 2]);
  assert.deepEqual(balanceEquation('C3H8 + O2 -> CO2 + H2O').coefficients, [1, 5, 3, 4]);
});

test('penyetaraan: reaksi sulit permanganat + HCl (koefisien 16)', () => {
  const b = balanceEquation('KMnO4 + HCl -> KCl + MnCl2 + Cl2 + H2O');
  assert.deepEqual(b.coefficients, [2, 16, 2, 2, 5, 8]);
  assert.ok(b.check.every(c => c.left === c.right));
});

test('penyetaraan: fotosintesis & aluminium sulfat berkurung', () => {
  assert.deepEqual(balanceEquation('CO2 + H2O -> C6H12O6 + O2').coefficients, [6, 6, 1, 6]);
  assert.deepEqual(balanceEquation('Al(OH)3 + H2SO4 -> Al2(SO4)3 + H2O').coefficients, [2, 3, 1, 6]);
});

test('penyetaraan mengabaikan koefisien lama & wujud (aq)/(g)', () => {
  assert.deepEqual(balanceEquation('2 H2(g) + O2(g) -> 2 H2O(l)').coefficients, [2, 1, 2]);
  assert.equal(parseEquation('NaOH(aq) + HCl(aq) -> NaCl(aq) + H2O(l)').reactants[0], 'NaOH');
});

test('penyetaraan menolak reaksi mustahil dan gabungan dua reaksi', () => {
  assert.throws(() => balanceEquation('H2 -> H2O'), ChemError); // O muncul dari nol
  assert.throws(() => balanceEquation('H2 + O2 -> H2O + H2O2'), ChemError); // 2 penyelesaian bebas
  assert.throws(() => balanceEquation('CH4 -> CO2 + H2'), ChemError); // koefisien negatif/nol
});

test('pereaksi pembatas: metana berlebih oksigen terbatas', () => {
  const b = balanceEquation('CH4 + O2 -> CO2 + H2O');
  // 16 g CH4 (1 mol) butuh 64 g O2; sediakan hanya 32 g O2 -> O2 pembatas
  const res = limitingReagent(b, [16.04, 32.0]);
  assert.equal(res.limitingIndex, 1);
  const co2 = res.rows[2];
  assert.ok(near(co2.finalGrams, 22.0, 0.1)); // 0,5 mol CO2
  const ch4 = res.rows[0];
  assert.ok(near(ch4.finalGrams, 8.02, 0.1)); // separuh metana tersisa
});

test('pereaksi pembatas: massa kosong berarti berlebih', () => {
  const b = balanceEquation('N2 + H2 -> NH3');
  const res = limitingReagent(b, [28.01, null]); // 1 mol N2
  assert.equal(res.limitingIndex, 0);
  assert.ok(near(res.rows[2].finalGrams, 34.06, 0.1)); // 2 mol NH3
  assert.throws(() => limitingReagent(b, [null, null]), ChemError);
});

test('rendemen persen & ekonomi atom', () => {
  assert.ok(near(percentYield(17, 20), 85));
  const b = balanceEquation('CaCO3 + HCl -> CaCl2 + CO2 + H2O');
  // produk CaCl2: 110,98 / (100,09 + 2×36,46) ≈ 64,1%
  assert.ok(near(atomEconomy(b, 0), 64.1, 0.3));
  // adisi etena + HBr -> bromoetana: ekonomi atom 100%
  const add = balanceEquation('C2H4 + HBr -> C2H5Br');
  assert.ok(near(atomEconomy(add, 0), 100, 1e-9));
});

test('pengenceran C1V1=C2V2 semua arah', () => {
  assert.ok(near(dilution(12, null, 0.1, 500).v1, 4.167, 0.001));
  assert.ok(near(dilution(null, 10, 0.5, 100).c1, 5));
  assert.throws(() => dilution(1, 2, 3, 4), ChemError);
});

const weakAcid = { analyte: 'acid', strength: 'weak', analyteConc: 0.1, analyteVol: 25, titrantConc: 0.1, pK: 4.76 };
const strongAcid = { analyte: 'acid', strength: 'strong', analyteConc: 0.1, analyteVol: 25, titrantConc: 0.1, pK: 0 };
const weakBase = { analyte: 'base', strength: 'weak', analyteConc: 0.1, analyteVol: 25, titrantConc: 0.1, pK: 4.75 };
const strongBase = { analyte: 'base', strength: 'strong', analyteConc: 0.1, analyteVol: 25, titrantConc: 0.1, pK: 0 };

test('titrasi asam kuat–basa kuat: ekuivalen tepat pH 7', () => {
  const s = titrationSummary(strongAcid);
  assert.ok(near(s.vEq, 25));
  assert.ok(near(s.pHEq, 7, 0.01));
  assert.ok(near(s.pHStart, 1, 0.01));
  assert.ok(near(titrationPH(strongAcid, 50), 12.52, 0.02)); // kelebihan OH- terencerkan
});

test('titrasi asam lemah: ekuivalen basa, setengah ekuivalen = pKa', () => {
  const s = titrationSummary(weakAcid);
  assert.ok(s.pHEq > 8.5 && s.pHEq < 9.0, 'pH eq asam asetat 0,1M ≈ 8,72, dapat ' + s.pHEq);
  assert.ok(near(s.pHHalf, 4.76, 0.02));
  assert.ok(near(s.pHStart, 2.88, 0.03));
  assert.equal(s.indicator.name, 'Fenolftalein');
});

test('titrasi basa lemah: ekuivalen asam, indikator metil merah/jingga', () => {
  const s = titrationSummary(weakBase);
  assert.ok(s.pHEq > 5.0 && s.pHEq < 5.6, 'pH eq NH3 0,1M ≈ 5,28, dapat ' + s.pHEq);
  assert.ok(near(s.pHHalf, 14 - 4.75, 0.02));
  assert.ok(['Metil merah', 'Metil jingga'].includes(s.indicator.name));
});

test('titrasi basa kuat dengan asam kuat: kurva menurun lewat pH 7', () => {
  const s = titrationSummary(strongBase);
  assert.ok(near(s.pHStart, 13, 0.01));
  assert.ok(near(s.pHEq, 7, 0.01));
  const curve = titrationCurve(strongBase, 51);
  assert.ok(curve[0].pH > curve[25].pH && curve[25].pH > curve[50].pH);
});

test('kurva titrasi monoton dan melintasi ekuivalen di tengah rentang', () => {
  const curve = titrationCurve(weakAcid);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i].pH >= curve[i - 1].pH - 1e-9);
  const mid = curve[Math.floor(curve.length / 2)];
  assert.ok(near(mid.v, 25, 0.5));
});
