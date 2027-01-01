/* FluidaKu — inti mekanika fluida murni (tanpa DOM), dipakai browser & node --test.
   Satuan SI penuh di dalam: m, m3/s, Pa, kg/m3, Pa.s. UI yang mengonversi. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FluidaCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const G = 9.80665;

  /* ---------- katalog ---------- */
  // Kekasaran absolut epsilon (mm) — nilai buku teks (Munson/White) nilai tengah.
  const MATERIALS = [
    { id: 'pvc', name: 'PVC / plastik halus', epsMm: 0.0015 },
    { id: 'copper', name: 'Tembaga / kuningan', epsMm: 0.0015 },
    { id: 'stainless', name: 'Baja tahan karat (stainless)', epsMm: 0.015 },
    { id: 'commercial-steel', name: 'Baja komersial', epsMm: 0.045 },
    { id: 'galvanized', name: 'Besi galvanis', epsMm: 0.15 },
    { id: 'cast-iron', name: 'Besi tuang (cast iron)', epsMm: 0.26 },
    { id: 'concrete', name: 'Beton', epsMm: 0.3 },
    { id: 'riveted', name: 'Baja berpaku keling (riveted)', epsMm: 3.0 },
  ];

  // Koefisien rugi minor K (referensi kecepatan pipa).
  const FITTINGS = [
    { id: 'entrance-sharp', name: 'Pintu masuk tajam (sharp entrance)', k: 0.5 },
    { id: 'entrance-rounded', name: 'Pintu masuk membulat (rounded)', k: 0.04 },
    { id: 'exit', name: 'Pintu keluar (exit loss)', k: 1.0 },
    { id: 'elbow90-flanged', name: 'Elbow 90° flanged', k: 0.3 },
    { id: 'elbow90-threaded', name: 'Elbow 90° threaded', k: 1.5 },
    { id: 'elbow45', name: 'Elbow 45°', k: 0.4 },
    { id: 'tee-through', name: 'Tee — aliran lurus', k: 0.6 },
    { id: 'tee-branch', name: 'Tee — aliran cabang', k: 1.8 },
    { id: 'gate-open', name: 'Gate valve terbuka penuh', k: 0.15 },
    { id: 'globe-open', name: 'Globe valve terbuka penuh', k: 10 },
    { id: 'check-valve', name: 'Check valve (swing)', k: 2.5 },
    { id: 'ball-open', name: 'Ball valve terbuka penuh', k: 0.05 },
  ];

  // Fluida selain air: sifat pada ~20°C (konstan; air dihitung dari suhu).
  const FLUIDS = [
    { id: 'water', name: 'Air (sifat dari suhu)', tempDependent: true },
    { id: 'seawater', name: 'Air laut 20°C', rho: 1025, mu: 0.00107 },
    { id: 'oil-light', name: 'Oli mesin ringan 20°C', rho: 891, mu: 0.29 },
    { id: 'glycerin', name: 'Gliserin 20°C', rho: 1260, mu: 1.49 },
    { id: 'gasoline', name: 'Bensin 20°C', rho: 680, mu: 0.00029 },
    { id: 'mercury', name: 'Air raksa 20°C', rho: 13550, mu: 0.00156 },
    { id: 'air', name: 'Udara 20°C, 1 atm', rho: 1.204, mu: 0.00001825 },
  ];

  /* ---------- sifat air dari suhu (0–100°C) ---------- */
  // Densitas: polinom Kell (kg/m3). Viskositas: korelasi Andrade/Vogel air.
  function waterDensity(tC) {
    // Korelasi densitas air 0–100°C (maksimum di ~4°C terwakili).
    const t = tC;
    return 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * Math.pow(t - 3.9863, 2));
  }
  function waterViscosity(tC) { // Pa.s, korelasi Vogel: mu = 2.414e-5 * 10^(247.8/(T-140))
    const T = tC + 273.15;
    return 2.414e-5 * Math.pow(10, 247.8 / (T - 140));
  }
  // Tekanan uap jenuh air (Pa) — persamaan Antoine (mmHg, 1–100°C) dikonversi.
  function waterVaporPressure(tC) {
    const mmHg = Math.pow(10, 8.07131 - 1730.63 / (233.426 + tC));
    return mmHg * 133.322;
  }
  function fluidProps(fluidId, tC) {
    const f = FLUIDS.find((x) => x.id === fluidId) || FLUIDS[0];
    if (f.tempDependent) {
      const rho = waterDensity(tC), mu = waterViscosity(tC);
      return { id: f.id, name: f.name, rho, mu, nu: mu / rho, vaporPa: waterVaporPressure(tC) };
    }
    return { id: f.id, name: f.name, rho: f.rho, mu: f.mu, nu: f.mu / f.rho, vaporPa: null };
  }

  /* ---------- aliran pipa ---------- */
  const area = (d) => Math.PI * d * d / 4;
  const velocity = (q, d) => q / area(d);
  const reynolds = (rho, v, d, mu) => rho * Math.abs(v) * d / mu;

  function regime(re) {
    if (re < 2300) return 'laminar';
    if (re < 4000) return 'transisi';
    return 'turbulen';
  }

  // Faktor gesek Darcy. Laminar eksak 64/Re. Turbulen: Colebrook implisit
  // diselesaikan iterasi titik-tetap dengan tebakan Haaland (konvergen <1e-12).
  // Transisi 2300–4000: interpolasi log antara ujung laminar & Colebrook
  // (di dunia nyata tak tentu — ditandai lewat regime()).
  function frictionFactor(re, relRough) {
    if (!(re > 0)) return NaN;
    const rr = Math.max(0, relRough || 0);
    const colebrook = (r) => {
      let f = haaland(r, rr);
      for (let i = 0; i < 100; i++) {
        const next = 1 / Math.pow(-2 * Math.log10(rr / 3.7 + 2.51 / (r * Math.sqrt(f))), 2);
        if (Math.abs(next - f) < 1e-13) { f = next; break; }
        f = next;
      }
      return f;
    };
    if (re < 2300) return 64 / re;
    if (re >= 4000) return colebrook(re);
    const fLam = 64 / 2300, fTurb = colebrook(4000);
    const w = (Math.log(re) - Math.log(2300)) / (Math.log(4000) - Math.log(2300));
    return Math.exp(Math.log(fLam) * (1 - w) + Math.log(fTurb) * w);
  }
  function haaland(re, relRough) {
    const rr = Math.max(0, relRough || 0);
    return Math.pow(-1.8 * Math.log10(Math.pow(rr / 3.7, 1.11) + 6.9 / re), -2);
  }
  function swameeJain(re, relRough) {
    const rr = Math.max(0, relRough || 0);
    return 0.25 / Math.pow(Math.log10(rr / 3.7 + 5.74 / Math.pow(re, 0.9)), 2);
  }

  // Analisis pipa tunggal lengkap. fittings: [{k, qty}]
  function pipeFlow({ q, d, length, epsMm, rho, mu, fittings = [], dz = 0 }) {
    const v = velocity(q, d);
    const re = reynolds(rho, v, d, mu);
    const relRough = (epsMm / 1000) / d;
    const f = frictionFactor(re, relRough);
    const dynHead = v * v / (2 * G);
    const majorHead = f * (length / d) * dynHead;
    const kTotal = fittings.reduce((s, x) => s + x.k * (x.qty || 1), 0);
    const minorHead = kTotal * dynHead;
    const frictionHead = majorHead + minorHead;
    const totalHead = frictionHead + dz; // head yang harus disediakan pompa/gravitasi
    return {
      q, d, v, re, regime: regime(re), relRough, f,
      fHaaland: re >= 4000 ? haaland(re, relRough) : null,
      fSwameeJain: re >= 4000 ? swameeJain(re, relRough) : null,
      dynHead, majorHead, minorHead, kTotal, frictionHead, dz, totalHead,
      pressureDropPa: rho * G * frictionHead,
      wallShearPa: f * rho * v * v / 8,
      powerLossW: rho * G * q * frictionHead,
      entranceLengthM: re < 2300 ? 0.06 * re * d : 4.4 * Math.pow(re, 1 / 6) * d,
    };
  }

  // Debit dari head gesek yang tersedia (masalah tipe-2): bisection monoton.
  function flowFromHead({ head, d, length, epsMm, rho, mu, fittings = [] }) {
    if (!(head > 0)) return { q: 0, result: null };
    let lo = 0, hi = 1e-6;
    const h = (q) => pipeFlow({ q, d, length, epsMm, rho, mu, fittings }).frictionHead;
    while (h(hi) < head && hi < 1e4) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (h(mid) < head) lo = mid; else hi = mid;
    }
    const q = (lo + hi) / 2;
    return { q, result: pipeFlow({ q, d, length, epsMm, rho, mu, fittings }) };
  }

  // Diameter ekonomis kasar: kecepatan target 1–2 m/s untuk air (aturan praktis).
  function diameterForVelocity(q, vTarget) { return Math.sqrt(4 * q / (Math.PI * vTarget)); }

  /* ---------- Bernoulli & manometer & hidrostatika ---------- */
  // p2 dari p1, v1, v2, z1, z2, head loss. Semua SI.
  function bernoulli({ p1, v1, z1, v2, z2, rho, headLoss = 0 }) {
    const p2 = p1 + rho * G * (z1 - z2) + 0.5 * rho * (v1 * v1 - v2 * v2) - rho * G * headLoss;
    return { p2, totalHead1: p1 / (rho * G) + v1 * v1 / (2 * G) + z1 };
  }
  // Venturi: debit dari beda tekanan, koefisien debit Cd.
  function venturi({ d1, d2, dp, rho, cd = 0.98 }) {
    const a1 = area(d1), a2 = area(d2);
    const qIdeal = a2 * Math.sqrt(2 * dp / rho / (1 - Math.pow(a2 / a1, 2)));
    const q = cd * qIdeal;
    return { q, v1: q / a1, v2: q / a2 };
  }
  // Manometer U: dp = (rho_mano - rho_fluida) g h (kaki sama fluida proses).
  function manometer({ rhoMano, rhoFluid, h }) {
    return { dpPa: (rhoMano - rhoFluid) * G * h, headM: (rhoMano / rhoFluid - 1) * h };
  }
  // Gaya hidrostatik pada pelat datar miring: F = rho g h_c A, pusat tekanan.
  function hydrostaticGate({ rho, depthCentroid, width, height, angleDeg = 90 }) {
    const A = width * height;
    const F = rho * G * depthCentroid * A;
    const sin = Math.sin(angleDeg * Math.PI / 180);
    const yc = depthCentroid / sin; // jarak sepanjang pelat dari permukaan
    const Icg = width * Math.pow(height, 3) / 12;
    const yp = yc + Icg / (yc * A); // pusat tekanan sepanjang pelat
    return { forceN: F, area: A, centerOfPressureDepth: yp * sin, yp };
  }

  /* ---------- pompa: kurva sistem vs kurva pompa ---------- */
  // Sistem: H = Hstatis + K Q^2 (K dari pipa pada Q acuan — f berubah lemah).
  // Pompa: H = H0 - a Q^2. Titik operasi = perpotongan analitik.
  function pumpOperatingPoint({ pipe, staticHead, pumpH0, pumpA, efficiency = 0.7, rho }) {
    // K dihitung eksak dengan menyelesaikan ulang: pakai iterasi karena f(Q).
    let q = Math.sqrt(Math.max(0, (pumpH0 - staticHead)) / (pumpA + 1));
    for (let i = 0; i < 60; i++) {
      const r = pipeFlow({ ...pipe, q: Math.max(q, 1e-9), rho });
      const K = q > 0 ? r.frictionHead / (q * q) : 0;
      const denom = pumpA + K;
      const qNext = pumpH0 > staticHead ? Math.sqrt((pumpH0 - staticHead) / denom) : 0;
      if (Math.abs(qNext - q) < 1e-12) { q = qNext; break; }
      q = qNext;
    }
    const head = pumpH0 - pumpA * q * q;
    const hydraulicW = rho * G * q * head;
    return {
      q, head, hydraulicW,
      shaftW: efficiency > 0 ? hydraulicW / efficiency : Infinity,
      efficiency,
      noFlow: pumpH0 <= staticHead,
      pipeResult: q > 0 ? pipeFlow({ ...pipe, q, rho }) : null,
    };
  }
  // NPSHa = (p_atm - p_uap)/(rho g) + z_sumber - h_loss_suction (z negatif bila pompa di atas sumber).
  function npshAvailable({ pAtm = 101325, vaporPa, rho, suctionLift, suctionLossHead = 0 }) {
    return (pAtm - vaporPa) / (rho * G) - suctionLift - suctionLossHead;
  }
  function cavitationRisk(npsha, npshr) {
    if (npsha < npshr) return 'kavitasi';
    if (npsha < npshr + 0.5) return 'marginal';
    return 'aman';
  }

  /* ---------- saluran terbuka (Manning) ---------- */
  function channelSection({ shape, b, y, sideSlope = 0 }) {
    let A, P, topWidth;
    if (shape === 'trapezoid') {
      A = (b + sideSlope * y) * y;
      P = b + 2 * y * Math.sqrt(1 + sideSlope * sideSlope);
      topWidth = b + 2 * sideSlope * y;
    } else if (shape === 'triangle') {
      A = sideSlope * y * y;
      P = 2 * y * Math.sqrt(1 + sideSlope * sideSlope);
      topWidth = 2 * sideSlope * y;
    } else { // rectangle
      A = b * y; P = b + 2 * y; topWidth = b;
    }
    return { A, P, R: A / P, topWidth, hydraulicDepth: A / topWidth };
  }
  function manningFlow({ shape, b, y, sideSlope = 0, n, slope }) {
    const s = channelSection({ shape, b, y, sideSlope });
    const v = (1 / n) * Math.pow(s.R, 2 / 3) * Math.sqrt(slope);
    const q = v * s.A;
    const froude = v / Math.sqrt(G * s.hydraulicDepth);
    return { ...s, v, q, froude, flowRegime: froude < 0.95 ? 'subkritis' : froude > 1.05 ? 'superkritis' : 'kritis' };
  }
  // Kedalaman normal untuk Q target: bisection (Q monoton naik terhadap y).
  function normalDepth({ shape, b, sideSlope = 0, n, slope, qTarget }) {
    let lo = 1e-6, hi = 1;
    const q = (y) => manningFlow({ shape, b, y, sideSlope, n, slope }).q;
    while (q(hi) < qTarget && hi < 1e4) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (q(mid) < qTarget) lo = mid; else hi = mid;
    }
    const y = (lo + hi) / 2;
    return { y, result: manningFlow({ shape, b, y, sideSlope, n, slope }) };
  }
  // Kedalaman kritis persegi: yc = (q^2/g)^(1/3), q = debit per satuan lebar.
  function criticalDepthRect(qPerWidth) { return Math.pow(qPerWidth * qPerWidth / G, 1 / 3); }
  const MANNING_N = [
    { id: 'glass', name: 'Kaca / plastik licin', n: 0.010 },
    { id: 'finished-concrete', name: 'Beton finishing halus', n: 0.012 },
    { id: 'earth-straight', name: 'Tanah lurus bersih', n: 0.022 },
    { id: 'earth-weeds', name: 'Tanah berumput / berliku', n: 0.030 },
    { id: 'gravel', name: 'Kerikil kasar', n: 0.035 },
    { id: 'natural-stream', name: 'Sungai alami bersih', n: 0.035 },
    { id: 'floodplain', name: 'Dataran banjir berpohon', n: 0.10 },
  ];

  /* ---------- drag & kecepatan terminal ---------- */
  // Cd bola: korelasi Clift–Gauvin (valid Re < 2e5).
  function sphereDragCd(re) {
    if (!(re > 0)) return NaN;
    return 24 / re * (1 + 0.15 * Math.pow(re, 0.687)) + 0.42 / (1 + 42500 * Math.pow(re, -1.16));
  }
  function dragForce({ cd, rho, v, areaRef }) { return 0.5 * rho * v * v * cd * areaRef; }
  // Kecepatan terminal bola: selesaikan drag = berat bersih, bisection.
  function terminalVelocity({ d, rhoParticle, rho, mu }) {
    const vol = Math.PI * d ** 3 / 6;
    const netWeight = (rhoParticle - rho) * vol * G;
    if (netWeight <= 0) return { v: 0, floats: true, re: 0, cd: NaN };
    const aRef = area(d);
    const drag = (v) => dragForce({ cd: sphereDragCd(reynolds(rho, v, d, mu)), rho, v, areaRef: aRef });
    let lo = 0, hi = 1e-4;
    while (drag(hi) < netWeight && hi < 1e5) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (drag(mid) < netWeight) lo = mid; else hi = mid;
    }
    const v = (lo + hi) / 2;
    const re = reynolds(rho, v, d, mu);
    return { v, floats: false, re, cd: sphereDragCd(re), stokesV: G * d * d * (rhoParticle - rho) / (18 * mu) };
  }

  /* ---------- sapuan (sweep) untuk grafik ---------- */
  function sweepDiameter(base, diameters) {
    return diameters.map((d) => {
      const r = pipeFlow({ ...base, d });
      return { d, v: r.v, re: r.re, f: r.f, frictionHead: r.frictionHead, powerLossW: r.powerLossW };
    });
  }
  function sweepFlow(base, flows) {
    return flows.map((q) => {
      const r = pipeFlow({ ...base, q });
      return { q, v: r.v, re: r.re, f: r.f, frictionHead: r.frictionHead, regime: r.regime };
    });
  }
  // Kurva Moody: f(Re) untuk beberapa kekasaran relatif.
  function moodyCurve(relRough, reMin = 600, reMax = 1e8, points = 90) {
    const out = [];
    for (let i = 0; i < points; i++) {
      const re = reMin * Math.pow(reMax / reMin, i / (points - 1));
      out.push({ re, f: frictionFactor(re, relRough) });
    }
    return out;
  }

  /* ---------- validasi & format ---------- */
  function validatePipeInput(x) {
    const errs = [];
    if (!(x.q > 0)) errs.push('Debit harus > 0.');
    if (!(x.d > 0)) errs.push('Diameter harus > 0.');
    if (!(x.length >= 0)) errs.push('Panjang pipa tidak boleh negatif.');
    if (x.d > 0 && x.epsMm / 1000 / x.d > 0.05) errs.push('Kekasaran relatif ε/D > 0,05 — di luar rentang Colebrook/Moody yang wajar.');
    return errs;
  }
  function fmt(x, digits = 3) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    const a = Math.abs(x);
    if (a !== 0 && (a >= 1e6 || a < 1e-3)) return x.toExponential(2).replace('.', ',');
    return x.toLocaleString('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  }

  return {
    G, MATERIALS, FITTINGS, FLUIDS, MANNING_N,
    waterDensity, waterViscosity, waterVaporPressure, fluidProps,
    area, velocity, reynolds, regime, frictionFactor, haaland, swameeJain,
    pipeFlow, flowFromHead, diameterForVelocity,
    bernoulli, venturi, manometer, hydrostaticGate,
    pumpOperatingPoint, npshAvailable, cavitationRisk,
    channelSection, manningFlow, normalDepth, criticalDepthRect,
    sphereDragCd, dragForce, terminalVelocity,
    sweepDiameter, sweepFlow, moodyCurve, validatePipeInput, fmt,
  };
});
