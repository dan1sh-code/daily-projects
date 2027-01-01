'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const approx = (actual, expected, tol, msg) => {
  assert.ok(Math.abs(actual - expected) <= tol,
    (msg || '') + ' expected ~' + expected + ', got ' + actual);
};
const relApprox = (actual, expected, relTol, msg) => {
  approx(actual, expected, Math.abs(expected) * relTol + 1e-12, msg);
};

const BASE = { n: 1, P1: 101325, T1: 300, gamma: 1.4 };

test('makeState melengkapi P/V/T dari PV = nRT', () => {
  const s = C.makeState({ n: 2, P: 200000, T: 350 });
  relApprox(s.P * s.V, 2 * C.R * 350, 1e-12);
  const s2 = C.makeState({ n: 1, V: 0.024, T: 300 });
  relApprox(s2.P, (C.R * 300) / 0.024, 1e-12);
  assert.throws(() => C.makeState({ n: 1, P: 101325 }), /dua di antara/);
  assert.throws(() => C.makeState({ n: 1, P: 101325, V: 1, T: 300 }), /tidak konsisten/);
  assert.throws(() => C.makeState({ n: -1, P: 1, T: 1 }), /positif/);
});

test('kapasitas kalor: cp − cv = R dan cp/cv = gamma', () => {
  for (const gas of Object.values(C.GASES)) {
    const { cv, cp } = C.heatCapacities(gas.gamma);
    relApprox(cp - cv, C.R, 1e-12);
    relApprox(cp / cv, gas.gamma, 1e-12);
  }
});

test('setiap jenis proses memenuhi hukum pertama Q = ΔU + W persis', () => {
  const s1 = C.makeState({ n: 1.5, P: 150000, T: 320 });
  const cases = [
    ['isothermal', { V2: s1.V * 2.5 }, {}],
    ['adiabatic', { V2: s1.V * 0.15 }, {}],
    ['isobaric', { V2: s1.V * 1.8 }, {}],
    ['isochoric', { T2: 700 }, {}],
    ['polytropic', { V2: s1.V * 0.3 }, { k: 1.25 }],
    ['polytropic', { V2: s1.V * 3 }, { k: 0.8 }],
  ];
  for (const [type, target, opts] of cases) {
    const p = C.process(type, s1, target, Object.assign({ gamma: 1.4 }, opts));
    approx(p.Q, p.dU + p.W, 1e-6, type);
    relApprox(p.s2.P * p.s2.V, p.s2.n * C.R * p.s2.T, 1e-12, type + ' gas ideal');
  }
});

test('isotermal: ΔU = 0, W = nRT ln(V2/V1), ΔS = nR ln(V2/V1)', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  const p = C.process('isothermal', s1, { V2: s1.V * 3 }, { gamma: 1.4 });
  approx(p.dU, 0, 1e-9);
  relApprox(p.W, C.R * 300 * Math.log(3), 1e-12);
  relApprox(p.dS, C.R * Math.log(3), 1e-12);
  approx(p.s2.T, 300, 1e-9);
});

test('adiabatik reversibel: Q = 0 dan ΔS = 0, kompresi memanaskan gas', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  const p = C.process('adiabatic', s1, { V2: s1.V / 10 }, { gamma: 1.4 });
  assert.equal(p.Q, 0);
  approx(p.dS, 0, 1e-9);
  relApprox(p.s2.T, 300 * Math.pow(10, 0.4), 1e-12);
  assert.ok(p.W < 0, 'kerja kompresi negatif (dilakukan pada gas)');
  assert.ok(p.dU > 0);
});

test('isokhorik W = 0 dan isobarik W = PΔV', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  const iso = C.process('isochoric', s1, { T2: 600 }, { gamma: 1.4 });
  assert.equal(iso.W, 0);
  relApprox(iso.Q, iso.dU, 1e-12);
  relApprox(iso.s2.P, 2 * s1.P, 1e-12);
  const bar = C.process('isobaric', s1, { V2: s1.V * 2 }, { gamma: 1.4 });
  relApprox(bar.W, s1.P * s1.V, 1e-12);
  relApprox(bar.s2.T, 600, 1e-12);
});

test('politropik k = gamma sama dengan adiabatik; k = 1 sama dengan isotermal', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  const poly = C.process('polytropic', s1, { V2: s1.V / 8 }, { gamma: 1.4, k: 1.4 });
  const adiab = C.process('adiabatic', s1, { V2: s1.V / 8 }, { gamma: 1.4 });
  relApprox(poly.W, adiab.W, 1e-12);
  relApprox(poly.s2.T, adiab.s2.T, 1e-12);
  const poly1 = C.process('polytropic', s1, { V2: s1.V * 2 }, { gamma: 1.4, k: 1 });
  const iso = C.process('isothermal', s1, { V2: s1.V * 2 }, { gamma: 1.4 });
  relApprox(poly1.W, iso.W, 1e-12);
});

test('target yang bertentangan dengan kendala proses ditolak', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  assert.throws(() => C.process('isothermal', s1, { T2: 400 }, { gamma: 1.4 }), /isotermal/);
  assert.throws(() => C.process('isobaric', s1, { P2: 200000 }, { gamma: 1.4 }), /isobarik/);
  assert.throws(() => C.process('isochoric', s1, { V2: s1.V * 2 }, { gamma: 1.4 }), /isokhorik/);
  assert.throws(() => C.process('adiabatic', s1, {}, { gamma: 1.4 }), /tepat satu/);
});

test('kurva proses menghubungkan kedua ujungnya', () => {
  const s1 = C.makeState({ n: 1, P: 101325, T: 300 });
  const p = C.process('adiabatic', s1, { V2: s1.V / 10 }, { gamma: 1.4 });
  const curve = C.processCurve(p, 1.4, 40);
  assert.equal(curve.length, 41);
  relApprox(curve[0].V, s1.V, 1e-12);
  relApprox(curve[40].V, p.s2.V, 1e-12);
  relApprox(curve[40].T, p.s2.T, 1e-9);
  for (const pt of curve) relApprox(pt.P * pt.V, C.R * pt.T, 1e-9);
});

const CYCLE_CASES = {
  otto: { r: 10, alpha: 3 },
  diesel: { r: 18, rc: 2 },
  dual: { r: 14, rp: 1.6, rc: 1.8 },
  carnot: { Th: 900, re: 2 },
  stirling: { Th: 900, rv: 3, regen: 0.8 },
  brayton: { rp: 8, T3: 1400 },
};

test('semua siklus tertutup, ΣΔS ≈ 0, dan W bersih = Qin + Qout', () => {
  for (const [name, params] of Object.entries(CYCLE_CASES)) {
    const cycle = C.computeCycle(name, Object.assign({}, BASE, params));
    assert.ok(cycle.closureError < 1e-9, name + ' closure ' + cycle.closureError);
    approx(cycle.entropyResidual, 0, 1e-7, name + ' ΣΔS');
    approx(cycle.firstLawResidual, 0, 1e-6, name + ' hukum pertama');
    assert.ok(cycle.Wnet > 0, name + ' kerja bersih positif');
    assert.ok(cycle.efficiency > 0 && cycle.efficiency < 1, name + ' η wajar');
    assert.ok(cycle.mep > 0, name + ' MEP positif');
    // Tidak ada siklus yang melewati batas Carnot-nya sendiri.
    assert.ok(cycle.efficiency <= cycle.carnotEfficiency + 1e-9,
      name + ' η ≤ Carnot');
  }
});

test('efisiensi Otto cocok rumus analitik 1 − r^(1−γ) untuk berbagai r', () => {
  for (const r of [6, 8, 10, 12, 14]) {
    const cycle = C.computeCycle('otto', Object.assign({}, BASE, { r, alpha: 2.5 }));
    relApprox(cycle.efficiency, C.ottoEfficiency(r, 1.4), 1e-9, 'r=' + r);
  }
  // alpha (jumlah kalor) tidak mengubah efisiensi Otto.
  const a = C.computeCycle('otto', Object.assign({}, BASE, { r: 10, alpha: 1.5 }));
  const b = C.computeCycle('otto', Object.assign({}, BASE, { r: 10, alpha: 4 }));
  relApprox(a.efficiency, b.efficiency, 1e-12);
  assert.ok(b.Wnet > a.Wnet);
});

test('efisiensi Diesel & Brayton cocok rumus analitiknya', () => {
  const diesel = C.computeCycle('diesel', Object.assign({}, BASE, { r: 18, rc: 2 }));
  relApprox(diesel.efficiency, C.dieselEfficiency(18, 2, 1.4), 1e-9);
  const brayton = C.computeCycle('brayton', Object.assign({}, BASE, { rp: 8, T3: 1400 }));
  relApprox(brayton.efficiency, C.braytonEfficiency(8, 1.4), 1e-9);
  assert.ok(brayton.backWorkRatio > 0 && brayton.backWorkRatio < 1);
});

test('Carnot mencapai tepat batas 1 − Tc/Th', () => {
  const cycle = C.computeCycle('carnot', Object.assign({}, BASE, { Th: 900, re: 2 }));
  relApprox(cycle.efficiency, C.carnotEfficiency(900, 300), 1e-9);
  relApprox(cycle.efficiency, 2 / 3, 1e-9);
});

test('Stirling regenerator sempurna = Carnot; tanpa regenerator lebih rendah', () => {
  const perfect = C.computeCycle('stirling',
    Object.assign({}, BASE, { Th: 900, rv: 3, regen: 1 }));
  relApprox(perfect.efficiency, C.carnotEfficiency(900, 300), 1e-9);
  const none = C.computeCycle('stirling',
    Object.assign({}, BASE, { Th: 900, rv: 3, regen: 0 }));
  assert.ok(none.efficiency < perfect.efficiency);
  // Kerja bersih tidak bergantung pada regenerator.
  relApprox(none.Wnet, perfect.Wnet, 1e-12);
  assert.throws(() => C.computeCycle('stirling',
    Object.assign({}, BASE, { Th: 900, rv: 3, regen: 1.5 })), /regenerator/);
});

test('parameter siklus tidak valid ditolak dengan pesan jelas', () => {
  assert.throws(() => C.computeCycle('otto', Object.assign({}, BASE, { r: 0.5, alpha: 3 })), /r/);
  assert.throws(() => C.computeCycle('diesel', Object.assign({}, BASE, { r: 10, rc: 12 })), /rc/);
  assert.throws(() => C.computeCycle('carnot', Object.assign({}, BASE, { Th: 250, re: 2 })), /Th/);
  // T3 di bawah suhu keluar kompresor Brayton.
  assert.throws(() => C.computeCycle('brayton', Object.assign({}, BASE, { rp: 20, T3: 650 })), /T3/);
  assert.throws(() => C.computeCycle('rankine', BASE), /tidak dikenal/);
});

test('sweep Otto: efisiensi naik monoton dengan r, titik invalid ditandai', () => {
  const points = C.sweepCycle('otto', Object.assign({}, BASE, { alpha: 3 }),
    'r', [4, 6, 8, 10, 12, 14]);
  assert.ok(points.every((p) => p.ok));
  for (let i = 1; i < points.length; i++) {
    assert.ok(points[i].efficiency > points[i - 1].efficiency);
    assert.ok(points[i].Tmax > points[i - 1].Tmax, 'Tmax ikut naik');
  }
  const bad = C.sweepCycle('brayton', Object.assign({}, BASE, { T3: 700 }),
    'rp', [2, 30]);
  assert.equal(bad[0].ok, true);
  assert.equal(bad[1].ok, false);
  assert.match(bad[1].error, /T3/);
});

test('compareCycles mengurutkan dari efisiensi tertinggi', () => {
  const entries = Object.entries(CYCLE_CASES).map(([name, params]) => ({
    name, params: Object.assign({}, BASE, params),
  }));
  const results = C.compareCycles(entries);
  assert.equal(results.length, 6);
  assert.ok(results.every((r) => r.ok));
  for (let i = 1; i < results.length; i++) {
    assert.ok(results[i - 1].cycle.efficiency >= results[i].cycle.efficiency);
  }
  assert.equal(results[0].name, 'carnot');
});

test('checkLimits menandai pelanggaran suhu dan tekanan', () => {
  const cycle = C.computeCycle('otto', Object.assign({}, BASE, { r: 14, alpha: 4 }));
  const violations = C.checkLimits(cycle, { maxTempK: 2000, maxPressurePa: 5e6 });
  assert.ok(violations.some((v) => v.kind === 'temperature'));
  assert.ok(violations.some((v) => v.kind === 'pressure'));
  assert.equal(C.checkLimits(cycle, { maxTempK: 5000, maxPressurePa: 50e6 }).length, 0);
});

test('eksergi nol di keadaan lingkungan dan positif saat panas/terkompresi', () => {
  const env = C.makeState({ n: 1, P: 101325, T: 298.15 });
  approx(C.exergy(env, 1.4), 0, 1e-6);
  const hot = C.makeState({ n: 1, P: 101325, T: 900 });
  assert.ok(C.exergy(hot, 1.4) > 0);
  const squeezed = C.makeState({ n: 1, P: 1013250, T: 298.15 });
  assert.ok(C.exergy(squeezed, 1.4) > 0);
});

test('gas monoatomik (gamma besar) memberi efisiensi Otto lebih tinggi', () => {
  const air = C.computeCycle('otto',
    Object.assign({}, BASE, { r: 10, alpha: 3, gamma: C.GASES.udara.gamma }));
  const helium = C.computeCycle('otto',
    Object.assign({}, BASE, { r: 10, alpha: 3, gamma: C.GASES.helium.gamma }));
  assert.ok(helium.efficiency > air.efficiency);
});

test('insights menyebut efisiensi, batas Carnot, dan peringatan batas', () => {
  const cycle = C.computeCycle('otto', Object.assign({}, BASE, { r: 14, alpha: 4 }));
  const lines = C.insights(cycle, { maxTempK: 1500 });
  assert.ok(lines.length >= 3);
  assert.match(lines[0], /Carnot/);
  assert.ok(lines.some((l) => l.includes('⚠')));
});

test('konversi satuan bolak-balik konsisten', () => {
  relApprox(C.units.paToKPa(C.units.kPaToPa(101.3)), 101.3, 1e-12);
  relApprox(C.units.m3ToLiter(C.units.literToM3(24.5)), 24.5, 1e-12);
  approx(C.units.kelvinToCelsius(C.units.celsiusToKelvin(27)), 27, 1e-12);
  relApprox(C.units.atmToPa(1), 101325, 1e-12);
});
