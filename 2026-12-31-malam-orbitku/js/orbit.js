'use strict';
/*
 * OrbitKu — inti mekanika orbital dua-benda (murni, tanpa DOM).
 * Satuan: km, detik, km/s, radian kecuali disebut lain.
 * Model: gravitasi titik + koreksi J2 sekuler untuk regresi node.
 */
const TAU = Math.PI * 2;
const G0 = 9.80665; // m/s^2, untuk Isp

const BODIES = {
  bumi:  { nama: 'Bumi',  mu: 398600.4418, radius: 6371,   j2: 1.08262668e-3, rotasiJam: 23.9345, warna: '#38bdf8' },
  bulan: { nama: 'Bulan', mu: 4902.8000,   radius: 1737.4, j2: 2.032e-4,      rotasiJam: 655.72,  warna: '#cbd5e1' },
  mars:  { nama: 'Mars',  mu: 42828.37,    radius: 3389.5, j2: 1.96045e-3,    rotasiJam: 24.6229, warna: '#fb923c' },
  venus: { nama: 'Venus', mu: 324858.59,   radius: 6051.8, j2: 4.458e-6,      rotasiJam: -2802.0, warna: '#facc15' },
};

function wrapPi(x) {
  let y = x % TAU;
  if (y > Math.PI) y -= TAU;
  if (y < -Math.PI) y += TAU;
  return y;
}
function wrapTau(x) {
  const y = x % TAU;
  return y < 0 ? y + TAU : y;
}
const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;

function assertOrbit(a, e) {
  if (!Number.isFinite(a) || a <= 0) throw new RangeError('Sumbu semi-mayor a harus > 0');
  if (!Number.isFinite(e) || e < 0 || e >= 1) throw new RangeError('Eksentrisitas e harus dalam [0, 1)');
}

/** Selesaikan persamaan Kepler M = E - e*sin(E) dengan Newton + tebakan awal yang baik. */
function solveKepler(M, e, tol = 1e-12, maxIter = 60) {
  if (e < 0 || e >= 1) throw new RangeError('e harus dalam [0, 1)');
  const Mw = wrapPi(M);
  // Newton terkurung bracket [-pi, pi]: untuk e mendekati 1 langkah Newton
  // murni bisa melompat jauh, jadi langkah yang keluar bracket diganti bisection.
  let lo = -Math.PI, hi = Math.PI;
  let E = e > 0.8 ? Math.sign(Mw || 1) * Math.PI * 0.9 : Mw + e * Math.sin(Mw);
  for (let i = 0; i < maxIter; i++) {
    const f = E - e * Math.sin(E) - Mw;
    if (Math.abs(f) < tol) return E;
    if (f > 0) hi = E; else lo = E;
    const next = E - f / (1 - e * Math.cos(E));
    E = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  throw new Error('Kepler tidak konvergen');
}

function eccentricToTrue(E, e) {
  return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
}
function trueToEccentric(nu, e) {
  return 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
}
function meanAnomalyFromTrue(nu, e) {
  const E = trueToEccentric(nu, e);
  return wrapTau(E - e * Math.sin(E));
}
function trueAnomalyFromMean(M, e) {
  return eccentricToTrue(solveKepler(M, e), e);
}

function orbitalPeriod(a, mu) {
  assertOrbit(a, 0);
  return TAU * Math.sqrt((a ** 3) / mu); // detik
}
function meanMotion(a, mu) { return Math.sqrt(mu / (a ** 3)); } // rad/s
function visViva(r, a, mu) {
  const v2 = mu * (2 / r - 1 / a);
  if (v2 < 0) throw new RangeError('r di luar jangkauan orbit');
  return Math.sqrt(v2);
}
function circularSpeed(r, mu) { return Math.sqrt(mu / r); }
function escapeSpeed(r, mu) { return Math.sqrt((2 * mu) / r); }
function specificEnergy(a, mu) { return -mu / (2 * a); }
function angularMomentum(a, e, mu) { return Math.sqrt(mu * a * (1 - e * e)); }
function periapsis(a, e) { return a * (1 - e); }
function apoapsis(a, e) { return a * (1 + e); }
function semiLatus(a, e) { return a * (1 - e * e); }
function radiusAtTrueAnomaly(a, e, nu) {
  return semiLatus(a, e) / (1 + e * Math.cos(nu));
}

/**
 * Keadaan (posisi & kecepatan) di bidang orbit, sumbu x ke periapsis,
 * lalu diputar sebesar omega (argumen periapsis).
 */
function stateFromElements({ a, e, nu = 0, omega = 0 }, mu) {
  assertOrbit(a, e);
  const p = semiLatus(a, e);
  const r = radiusAtTrueAnomaly(a, e, nu);
  const h = angularMomentum(a, e, mu);
  // Komponen di kerangka perifokal
  const xPf = r * Math.cos(nu), yPf = r * Math.sin(nu);
  const vxPf = -(mu / h) * Math.sin(nu);
  const vyPf = (mu / h) * (e + Math.cos(nu));
  const cw = Math.cos(omega), sw = Math.sin(omega);
  const rot = (x, y) => ({ x: x * cw - y * sw, y: x * sw + y * cw });
  const pos = rot(xPf, yPf);
  const vel = rot(vxPf, vyPf);
  const speed = Math.hypot(vel.x, vel.y);
  const radialSpeed = (mu / h) * e * Math.sin(nu);
  const flightPathAngle = Math.atan2(radialSpeed, h / r);
  return { r, pos, vel, speed, radialSpeed, flightPathAngle, h, energy: specificEnergy(a, mu) };
}

/** Propagasi: posisi pada waktu t detik setelah epoch dengan anomali rata-rata M0. */
function propagate({ a, e, omega = 0, M0 = 0 }, mu, t) {
  const M = M0 + meanMotion(a, mu) * t;
  const nu = trueAnomalyFromMean(M, e);
  return { ...stateFromElements({ a, e, nu, omega }, mu), nu, M: wrapTau(M) };
}

/** Sampel lintasan satu periode penuh untuk digambar. */
function sampleOrbit({ a, e, omega = 0 }, mu, n = 240) {
  assertOrbit(a, e);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const nu = (i / n) * TAU;
    const s = stateFromElements({ a, e, nu, omega }, mu);
    pts.push({ x: s.pos.x, y: s.pos.y, nu, r: s.r, speed: s.speed });
  }
  return pts;
}

/**
 * Transfer Hohmann antar dua orbit lingkaran koplanar.
 * Mengembalikan dv tiap bakar, waktu transfer, dan sudut fase target
 * yang dibutuhkan saat bakar pertama (target harus mendahului sejauh itu).
 */
function hohmann(r1, r2, mu) {
  if (r1 <= 0 || r2 <= 0) throw new RangeError('Jari-jari orbit harus > 0');
  const at = (r1 + r2) / 2;
  const et = Math.abs(r2 - r1) / (r1 + r2);
  const v1 = circularSpeed(r1, mu);
  const v2 = circularSpeed(r2, mu);
  const vp = visViva(r1, at, mu); // kecepatan di periapsis transfer (r1<r2) / apoapsis (r1>r2)
  const va = visViva(r2, at, mu);
  const dv1 = vp - v1;
  const dv2 = v2 - va;
  const transferTime = Math.PI * Math.sqrt((at ** 3) / mu); // setengah periode elips transfer
  // Selama transfer target bergerak n2*t; wahana menempuh pi rad.
  const phaseRequired = wrapTau(Math.PI - meanMotion(r2, mu) * transferTime);
  return {
    aTransfer: at, eTransfer: et, dv1, dv2,
    dvTotal: Math.abs(dv1) + Math.abs(dv2),
    transferTime, phaseRequired,
    vCircular1: v1, vCircular2: v2,
    direction: r2 > r1 ? 'naik' : r2 < r1 ? 'turun' : 'tetap',
  };
}

/** Transfer bi-eliptik lewat apoapsis bersama rb; kadang lebih hemat untuk rasio jari-jari besar. */
function bielliptic(r1, r2, rb, mu) {
  if (rb < Math.max(r1, r2)) throw new RangeError('rb harus >= kedua jari-jari orbit');
  const a1 = (r1 + rb) / 2, a2 = (r2 + rb) / 2;
  const dv1 = visViva(r1, a1, mu) - circularSpeed(r1, mu);
  const dv2 = visViva(rb, a2, mu) - visViva(rb, a1, mu);
  const dv3 = circularSpeed(r2, mu) - visViva(r2, a2, mu);
  const t = Math.PI * (Math.sqrt((a1 ** 3) / mu) + Math.sqrt((a2 ** 3) / mu));
  return { dv1, dv2, dv3, dvTotal: Math.abs(dv1) + Math.abs(dv2) + Math.abs(dv3), transferTime: t };
}

function planeChange(speed, deltaInclinationRad) {
  return 2 * speed * Math.sin(Math.abs(deltaInclinationRad) / 2);
}

/** Periode sinodis & waktu tunggu sampai sudut fase yang dibutuhkan tercapai. */
function synodicPeriod(r1, r2, mu) {
  const n1 = meanMotion(r1, mu), n2 = meanMotion(r2, mu);
  if (Math.abs(n1 - n2) < 1e-15) return Infinity;
  return TAU / Math.abs(n1 - n2);
}
function waitForPhase(r1, r2, mu, currentPhase, requiredPhase) {
  // Fase target relatif terhadap wahana berubah sebesar (n2 - n1) per detik.
  const rate = meanMotion(r2, mu) - meanMotion(r1, mu);
  if (Math.abs(rate) < 1e-15) return wrapTau(requiredPhase - currentPhase) < 1e-9 ? 0 : Infinity;
  let delta = wrapTau(requiredPhase - currentPhase);
  if (rate < 0) delta = delta - TAU; // bergerak mundur: tempuh sisa putaran ke arah negatif
  return delta / rate;
}

/**
 * Regresi node sekuler akibat J2 (rad/s), dan inklinasi sun-synchronous
 * yang membuat node berpresesi +0.9856 deg/hari mengikuti Matahari.
 */
function nodalRegression(a, e, inclinationRad, body) {
  const p = semiLatus(a, e);
  const n = meanMotion(a, body.mu);
  return -1.5 * body.j2 * ((body.radius / p) ** 2) * n * Math.cos(inclinationRad);
}
const SUN_SYNC_RATE = rad(360 / 365.2422) / 86400; // rad/s
function sunSyncInclination(a, e, body) {
  // cos(i) = -rate / (1.5 J2 (R/p)^2 n); di luar [-1,1] tidak ada solusi.
  const p = semiLatus(a, e);
  const n = meanMotion(a, body.mu);
  const denom = 1.5 * body.j2 * ((body.radius / p) ** 2) * n;
  const cosI = -SUN_SYNC_RATE / denom;
  if (cosI < -1 || cosI > 1) return null;
  return Math.acos(cosI);
}

/** Fraksi orbit lingkaran yang berada dalam bayangan silinder planet (beta = sudut terhadap bidang terminator). */
function eclipseFraction(r, bodyRadius, betaRad = 0) {
  if (r <= bodyRadius) return 1;
  const cosBeta = Math.cos(betaRad);
  const sinRho = bodyRadius / r;
  if (Math.abs(Math.sin(betaRad)) > Math.sqrt(1 - sinRho * sinRho)) return 0; // orbit tak pernah masuk bayangan
  const arg = Math.sqrt(1 - sinRho * sinRho) / cosBeta;
  if (arg >= 1) return 0;
  return Math.acos(Math.min(1, arg)) / Math.PI;
}

/** Persamaan roket Tsiolkovsky. */
function rocketDeltaV(ispSeconds, m0, mf) {
  if (ispSeconds <= 0 || m0 <= 0 || mf <= 0 || mf > m0) throw new RangeError('Massa/Isp tidak valid');
  return (G0 * ispSeconds * Math.log(m0 / mf)) / 1000; // km/s
}
function propellantForDeltaV(ispSeconds, dvKmS, dryMass) {
  const ratio = Math.exp((dvKmS * 1000) / (G0 * ispSeconds));
  return { massRatio: ratio, propellant: dryMass * (ratio - 1), wetMass: dryMass * ratio };
}

/** Klasifikasi kasar orbit Bumi dari ketinggian & eksentrisitas. */
function classifyOrbit(a, e, body) {
  const altPeri = periapsis(a, e) - body.radius;
  const altApo = apoapsis(a, e) - body.radius;
  if (altPeri < 0) return { kelas: 'Tabrakan', keterangan: 'Periapsis di bawah permukaan — lintasan menabrak benda pusat.' };
  if (altPeri < 160) return { kelas: 'Sub-orbital / reentry', keterangan: 'Periapsis terlalu rendah, drag atmosfer akan menjatuhkan orbit dengan cepat.' };
  if (e > 0.25) return { kelas: 'HEO (eliptik tinggi)', keterangan: 'Orbit eliptik tinggi, lama berdiam di dekat apoapsis (gaya Molniya).' };
  const alt = (altPeri + altApo) / 2;
  if (alt < 2000) return { kelas: 'LEO', keterangan: 'Orbit Bumi rendah: ISS, satelit pengamat, Starlink.' };
  if (alt < 34000) return { kelas: 'MEO', keterangan: 'Orbit menengah: navigasi GPS/Galileo di sekitar 20.200 km.' };
  if (Math.abs(alt - 35786) < 800) return { kelas: 'GEO', keterangan: 'Geostasioner: periode sama dengan rotasi Bumi, tampak diam di langit.' };
  return { kelas: 'Orbit tinggi', keterangan: 'Di atas GEO; periode lebih panjang dari sehari.' };
}

function validateOrbit(a, e, body) {
  const masalah = [];
  try { assertOrbit(a, e); } catch (err) { masalah.push(err.message); return masalah; }
  if (periapsis(a, e) <= body.radius) masalah.push('Periapsis di bawah permukaan benda pusat.');
  else if (periapsis(a, e) - body.radius < 160 && body === BODIES.bumi)
    masalah.push('Periapsis < 160 km: drag atmosfer sangat kuat.');
  if (e > 0.9) masalah.push('Eksentrisitas ekstrem; model dua-benda makin sensitif terhadap gangguan.');
  return masalah;
}

/** Pindai biaya Hohmann ke berbagai ketinggian target — bahan grafik dv vs tujuan. */
function hohmannScan(r1, altitudes, body) {
  return altitudes.map((alt) => {
    const h = hohmann(r1, body.radius + alt, body.mu);
    return { alt, dvTotal: h.dvTotal, transferJam: h.transferTime / 3600 };
  });
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '∞';
  const s = Math.abs(seconds);
  if (s < 120) return `${seconds.toFixed(0)} dtk`;
  if (s < 7200) return `${(seconds / 60).toFixed(1)} mnt`;
  if (s < 172800) return `${(seconds / 3600).toFixed(2)} jam`;
  return `${(seconds / 86400).toFixed(2)} hari`;
}

const OrbitKu = {
  TAU, G0, BODIES, wrapPi, wrapTau, deg, rad, solveKepler,
  eccentricToTrue, trueToEccentric, meanAnomalyFromTrue, trueAnomalyFromMean,
  orbitalPeriod, meanMotion, visViva, circularSpeed, escapeSpeed,
  specificEnergy, angularMomentum, periapsis, apoapsis, semiLatus,
  radiusAtTrueAnomaly, stateFromElements, propagate, sampleOrbit,
  hohmann, bielliptic, planeChange, synodicPeriod, waitForPhase,
  nodalRegression, sunSyncInclination, SUN_SYNC_RATE, eclipseFraction,
  rocketDeltaV, propellantForDeltaV, classifyOrbit, validateOrbit,
  hohmannScan, formatDuration,
};
if (typeof module !== 'undefined' && module.exports) module.exports = OrbitKu;
if (typeof window !== 'undefined') window.OrbitKu = OrbitKu;
