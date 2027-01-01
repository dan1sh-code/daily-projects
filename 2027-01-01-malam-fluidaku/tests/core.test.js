const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const near = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} !≈ ${b} (tol ${tol})`);
const rel = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) / Math.abs(b) <= tol, `${msg || ''} ${a} !≈ ${b} (rel ${tol})`);

test('sifat air 20°C cocok tabel referensi', () => {
  near(C.waterDensity(20), 998.2, 0.5, 'rho');
  near(C.waterViscosity(20), 1.002e-3, 0.02e-3, 'mu');
  near(C.waterVaporPressure(20), 2338, 60, 'p_uap');
  near(C.waterVaporPressure(100), 101325, 2500, 'p_uap 100C ~1 atm');
});

test('densitas air maksimum di sekitar 4°C', () => {
  assert.ok(C.waterDensity(4) > C.waterDensity(0));
  assert.ok(C.waterDensity(4) > C.waterDensity(10));
  near(C.waterDensity(100), 958.4, 1.5);
});

test('faktor gesek laminar eksak 64/Re, tak peduli kekasaran', () => {
  near(C.frictionFactor(1000, 0), 0.064, 1e-12);
  near(C.frictionFactor(1000, 0.01), 0.064, 1e-12);
  near(C.frictionFactor(500, 0.05), 0.128, 1e-12);
});

test('Colebrook: nilai buku teks Re=1e5, eps/D=0,001 -> f≈0,0222', () => {
  near(C.frictionFactor(1e5, 0.001), 0.0222, 0.0004);
});

test('Colebrook memenuhi persamaan implisitnya sendiri', () => {
  for (const [re, rr] of [[1e4, 0], [3e5, 0.0005], [1e7, 0.01], [5000, 0.02]]) {
    const f = C.frictionFactor(re, rr);
    const rhs = -2 * Math.log10(rr / 3.7 + 2.51 / (re * Math.sqrt(f)));
    rel(1 / Math.sqrt(f), rhs, 1e-9, `Re=${re} rr=${rr}`);
  }
});

test('pipa halus turbulen mendekati Blasius di Re=1e5', () => {
  const blasius = 0.3164 * Math.pow(1e5, -0.25); // 0,0178
  rel(C.frictionFactor(1e5, 0), blasius, 0.03);
});

test('zona kasar penuh: f hanya fungsi eps/D (Re sangat besar)', () => {
  const f1 = C.frictionFactor(1e7, 0.01);
  const f2 = C.frictionFactor(1e8, 0.01);
  rel(f1, f2, 0.01);
  near(f1, 1 / Math.pow(-2 * Math.log10(0.01 / 3.7), 2), 0.0005);
});

test('Haaland & Swamee-Jain dekat Colebrook (<2%)', () => {
  for (const [re, rr] of [[1e5, 0.001], [1e6, 0.0001], [2e4, 0.005]]) {
    rel(C.haaland(re, rr), C.frictionFactor(re, rr), 0.02);
    rel(C.swameeJain(re, rr), C.frictionFactor(re, rr), 0.02);
  }
});

test('transisi kontinu di kedua ujungnya', () => {
  near(C.frictionFactor(2300, 0.001), 64 / 2300, 1e-6);
  const fTurb = C.frictionFactor(4000, 0.001);
  near(C.frictionFactor(3999, 0.001), fTurb, fTurb * 0.01);
  assert.equal(C.regime(1000), 'laminar');
  assert.equal(C.regime(3000), 'transisi');
  assert.equal(C.regime(1e5), 'turbulen');
});

test('pipeFlow: kontinuitas & Darcy-Weisbach konsisten', () => {
  const r = C.pipeFlow({ q: 0.01, d: 0.1, length: 100, epsMm: 0.045, rho: 998, mu: 1.002e-3, fittings: [{ k: 1.5, qty: 4 }] });
  near(r.v, 0.01 / (Math.PI * 0.01 / 4), 1e-12);
  near(r.majorHead, r.f * 1000 * r.v * r.v / (2 * C.G), 1e-9);
  near(r.minorHead, 6 * r.dynHead, 1e-12);
  near(r.pressureDropPa, 998 * C.G * r.frictionHead, 1e-6);
  assert.equal(r.regime, 'turbulen');
});

test('rugi head ~ 1/D^5: diameter 2x -> rugi turun >20x', () => {
  const base = { q: 0.01, length: 100, epsMm: 0.045, rho: 998, mu: 1.002e-3, fittings: [] };
  const h1 = C.pipeFlow({ ...base, d: 0.05 }).frictionHead;
  const h2 = C.pipeFlow({ ...base, d: 0.1 }).frictionHead;
  assert.ok(h1 / h2 > 20 && h1 / h2 < 45, `rasio ${h1 / h2}`);
});

test('flowFromHead membalik pipeFlow (masalah tipe-2)', () => {
  const args = { d: 0.08, length: 60, epsMm: 0.15, rho: 998, mu: 1.002e-3, fittings: [{ k: 0.5, qty: 1 }, { k: 1, qty: 1 }] };
  const head = C.pipeFlow({ ...args, q: 0.006 }).frictionHead;
  const inv = C.flowFromHead({ ...args, head });
  rel(inv.q, 0.006, 1e-6);
});

test('Bernoulli: venturi menurunkan tekanan di leher', () => {
  const v = C.venturi({ d1: 0.1, d2: 0.05, dp: 5000, rho: 998, cd: 1 });
  assert.ok(v.v2 > v.v1 * 3.9);
  const b = C.bernoulli({ p1: 200000, v1: v.v1, z1: 0, v2: v.v2, z2: 0, rho: 998 });
  near(200000 - b.p2, 5000, 1);
});

test('manometer air raksa: 100 mmHg ≈ 13,3 kPa di air', () => {
  const m = C.manometer({ rhoMano: 13550, rhoFluid: 998, h: 0.1 });
  near(m.dpPa, 12300, 150);
  near(m.headM, 1.257, 0.01);
});

test('hidrostatika: F = rho g h_c A, pusat tekanan di bawah pusat', () => {
  const g = C.hydrostaticGate({ rho: 998, depthCentroid: 2, width: 2, height: 1.5, angleDeg: 90 });
  near(g.forceN, 998 * C.G * 2 * 3, 1);
  assert.ok(g.centerOfPressureDepth > 2);
});

test('titik operasi pompa: kurva pompa = kurva sistem di Q operasi', () => {
  const pipe = { d: 0.1, length: 100, epsMm: 0.045, mu: 1.002e-3, fittings: [{ k: 1.5, qty: 2 }] };
  const op = C.pumpOperatingPoint({ pipe, staticHead: 8, pumpH0: 32, pumpA: 20000, efficiency: 0.7, rho: 998 });
  assert.ok(op.q > 0 && !op.noFlow);
  const sysHead = 8 + C.pipeFlow({ ...pipe, q: op.q, rho: 998 }).frictionHead;
  near(op.head, sysHead, 1e-6);
  near(op.shaftW, op.hydraulicW / 0.7, 1e-6);
});

test('pompa lemah vs head statis: tidak mengalir', () => {
  const op = C.pumpOperatingPoint({
    pipe: { d: 0.1, length: 10, epsMm: 0.045, mu: 1e-3, fittings: [] },
    staticHead: 30, pumpH0: 25, pumpA: 10000, efficiency: 0.7, rho: 998,
  });
  assert.equal(op.noFlow, true);
  assert.equal(op.q, 0);
});

test('NPSHa turun saat air panas & angkat isap besar -> kavitasi', () => {
  const cold = C.npshAvailable({ vaporPa: C.waterVaporPressure(20), rho: 998, suctionLift: 3 });
  const hot = C.npshAvailable({ vaporPa: C.waterVaporPressure(80), rho: C.waterDensity(80), suctionLift: 3 });
  assert.ok(cold > 6 && hot < 3, `dingin ${cold}, panas ${hot}`);
  assert.equal(C.cavitationRisk(2, 3.5), 'kavitasi');
  assert.equal(C.cavitationRisk(3.8, 3.5), 'marginal');
  assert.equal(C.cavitationRisk(6, 3.5), 'aman');
});

test('Manning persegi: nilai hitung tangan', () => {
  // b=2,y=1 -> A=2,P=4,R=0,5; v=(1/0,013)*0,5^(2/3)*sqrt(0,001)=1,532
  const r = C.manningFlow({ shape: 'rectangle', b: 2, y: 1, n: 0.013, slope: 0.001 });
  near(r.v, 1.532, 0.005);
  near(r.q, 3.065, 0.01);
  assert.equal(r.flowRegime, 'subkritis');
});

test('kedalaman normal membalik Manning untuk 3 bentuk', () => {
  for (const shape of ['rectangle', 'trapezoid', 'triangle']) {
    const args = { shape, b: 1.5, sideSlope: 1.5, n: 0.025, slope: 0.002 };
    const q = C.manningFlow({ ...args, y: 0.9 }).q;
    near(C.normalDepth({ ...args, qTarget: q }).y, 0.9, 1e-6, shape);
  }
});

test('saluran curam licin jadi superkritis; kedalaman kritis persegi', () => {
  const r = C.manningFlow({ shape: 'rectangle', b: 1, y: 0.3, n: 0.012, slope: 0.05 });
  assert.equal(r.flowRegime, 'superkritis');
  near(C.criticalDepthRect(2), Math.pow(4 / C.G, 1 / 3), 1e-12);
});

test('Cd bola: Stokes di Re kecil, ~0,43 di Re=1e5', () => {
  rel(C.sphereDragCd(0.1), 24 / 0.1, 0.05);
  near(C.sphereDragCd(1e5), 0.47, 0.06); // chart standar 0,43–0,49
});

test('kecepatan terminal: keseimbangan drag = berat bersih', () => {
  const tv = C.terminalVelocity({ d: 0.01, rhoParticle: 7800, rho: 998, mu: 1.002e-3 });
  const drag = C.dragForce({ cd: tv.cd, rho: 998, v: tv.v, areaRef: C.area(0.01) });
  const weight = (7800 - 998) * Math.PI * 1e-6 / 6 * C.G;
  rel(drag, weight, 1e-6);
  assert.ok(tv.v > 1 && tv.v < 2, `v=${tv.v}`);
  assert.ok(tv.stokesV > tv.v * 50, 'Stokes jauh meleset di Re besar');
});

test('partikel ringan dalam gliserin: Stokes akurat & lambat', () => {
  const tv = C.terminalVelocity({ d: 0.002, rhoParticle: 2500, rho: 1260, mu: 1.49 });
  assert.ok(tv.re < 0.5);
  rel(tv.v, tv.stokesV, 0.05);
  assert.equal(C.terminalVelocity({ d: 0.01, rhoParticle: 600, rho: 998, mu: 1e-3 }).floats, true);
});

test('sapuan & Moody monoton masuk akal', () => {
  const base = { q: 0.01, length: 50, epsMm: 0.045, rho: 998, mu: 1e-3, fittings: [] };
  const rows = C.sweepDiameter({ ...base, d: 0.1 }, [0.05, 0.075, 0.1, 0.15]);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].frictionHead < rows[i - 1].frictionHead);
  const moody = C.moodyCurve(0.001);
  assert.ok(moody[0].f > moody[moody.length - 1].f);
});

test('validasi input & katalog lengkap', () => {
  assert.ok(C.validatePipeInput({ q: 0, d: 0.1, length: 1, epsMm: 0.01 }).length > 0);
  assert.equal(C.validatePipeInput({ q: 0.01, d: 0.1, length: 1, epsMm: 0.01 }).length, 0);
  assert.ok(C.MATERIALS.length >= 8 && C.FITTINGS.length >= 12 && C.FLUIDS.length >= 7);
  const p = C.fluidProps('oil-light', 20);
  assert.ok(p.mu > 0.1 && p.rho < 1000);
});
