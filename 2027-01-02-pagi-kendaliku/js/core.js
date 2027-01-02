/* KendaliKu core — logika sistem kendali murni, tanpa DOM.
   Dipakai browser (window.KendaliCore) dan Node test (module.exports).
   Konvensi: polinomial koefisien menurun, mis. s^2+2s+1 -> [1,2,1]. */
(function (global) {
  'use strict';

  // ---------- bilangan kompleks ----------
  const C = {
    add: (a, b) => ({ re: a.re + b.re, im: a.im + b.im }),
    sub: (a, b) => ({ re: a.re - b.re, im: a.im - b.im }),
    mul: (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }),
    div: (a, b) => {
      const d = b.re * b.re + b.im * b.im;
      return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
    },
    abs: (a) => Math.hypot(a.re, a.im),
    argDeg: (a) => Math.atan2(a.im, a.re) * 180 / Math.PI,
  };

  // ---------- polinomial ----------
  function trim(p) {
    const a = p.slice();
    while (a.length > 1 && Math.abs(a[0]) < 1e-14) a.shift();
    return a;
  }
  function polyEval(p, s) { // Horner kompleks
    let acc = { re: 0, im: 0 };
    for (const c of p) acc = C.add(C.mul(acc, s), { re: c, im: 0 });
    return acc;
  }
  function polyAdd(a, b) {
    const n = Math.max(a.length, b.length);
    const pa = Array(n - a.length).fill(0).concat(a);
    const pb = Array(n - b.length).fill(0).concat(b);
    return trim(pa.map((v, i) => v + pb[i]));
  }
  function polyScale(a, k) { return a.map((v) => v * k); }
  function polyMul(a, b) {
    const out = Array(a.length + b.length - 1).fill(0);
    a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
    return trim(out);
  }

  /* Akar polinomial riil via Durand–Kerner (Weierstrass).
     Stabil untuk orde rendah–menengah khas fungsi alih (<= 8). */
  function polyRoots(poly) {
    const p = trim(poly);
    const n = p.length - 1;
    if (n <= 0) return [];
    if (n === 1) return [{ re: -p[1] / p[0], im: 0 }];
    const lead = p[0];
    const a = p.map((v) => v / lead);
    // jari-jari Cauchy untuk tebakan awal
    const radius = 1 + Math.max(...a.slice(1).map(Math.abs));
    let roots = [];
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n + 0.4; // offset menghindari simetri
      roots.push({ re: radius * Math.cos(ang), im: radius * Math.sin(ang) });
    }
    for (let iter = 0; iter < 800; iter++) {
      let maxDelta = 0;
      const next = roots.map((r, i) => {
        let denom = { re: 1, im: 0 };
        roots.forEach((q, j) => { if (j !== i) denom = C.mul(denom, C.sub(r, q)); });
        if (C.abs(denom) < 1e-300) denom = { re: 1e-300, im: 0 };
        const delta = C.div(polyEval(a, r), denom);
        maxDelta = Math.max(maxDelta, C.abs(delta));
        return C.sub(r, delta);
      });
      roots = next;
      if (maxDelta < 1e-13) break;
    }
    // rapikan sisa imajiner mungil & urutkan
    roots = roots.map((r) => ({ re: r.re, im: Math.abs(r.im) < 1e-9 ? 0 : r.im }));
    roots.sort((x, y) => (x.re - y.re) || (y.im - x.im));
    return roots;
  }

  // ---------- fungsi alih ----------
  function polesZeros(num, den) {
    return { poles: polyRoots(den), zeros: polyRoots(num) };
  }
  function dcGain(num, den) {
    const d0 = den[den.length - 1];
    if (Math.abs(d0) < 1e-14) return Infinity; // ada integrator
    return num[num.length - 1] / d0;
  }
  function isStable(den) {
    return polyRoots(den).every((r) => r.re < -1e-9);
  }
  function freqResponse(num, den, w) {
    const s = { re: 0, im: w };
    return C.div(polyEval(num, s), polyEval(den, s));
  }
  function bode(num, den, wMin, wMax, points) {
    const n = points || 240;
    const out = [];
    let prevPhase = null, offset = 0;
    for (let i = 0; i < n; i++) {
      const w = wMin * Math.pow(wMax / wMin, i / (n - 1));
      const g = freqResponse(num, den, w);
      let phase = C.argDeg(g) + offset;
      if (prevPhase !== null) {
        // unwrap: lompatan >180 berarti cabang atan2 bergeser
        while (phase - prevPhase > 180) { phase -= 360; offset -= 360; }
        while (phase - prevPhase < -180) { phase += 360; offset += 360; }
      }
      prevPhase = phase;
      out.push({ w, magDb: 20 * Math.log10(Math.max(C.abs(g), 1e-300)), phaseDeg: phase });
    }
    return out;
  }
  /* Gain/phase margin dari sapuan log rapat + interpolasi linear di log-w. */
  function margins(num, den) {
    const pts = bode(num, den, 1e-4, 1e5, 4000);
    let gainCrossover = null, phaseMargin = null, phaseCrossover = null, gainMarginDb = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (gainCrossover === null && a.magDb >= 0 && b.magDb < 0) {
        const f = a.magDb / (a.magDb - b.magDb);
        gainCrossover = Math.exp(Math.log(a.w) + f * (Math.log(b.w) - Math.log(a.w)));
        phaseMargin = 180 + (a.phaseDeg + f * (b.phaseDeg - a.phaseDeg));
      }
      if (phaseCrossover === null && a.phaseDeg > -180 && b.phaseDeg <= -180) {
        const f = (a.phaseDeg + 180) / (a.phaseDeg - b.phaseDeg);
        phaseCrossover = Math.exp(Math.log(a.w) + f * (Math.log(b.w) - Math.log(a.w)));
        gainMarginDb = -(a.magDb + f * (b.magDb - a.magDb));
      }
    }
    return { gainCrossover, phaseMargin, phaseCrossover, gainMarginDb };
  }

  /* Routh–Hurwitz: tabel + jumlah perubahan tanda kolom pertama
     (= jumlah pole di bidang kanan). */
  function routhHurwitz(den) {
    const p = trim(den);
    const n = p.length - 1;
    const cols = Math.ceil((n + 1) / 2);
    const table = [];
    const row0 = [], row1 = [];
    for (let i = 0; i < cols; i++) {
      row0.push(p[2 * i] !== undefined ? p[2 * i] : 0);
      row1.push(p[2 * i + 1] !== undefined ? p[2 * i + 1] : 0);
    }
    table.push(row0, row1);
    const EPS = 1e-9;
    for (let r = 2; r <= n; r++) {
      const prev = table[r - 1].slice(), prev2 = table[r - 2];
      if (Math.abs(prev[0]) < EPS) prev[0] = EPS; // kasus epsilon
      const row = [];
      for (let c = 0; c < cols - 1; c++) {
        row.push((prev[0] * (prev2[c + 1] || 0) - prev2[0] * (prev[c + 1] || 0)) / prev[0]);
      }
      row.push(0);
      table.push(row);
    }
    const firstCol = table.map((r) => r[0]);
    let signChanges = 0;
    for (let i = 1; i < firstCol.length; i++) {
      if (firstCol[i - 1] * firstCol[i] < 0) signChanges++;
    }
    return { table, firstCol, signChanges, stable: signChanges === 0 && firstCol.every((v) => Math.abs(v) > 1e-12) };
  }

  // ---------- ruang keadaan (bentuk kanonik terkendali) ----------
  function stateSpace(num, den) {
    const d = trim(den), nm = trim(num);
    const n = d.length - 1;
    if (n < 1) throw new Error('Penyebut harus minimal orde 1');
    if (nm.length - 1 > n) throw new Error('Fungsi alih tidak proper (orde pembilang > penyebut)');
    const lead = d[0];
    const a = d.map((v) => v / lead);              // monik: s^n + a1 s^(n-1)+...
    let b = nm.map((v) => v / lead);
    let D = 0;
    if (b.length === n + 1) {                       // biproper: pisahkan D
      D = b[0];
      b = b.map((v, i) => v - D * a[i]);
    }
    // samakan panjang ke n+1 lalu ambil koefisien s^(n-1)..s^0
    while (b.length < n + 1) b.unshift(0);
    const bTail = b.slice(1);                       // beta_{n-1}..beta_0
    const A = [], B = [], Cc = [];
    for (let i = 0; i < n; i++) {
      const row = Array(n).fill(0);
      if (i === 0) { for (let j = 0; j < n; j++) row[j] = -a[j + 1]; }
      else row[i - 1] = 1;
      A.push(row);
      B.push(i === 0 ? 1 : 0);
      Cc.push(bTail[i]);
    }
    return { A, B, C: Cc, D, n };
  }
  function deriv(ss, x, u) {
    const dx = new Array(ss.n);
    for (let i = 0; i < ss.n; i++) {
      let s = ss.B[i] * u;
      for (let j = 0; j < ss.n; j++) s += ss.A[i][j] * x[j];
      dx[i] = s;
    }
    return dx;
  }
  function output(ss, x, u) {
    let y = ss.D * u;
    for (let i = 0; i < ss.n; i++) y += ss.C[i] * x[i];
    return y;
  }
  function rk4Step(f, x, dt) {
    const k1 = f(x);
    const k2 = f(x.map((v, i) => v + 0.5 * dt * k1[i]));
    const k3 = f(x.map((v, i) => v + 0.5 * dt * k2[i]));
    const k4 = f(x.map((v, i) => v + dt * k3[i]));
    return x.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  }

  /* Respons langkah terbuka (u = setpoint konstan). */
  function simulateStep(num, den, opts) {
    const o = Object.assign({ tEnd: 10, dt: 0.005, setpoint: 1 }, opts || {});
    const ss = stateSpace(num, den);
    let x = Array(ss.n).fill(0);
    const t = [], y = [];
    const steps = Math.round(o.tEnd / o.dt);
    for (let i = 0; i <= steps; i++) {
      t.push(i * o.dt);
      y.push(output(ss, x, o.setpoint));
      x = rk4Step((xx) => deriv(ss, xx, o.setpoint), x, o.dt);
      if (!x.every(Number.isFinite) || Math.abs(y[y.length - 1]) > 1e9) break;
    }
    return { t, y };
  }

  /* Loop tertutup PID: derivatif pada pengukuran + filter orde-1,
     saturasi aktuator opsional + anti-windup kondisional. */
  function simulatePID(num, den, pid, opts) {
    const o = Object.assign(
      { tEnd: 10, dt: 0.005, setpoint: 1, tau: 0.05, uMin: -Infinity, uMax: Infinity, disturbance: 0, disturbanceAt: Infinity },
      opts || {});
    const ss = stateSpace(num, den);
    // keadaan gabungan: [x plant..., integral, z filter derivatif]
    let state = Array(ss.n + 2).fill(0);
    const t = [], y = [], uArr = [];
    const steps = Math.round(o.tEnd / o.dt);
    const control = (st) => {
      const x = st.slice(0, ss.n), integ = st[ss.n], z = st[ss.n + 1];
      // y tanpa suku D*u untuk menghindari loop aljabar saat D!=0: aproksimasi y=Cx
      let yMeas = 0;
      for (let i = 0; i < ss.n; i++) yMeas += ss.C[i] * x[i];
      const e = o.setpoint - yMeas;
      const dMeas = o.tau > 0 ? (yMeas - z) / o.tau : 0;
      const uRaw = pid.kp * e + pid.ki * integ - pid.kd * dMeas;
      const u = Math.min(o.uMax, Math.max(o.uMin, uRaw));
      return { x, integ, z, yMeas, e, u, uRaw };
    };
    for (let i = 0; i <= steps; i++) {
      const c = control(state);
      t.push(i * o.dt); y.push(c.yMeas); uArr.push(c.u);
      const dist = i * o.dt >= o.disturbanceAt ? o.disturbance : 0;
      state = rk4Step((st) => {
        const cc = control(st);
        const dx = deriv(ss, cc.x, cc.u + dist);
        // anti-windup: jangan integrasi saat jenuh searah error
        const saturated = cc.u !== cc.uRaw && Math.sign(cc.e) === Math.sign(cc.uRaw);
        const dInt = saturated ? 0 : cc.e;
        const dz = o.tau > 0 ? (cc.yMeas - cc.z) / o.tau : 0;
        return dx.concat([dInt, dz]);
      }, state, o.dt);
      if (!state.every(Number.isFinite) || Math.abs(y[y.length - 1]) > 1e9) break;
    }
    return { t, y, u: uArr };
  }

  // ---------- metrik respons langkah ----------
  function stepMetrics(t, y, setpoint) {
    const sp = setpoint === undefined ? 1 : setpoint;
    const tail = y.slice(Math.max(0, Math.floor(y.length * 0.95)));
    const finalValue = tail.reduce((s, v) => s + v, 0) / tail.length;
    const peak = Math.max(...y), trough = Math.min(...y);
    const peakIdx = y.indexOf(peak);
    const overshootPct = sp !== 0 ? Math.max(0, (peak - sp) / Math.abs(sp) * 100) : 0;
    // undershoot = celupan di bawah nol (arah berlawanan setpoint), bukan titik awal
    const undershootPct = sp !== 0 ? Math.max(0, (sp > 0 ? -trough : trough) / Math.abs(sp) * 100) : 0;
    // rise time 10%->90% dari nilai akhir
    const ref = Math.abs(finalValue) > 1e-9 ? finalValue : sp;
    const cross = (frac) => {
      const level = frac * ref;
      for (let i = 1; i < y.length; i++) {
        if ((ref > 0 && y[i - 1] < level && y[i] >= level) || (ref < 0 && y[i - 1] > level && y[i] <= level)) {
          const f = (level - y[i - 1]) / (y[i] - y[i - 1] || 1);
          return t[i - 1] + f * (t[i] - t[i - 1]);
        }
      }
      return null;
    };
    const t10 = cross(0.1), t90 = cross(0.9);
    const riseTime = (t10 !== null && t90 !== null) ? t90 - t10 : null;
    // settling 2% di sekitar setpoint (atau nilai akhir bila sp=0)
    const band = 0.02 * Math.abs(sp || ref || 1);
    let settlingTime = null;
    for (let i = y.length - 1; i >= 0; i--) {
      if (Math.abs(y[i] - sp) > band) { settlingTime = i + 1 < t.length ? t[i + 1] : null; break; }
      if (i === 0) settlingTime = 0;
    }
    let iae = 0, itae = 0;
    for (let i = 1; i < t.length; i++) {
      const dt = t[i] - t[i - 1], e = Math.abs(sp - y[i]);
      iae += e * dt; itae += t[i] * e * dt;
    }
    return {
      finalValue, steadyError: sp - finalValue, peak, peakTime: t[peakIdx],
      overshootPct, undershootPct, riseTime, settlingTime, iae, itae,
    };
  }

  // ---------- root locus & tuning ----------
  function rootLocus(num, den, gains) {
    return gains.map((k) => ({ k, roots: polyRoots(polyAdd(den, polyScale(num, k))) }));
  }
  /* Ziegler–Nichols ultimat: Ku dari frekuensi fase -180°, Pu periode osilasi. */
  function zieglerNichols(num, den) {
    const m = margins(num, den);
    if (m.phaseCrossover === null || m.gainMarginDb === null) return null;
    const Ku = Math.pow(10, m.gainMarginDb / 20);
    const Pu = 2 * Math.PI / m.phaseCrossover;
    return {
      Ku, Pu, wu: m.phaseCrossover,
      P: { kp: 0.5 * Ku, ki: 0, kd: 0 },
      PI: { kp: 0.45 * Ku, ki: 0.45 * Ku / (Pu / 1.2), kd: 0 },
      PID: { kp: 0.6 * Ku, ki: 0.6 * Ku / (0.5 * Pu), kd: 0.6 * Ku * 0.125 * Pu },
    };
  }
  function secondOrder(wn, zeta) {
    const num = [wn * wn], den = [1, 2 * zeta * wn, wn * wn];
    const wd = wn * Math.sqrt(Math.max(0, 1 - zeta * zeta));
    return {
      num, den, wd,
      overshootPct: zeta < 1 ? Math.exp(-Math.PI * zeta / Math.sqrt(1 - zeta * zeta)) * 100 : 0,
      peakTime: wd > 0 ? Math.PI / wd : null,
      settlingApprox: zeta * wn > 0 ? 4 / (zeta * wn) : null,
    };
  }

  // ---------- parsing & format ----------
  function parseCoeffs(str) {
    if (Array.isArray(str)) return str.map(Number);
    const parts = String(str).trim().split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) throw new Error('Koefisien kosong');
    const vals = parts.map(Number);
    if (vals.some((v) => !Number.isFinite(v))) throw new Error('Koefisien harus angka: "' + str + '"');
    return vals;
  }
  function formatPoly(p) {
    const a = trim(p), n = a.length - 1;
    const terms = [];
    a.forEach((c, i) => {
      if (Math.abs(c) < 1e-12) return;
      const power = n - i;
      const mag = Math.abs(c);
      const coef = (power > 0 && Math.abs(mag - 1) < 1e-12) ? '' : trimNum(mag);
      const varPart = power === 0 ? '' : power === 1 ? 's' : 's^' + power;
      terms.push({ sign: c < 0 ? '-' : '+', text: coef + varPart });
    });
    if (!terms.length) return '0';
    return terms.map((t, i) => (i === 0 ? (t.sign === '-' ? '-' : '') + t.text : ' ' + t.sign + ' ' + t.text)).join('');
  }
  function trimNum(v) {
    return String(Math.round(v * 10000) / 10000);
  }
  function formatComplex(r) {
    if (Math.abs(r.im) < 1e-9) return trimNum(r.re);
    return trimNum(r.re) + (r.im >= 0 ? ' + ' : ' - ') + trimNum(Math.abs(r.im)) + 'j';
  }

  // ---------- eksperimen tersimpan ----------
  function validateExperiment(e) {
    if (!e || typeof e !== 'object') return 'bukan objek';
    if (!e.name || typeof e.name !== 'string') return 'nama wajib';
    try {
      const num = parseCoeffs(e.num), den = parseCoeffs(e.den);
      stateSpace(num, den);
    } catch (err) { return err.message; }
    if (!e.pid || ['kp', 'ki', 'kd'].some((k) => !Number.isFinite(Number(e.pid[k])))) return 'PID tidak valid';
    return null;
  }
  function filterExperiments(list, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return list.slice();
    return list.filter((e) => (e.name + ' ' + (e.note || '')).toLowerCase().includes(q));
  }
  function sortExperiments(list, by) {
    const arr = list.slice();
    if (by === 'name') arr.sort((a, b) => a.name.localeCompare(b.name));
    else if (by === 'overshoot') arr.sort((a, b) => (a.metrics?.overshootPct ?? 1e9) - (b.metrics?.overshootPct ?? 1e9));
    else if (by === 'iae') arr.sort((a, b) => (a.metrics?.iae ?? 1e9) - (b.metrics?.iae ?? 1e9));
    else arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return arr;
  }
  function experimentsToCSV(list) {
    const head = 'nama,pembilang,penyebut,Kp,Ki,Kd,overshoot_%,settling_s,IAE,catatan';
    const rows = list.map((e) => [
      '"' + String(e.name).replace(/"/g, '""') + '"',
      '"' + parseCoeffs(e.num).join(' ') + '"',
      '"' + parseCoeffs(e.den).join(' ') + '"',
      e.pid.kp, e.pid.ki, e.pid.kd,
      e.metrics ? round3(e.metrics.overshootPct) : '',
      e.metrics && e.metrics.settlingTime !== null ? round3(e.metrics.settlingTime) : '',
      e.metrics ? round3(e.metrics.iae) : '',
      '"' + String(e.note || '').replace(/"/g, '""') + '"',
    ].join(','));
    return [head].concat(rows).join('\n');
  }
  function round3(v) { return Math.round(v * 1000) / 1000; }

  const PLANTS = [
    { id: 'motor-dc', name: 'Motor DC (posisi)', num: [1], den: [1, 3, 2, 0], note: '1/(s(s+1)(s+2)) — servo posisi klasik' },
    { id: 'suhu', name: 'Ruang pemanas', num: [0.8], den: [25, 6, 1], note: 'Dua lag termal berurutan, lambat' },
    { id: 'pegas', name: 'Massa–pegas–peredam', num: [4], den: [1, 0.4, 4], note: 'Osilasi ringan, zeta=0,1' },
    { id: 'tangki', name: 'Level tangki ganda', num: [1], den: [6, 5, 1], note: '(s+... ) dua tangki berinteraksi' },
    { id: 'orde3', name: 'Proses orde-3', num: [1], den: [1, 6, 11, 6], note: '1/((s+1)(s+2)(s+3)) — kandidat Ziegler–Nichols' },
    { id: 'pendulum', name: 'Pendulum terbalik (linear)', num: [1], den: [1, 0, -9.81], note: 'Tidak stabil terbuka — PID harus menstabilkan' },
  ];

  const api = {
    C, trim, polyEval, polyAdd, polyScale, polyMul, polyRoots,
    polesZeros, dcGain, isStable, freqResponse, bode, margins, routhHurwitz,
    stateSpace, simulateStep, simulatePID, stepMetrics,
    rootLocus, zieglerNichols, secondOrder,
    parseCoeffs, formatPoly, formatComplex,
    validateExperiment, filterExperiments, sortExperiments, experimentsToCSV,
    PLANTS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.KendaliCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
