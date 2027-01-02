const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../js/core.js');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~= ${b}`);
const nearC = (r, re, im, eps = 1e-6) => { near(r.re, re, eps); near(r.im, im, eps); };

test('akar polinomial riil (s+1)(s+2)(s+3)', () => {
  const r = K.polyRoots([1, 6, 11, 6]);
  assert.equal(r.length, 3);
  nearC(r[0], -3, 0, 1e-8); nearC(r[1], -2, 0, 1e-8); nearC(r[2], -1, 0, 1e-8);
});

test('akar kompleks s^2+2s+5 = -1 ± 2j', () => {
  const r = K.polyRoots([1, 2, 5]);
  nearC(r[0], -1, 2, 1e-9); nearC(r[1], -1, -2, 1e-9);
});

test('akar orde-1 dan konstanta', () => {
  nearC(K.polyRoots([2, 6])[0], -3, 0);
  assert.deepEqual(K.polyRoots([5]), []);
});

test('gain DC dan integrator', () => {
  near(K.dcGain([2], [1, 3, 2]), 1);
  assert.equal(K.dcGain([1], [1, 3, 2, 0]), Infinity);
});

test('kestabilan dari pole', () => {
  assert.equal(K.isStable([1, 6, 11, 6]), true);
  assert.equal(K.isStable([1, 0, -9.81]), false);   // pendulum
  assert.equal(K.isStable([1, 0, 4]), false);        // marginal osilasi
});

test('respons frekuensi orde-1 di w=1: 1/(1+j)', () => {
  const g = K.freqResponse([1], [1, 1], 1);
  near(g.re, 0.5, 1e-12); near(g.im, -0.5, 1e-12);
});

test('Bode orde-3: kemiringan akhir -60 dB/dekade, fase menuju -270', () => {
  const pts = K.bode([1], [1, 6, 11, 6], 0.01, 100, 400);
  const decade = pts.filter((p) => p.w >= 10);
  const slope = decade[decade.length - 1].magDb - decade[0].magDb;
  assert.ok(slope < -55 && slope > -65, 'slope ' + slope);
  assert.ok(pts[pts.length - 1].phaseDeg < -260);
});

test('margin orde-3 klasik: GM = 60 (35,56 dB) di w=√11', () => {
  const m = K.margins([1], [1, 6, 11, 6]);
  near(m.phaseCrossover, Math.sqrt(11), 1e-3);
  near(m.gainMarginDb, 20 * Math.log10(60), 0.01);
});

test('phase margin sistem 1/(s(s+1)) sekitar 51,8 derajat', () => {
  const m = K.margins([1], [1, 1, 0]);
  near(m.gainCrossover, 0.7861513777574233, 1e-3); // akar w^4+w^2-1=0
  assert.ok(m.phaseMargin > 50 && m.phaseMargin < 53, 'PM ' + m.phaseMargin);
});

test('Routh-Hurwitz stabil dan tidak stabil', () => {
  const ok = K.routhHurwitz([1, 6, 11, 6]);
  assert.equal(ok.signChanges, 0); assert.equal(ok.stable, true);
  const bad = K.routhHurwitz([1, 2, 3, 4, 5]); // contoh buku teks: 2 pole RHP
  assert.equal(bad.signChanges, 2); assert.equal(bad.stable, false);
});

test('ruang keadaan biproper memisahkan D', () => {
  const ss = K.stateSpace([1, 2], [1, 3]); // (s+2)/(s+3) = 1 - 1/(s+3)
  near(ss.D, 1); near(ss.C[0], -1);
  assert.throws(() => K.stateSpace([1, 0, 0], [1, 1]), /tidak proper/);
});

test('respons langkah orde-1 cocok 1-e^-t', () => {
  const s = K.simulateStep([1], [1, 1], { tEnd: 5, dt: 0.001 });
  near(s.y[s.y.length - 1], 1 - Math.exp(-5), 1e-6);
});

test('respons langkah orde-2 zeta=0,4 overshoot teori 25,4%', () => {
  const so = K.secondOrder(2, 0.4);
  const s = K.simulateStep(so.num, so.den, { tEnd: 10, dt: 0.001 });
  const m = K.stepMetrics(s.t, s.y, 1);
  near(m.overshootPct, so.overshootPct, 0.5);
  near(m.peakTime, so.peakTime, 0.05);
  near(m.finalValue, 1, 0.01);
});

test('PID integral menghapus error tunak plant orde-3', () => {
  const r = K.simulatePID([1], [1, 6, 11, 6], { kp: 18, ki: 8, kd: 3 }, { tEnd: 20, dt: 0.002 });
  const m = K.stepMetrics(r.t, r.y, 1);
  assert.ok(Math.abs(m.steadyError) < 0.01, 'err ' + m.steadyError);
  assert.ok(m.settlingTime !== null && m.settlingTime < 20);
});

test('P saja menyisakan error tunak sesuai teori', () => {
  // plant DC gain 1/6, Kp=12 -> y_inf = Kp*G/(1+Kp*G) = 2/3
  const r = K.simulatePID([1], [1, 6, 11, 6], { kp: 12, ki: 0, kd: 0 }, { tEnd: 20, dt: 0.002 });
  near(r.y[r.y.length - 1], 2 / 3, 0.01);
});

test('PID menstabilkan pendulum terbalik (PD)', () => {
  const r = K.simulatePID([1], [1, 0, -9.81], { kp: 20, ki: 0, kd: 5 }, { tEnd: 10, dt: 0.001 });
  // y_inf = Kp/(Kp-9,81)
  near(r.y[r.y.length - 1], 20 / (20 - 9.81), 0.02);
});

test('saturasi aktuator membatasi u dan anti-windup menjaga kestabilan', () => {
  const r = K.simulatePID([1], [1, 6, 11, 6], { kp: 60, ki: 40, kd: 5 },
    { tEnd: 20, dt: 0.002, uMin: -10, uMax: 10 });
  assert.ok(Math.max(...r.u) <= 10 + 1e-9);
  near(r.y[r.y.length - 1], 1, 0.05);
});

test('gangguan langkah ditolak integrator', () => {
  const r = K.simulatePID([1], [1, 2, 1], { kp: 6, ki: 4, kd: 1 },
    { tEnd: 25, dt: 0.002, disturbance: 0.5, disturbanceAt: 12 });
  near(r.y[r.y.length - 1], 1, 0.02);
});

test('root locus: K=60 pole menyentuh sumbu imajiner di ±j√11', () => {
  const [pt] = K.rootLocus([1], [1, 6, 11, 6], [60]);
  const imag = pt.roots.filter((r) => Math.abs(r.im) > 0.1);
  assert.equal(imag.length, 2);
  imag.forEach((r) => { near(r.re, 0, 1e-6); near(Math.abs(r.im), Math.sqrt(11), 1e-6); });
  near(pt.roots.find((r) => Math.abs(r.im) < 0.1).re, -6, 1e-6);
});

test('Ziegler-Nichols orde-3: Ku=60, Pu=2π/√11', () => {
  const zn = K.zieglerNichols([1], [1, 6, 11, 6]);
  near(zn.Ku, 60, 0.05);
  near(zn.Pu, 2 * Math.PI / Math.sqrt(11), 0.01);
  near(zn.PID.kp, 36, 0.05);
  near(zn.PID.kd, 0.6 * 60 * 0.125 * zn.Pu, 0.05);
});

test('ZN null bila fase tak mencapai -180 (orde-1)', () => {
  assert.equal(K.zieglerNichols([1], [1, 1]), null);
});

test('metrik: rise/settling/IAE masuk akal untuk orde-1', () => {
  const s = K.simulateStep([1], [1, 1], { tEnd: 12, dt: 0.001 });
  const m = K.stepMetrics(s.t, s.y, 1);
  near(m.riseTime, Math.log(9), 0.05);          // t90-t10 = ln9
  near(m.settlingTime, Math.log(50), 0.1);      // masuk pita 2%
  near(m.iae, 1, 0.02);                          // ∫e^-t dt = 1
  near(m.overshootPct, 0, 1e-9);
});

test('parse & format polinomial', () => {
  assert.deepEqual(K.parseCoeffs('1, 6 11;6'), [1, 6, 11, 6]);
  assert.throws(() => K.parseCoeffs('1 x 2'));
  assert.equal(K.formatPoly([1, 6, 11, 6]), 's^3 + 6s^2 + 11s + 6');
  assert.equal(K.formatPoly([1, 0, -9.81]), 's^2 - 9.81');
  assert.equal(K.formatComplex({ re: -1, im: 2 }), '-1 + 2j');
});

test('eksperimen: validasi, filter, urut, CSV', () => {
  const list = [
    { name: 'ZN motor', note: 'agresif', num: [1], den: [1, 6, 11, 6], pid: { kp: 36, ki: 38, kd: 8.5 }, metrics: { overshootPct: 55, settlingTime: 6, iae: 1.4 }, createdAt: 2 },
    { name: 'Lembut', note: '', num: [1], den: [1, 2, 1], pid: { kp: 4, ki: 1, kd: 0.5 }, metrics: { overshootPct: 2, settlingTime: 9, iae: 2.1 }, createdAt: 1 },
  ];
  assert.equal(K.validateExperiment(list[0]), null);
  assert.ok(K.validateExperiment({ name: 'x', num: [1, 0, 0], den: [1], pid: { kp: 1, ki: 0, kd: 0 } }));
  assert.equal(K.filterExperiments(list, 'motor').length, 1);
  assert.equal(K.sortExperiments(list, 'overshoot')[0].name, 'Lembut');
  assert.equal(K.sortExperiments(list, 'iae')[0].name, 'ZN motor');
  const csv = K.experimentsToCSV(list);
  assert.ok(csv.startsWith('nama,pembilang,penyebut'));
  assert.ok(csv.includes('"ZN motor"'));
});

test('semua preset plant valid & proper', () => {
  for (const p of K.PLANTS) {
    assert.doesNotThrow(() => K.stateSpace(p.num, p.den), p.id);
    assert.equal(K.validateExperiment({ name: p.name, num: p.num, den: p.den, pid: { kp: 1, ki: 0, kd: 0 } }), null);
  }
});
