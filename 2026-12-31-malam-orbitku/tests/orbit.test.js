'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../js/orbit.js');
const bumi = O.BODIES.bumi;
const dekat = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('Kepler: e=0 memberi E=M, dan residual kecil untuk e besar', () => {
  dekat(O.solveKepler(1.23, 0), 1.23, 1e-12, 'lingkaran');
  for (const e of [0.1, 0.5, 0.9, 0.99]) {
    for (const M of [-3, -0.01, 0.4, 2.9]) {
      const E = O.solveKepler(M, e);
      dekat(O.wrapPi(E - e * Math.sin(E) - M), 0, 1e-9, `residual e=${e} M=${M}`);
    }
  }
  assert.throws(() => O.solveKepler(0, 1), RangeError);
});

test('anomali bolak-balik konsisten', () => {
  for (const e of [0, 0.3, 0.72]) {
    for (const nu of [0.2, 1.5, 4.0]) {
      const M = O.meanAnomalyFromTrue(nu, e);
      dekat(O.wrapPi(O.trueAnomalyFromMean(M, e) - nu), 0, 1e-9, `e=${e} nu=${nu}`);
    }
  }
});

test('periode ISS ~92,4 menit dan GEO = satu hari sideris', () => {
  dekat(O.orbitalPeriod(6771, bumi.mu) / 60, 92.4, 0.2, 'ISS');
  dekat(O.orbitalPeriod(42164, bumi.mu), 86164, 30, 'GEO');
});

test('vis-viva cocok dengan kecepatan lingkaran dan lepas', () => {
  dekat(O.visViva(7000, 7000, bumi.mu), O.circularSpeed(7000, bumi.mu), 1e-12, 'lingkaran');
  dekat(O.escapeSpeed(6371, bumi.mu), 11.186, 0.01, 'lepas permukaan Bumi');
  dekat(O.circularSpeed(6771, bumi.mu), 7.67, 0.02, 'ISS ~7,67 km/s');
});

test('keadaan di periapsis/apoapsis: kecepatan tegak lurus jari-jari', () => {
  const el = { a: 20000, e: 0.5 };
  const peri = O.stateFromElements({ ...el, nu: 0 }, bumi.mu);
  const apo = O.stateFromElements({ ...el, nu: Math.PI }, bumi.mu);
  dekat(peri.r, 10000, 1e-9, 'r peri');
  dekat(apo.r, 30000, 1e-9, 'r apo');
  dekat(peri.radialSpeed, 0, 1e-12, 'radial peri');
  dekat(apo.radialSpeed, 0, 1e-12, 'radial apo');
  assert.ok(peri.speed > apo.speed, 'lebih cepat di periapsis (Kepler II)');
  // Kekekalan momentum sudut: r*v tegak lurus sama di kedua titik
  dekat(peri.r * peri.speed, apo.r * apo.speed, 1e-6, 'h kekal');
});

test('propagasi satu periode kembali ke titik awal', () => {
  const el = { a: 12000, e: 0.4, omega: 0.7, M0: 1.0 };
  const T = O.orbitalPeriod(el.a, bumi.mu);
  const s0 = O.propagate(el, bumi.mu, 0);
  const s1 = O.propagate(el, bumi.mu, T);
  dekat(s1.pos.x, s0.pos.x, 1e-6, 'x');
  dekat(s1.pos.y, s0.pos.y, 1e-6, 'y');
});

test('Hohmann LEO->GEO: dv total ~3,9 km/s, transfer ~5,3 jam', () => {
  const h = O.hohmann(6771, 42164, bumi.mu);
  dekat(h.dvTotal, 3.86, 0.03, 'dv total');
  dekat(h.transferTime / 3600, 5.28, 0.05, 'waktu transfer');
  assert.ok(h.dv1 > 0 && h.dv2 > 0, 'naik = dua bakar prograde');
  const turun = O.hohmann(42164, 6771, bumi.mu);
  dekat(turun.dvTotal, h.dvTotal, 1e-9, 'simetris');
  assert.ok(turun.dv1 < 0 && turun.dv2 < 0, 'turun = retrograde');
});

test('fase Hohmann: target yang berangkat pada fase yang dibutuhkan tiba bersamaan', () => {
  const r1 = 6771, r2 = 42164;
  const h = O.hohmann(r1, r2, bumi.mu);
  const sudutTargetAkhir = h.phaseRequired + O.meanMotion(r2, bumi.mu) * h.transferTime;
  dekat(O.wrapPi(sudutTargetAkhir - Math.PI), 0, 1e-9, 'bertemu di pi rad');
});

test('bi-eliptik mengalahkan Hohmann untuk rasio jari-jari sangat besar', () => {
  const r1 = 6771, r2 = 6771 * 20;
  const h = O.hohmann(r1, r2, bumi.mu);
  const b = O.bielliptic(r1, r2, r2 * 3, bumi.mu);
  assert.ok(b.dvTotal < h.dvTotal, `bi-eliptik ${b.dvTotal} < Hohmann ${h.dvTotal}`);
  assert.throws(() => O.bielliptic(r1, r2, r1, bumi.mu), RangeError);
});

test('plane change 90 derajat = sqrt(2)*v, dan mahal di LEO', () => {
  dekat(O.planeChange(7.67, Math.PI / 2), 7.67 * Math.SQRT2, 1e-9, '90 deg');
  assert.ok(O.planeChange(7.67, O.rad(28.5)) > 3.7, '28,5 deg di LEO > 3,7 km/s');
});

test('regresi node ISS sekitar -5 deg/hari; sun-sync 800 km ~98,6 deg', () => {
  const regresi = O.deg(O.nodalRegression(6771, 0, O.rad(51.6), bumi)) * 86400;
  dekat(regresi, -5.0, 0.25, 'regresi ISS');
  const iSS = O.sunSyncInclination(bumi.radius + 800, 0, bumi);
  dekat(O.deg(iSS), 98.6, 0.2, 'inklinasi sun-sync');
  dekat(O.nodalRegression(bumi.radius + 800, 0, iSS, bumi), O.SUN_SYNC_RATE, 1e-12, 'laju cocok');
  assert.equal(O.sunSyncInclination(bumi.radius + 30000, 0, bumi), null, 'terlalu tinggi: tak ada solusi');
});

test('fraksi gerhana LEO ~39% saat beta=0, nol saat beta besar', () => {
  dekat(O.eclipseFraction(6771, bumi.radius, 0), 0.39, 0.02, 'LEO beta 0');
  assert.equal(O.eclipseFraction(6771, bumi.radius, O.rad(80)), 0);
  assert.ok(O.eclipseFraction(42164, bumi.radius, 0) < 0.05, 'GEO gerhana singkat');
});

test('persamaan roket: Isp 300 s, rasio massa e -> dv = g0*Isp', () => {
  dekat(O.rocketDeltaV(300, Math.E * 1000, 1000), (9.80665 * 300) / 1000, 1e-9, 'dv');
  const p = O.propellantForDeltaV(320, 3.92, 1000);
  dekat(O.rocketDeltaV(320, p.wetMass, 1000), 3.92, 1e-9, 'bolak-balik propelan');
  assert.ok(p.propellant > 2000, 'LEO->GEO butuh propelan > 2x massa kering (Isp 320)');
});

test('waktu tunggu fase mencapai fase yang dibutuhkan', () => {
  const r1 = 6771, r2 = 42164;
  const h = O.hohmann(r1, r2, bumi.mu);
  const t = O.waitForPhase(r1, r2, bumi.mu, 0.5, h.phaseRequired);
  const faseAkhir = 0.5 + (O.meanMotion(r2, bumi.mu) - O.meanMotion(r1, bumi.mu)) * t;
  dekat(O.wrapPi(faseAkhir - h.phaseRequired), 0, 1e-9, 'fase akhir');
  assert.ok(t >= 0 && t <= O.synodicPeriod(r1, r2, bumi.mu) + 1, 'dalam satu periode sinodis');
});

test('klasifikasi dan validasi orbit', () => {
  assert.equal(O.classifyOrbit(6771, 0.001, bumi).kelas, 'LEO');
  assert.equal(O.classifyOrbit(42164, 0.0002, bumi).kelas, 'GEO');
  assert.equal(O.classifyOrbit(26560, 0.72, bumi).kelas, 'HEO (eliptik tinggi)');
  assert.ok(O.validateOrbit(6500, 0.1, bumi).length > 0, 'periapsis di bawah permukaan terdeteksi');
  assert.equal(O.validateOrbit(6771, 0.001, bumi).length, 0);
});

test('pindai Hohmann monoton naik terhadap ketinggian target', () => {
  const scan = O.hohmannScan(6771, [500, 2000, 10000, 35786], bumi);
  for (let i = 1; i < scan.length; i++) assert.ok(scan[i].dvTotal > scan[i - 1].dvTotal);
});
