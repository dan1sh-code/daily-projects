'use strict';
/* TermoKu — lapisan UI. Semua fisika ada di js/core.js (TermoCore). */
(function () {
  const C = window.TermoCore;
  const $ = (id) => document.getElementById(id);

  const PARAM_DEFS = {
    otto: [
      { key: 'r', label: 'Rasio kompresi r', hint: 'V₁/V₂ — bensin nyata 8–13', min: 4, max: 16, step: 0.1, def: 10 },
      { key: 'alpha', label: 'Kenaikan tekanan α', hint: 'T₃/T₂ saat pembakaran', min: 1.2, max: 4, step: 0.05, def: 3 },
    ],
    diesel: [
      { key: 'r', label: 'Rasio kompresi r', hint: 'V₁/V₂ — diesel nyata 14–24', min: 10, max: 24, step: 0.1, def: 18 },
      { key: 'rc', label: 'Rasio cutoff rc', hint: 'V₃/V₂ selama pembakaran', min: 1.2, max: 3.5, step: 0.05, def: 2 },
    ],
    dual: [
      { key: 'r', label: 'Rasio kompresi r', hint: 'V₁/V₂', min: 8, max: 20, step: 0.1, def: 14 },
      { key: 'rp', label: 'Rasio tekanan rp', hint: 'P₃/P₂ (bagian isokhorik)', min: 1.1, max: 2.5, step: 0.05, def: 1.6 },
      { key: 'rc', label: 'Rasio cutoff rc', hint: 'V₄/V₃ (bagian isobarik)', min: 1.1, max: 3, step: 0.05, def: 1.8 },
    ],
    carnot: [
      { key: 'Th', label: 'Suhu reservoir panas Th', hint: 'kelvin; Tc = T₁', min: 500, max: 1600, step: 10, def: 900, unit: ' K' },
      { key: 're', label: 'Ekspansi isotermal re', hint: 'V₃/V₂ pada Th', min: 1.2, max: 4, step: 0.05, def: 2 },
    ],
    stirling: [
      { key: 'Th', label: 'Suhu sisi panas Th', hint: 'kelvin; Tc = T₁', min: 500, max: 1300, step: 10, def: 900, unit: ' K' },
      { key: 'rv', label: 'Rasio volume rv', hint: 'V maks / V min', min: 1.5, max: 6, step: 0.1, def: 3 },
      { key: 'regen', label: 'Efektivitas regenerator', hint: '1 = sempurna (= Carnot)', min: 0, max: 1, step: 0.05, def: 0.8, percent: true },
    ],
    brayton: [
      { key: 'rp', label: 'Rasio tekanan rp', hint: 'P₂/P₁ kompresor', min: 2, max: 30, step: 0.5, def: 8 },
      { key: 'T3', label: 'Suhu masuk turbin T₃', hint: 'kelvin — batas material bilah', min: 900, max: 1800, step: 10, def: 1400, unit: ' K' },
    ],
  };

  const PRESETS = [
    { label: '🚗 Bensin harian', cycle: 'otto', params: { r: 10.5, alpha: 3 } },
    { label: '🏎️ Bensin performa', cycle: 'otto', params: { r: 13, alpha: 3.4 } },
    { label: '🚚 Diesel truk', cycle: 'diesel', params: { r: 18, rc: 2.2 } },
    { label: '✈️ Turbin gas', cycle: 'brayton', params: { rp: 16, T3: 1600 } },
    { label: '♨️ Stirling surya', cycle: 'stirling', params: { Th: 1000, rv: 3.5, regen: 0.9 } },
    { label: '🎓 Carnot buku teks', cycle: 'carnot', params: { Th: 600, re: 2 } },
  ];

  const COMPARE_PARAMS = {
    otto: { r: 10, alpha: 3 },
    diesel: { r: 18, rc: 2 },
    dual: { r: 14, rp: 1.6, rc: 1.8 },
    carnot: { Th: 900, re: 2 },
    stirling: { Th: 900, rv: 3, regen: 0.8 },
    brayton: { rp: 8, T3: 1400 },
  };

  const PROCESS_COLORS = ['#4dc3ff', '#ff8a3d', '#ffc24d', '#7ee08a', '#c792ff'];

  const state = {
    cycle: 'otto',
    gas: 'udara',
    params: {}, // per siklus: {otto:{r,alpha}, ...}
    result: null,
    curves: [],
    playing: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    phase: 0, // 0..jumlah proses
    lastTs: null,
  };
  for (const [name, defs] of Object.entries(PARAM_DEFS)) {
    state.params[name] = {};
    for (const d of defs) state.params[name][d.key] = d.def;
  }

  // ---------- format ----------
  const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
  const pct = (x) => (x * 100).toFixed(1).replace('.', ',') + '%';
  const kj = (j) => nf.format(j / 1000) + ' kJ';
  function paramText(def, value) {
    if (def.percent) return pct(value);
    const digits = def.step < 1 ? 2 : 0;
    return value.toFixed(digits).replace('.', ',') + (def.unit || '');
  }

  // ---------- kontrol ----------
  function buildCycleSelect() {
    const sel = $('cycle-select');
    sel.innerHTML = '';
    for (const [name, def] of Object.entries(C.CYCLE_DEFS)) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = def.label;
      sel.appendChild(opt);
    }
    sel.value = state.cycle;
    sel.addEventListener('change', () => {
      state.cycle = sel.value;
      buildSliders();
      update();
    });
  }

  function buildGasSelect() {
    const sel = $('gas-select');
    sel.innerHTML = '';
    for (const [key, gas] of Object.entries(C.GASES)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = gas.label + ' (γ=' + String(gas.gamma).replace('.', ',') + ')';
      sel.appendChild(opt);
    }
    sel.value = state.gas;
    sel.addEventListener('change', () => { state.gas = sel.value; update(); });
  }

  function buildSliders() {
    const wrap = $('sliders');
    wrap.innerHTML = '';
    $('cycle-desc').textContent = C.CYCLE_DEFS[state.cycle].description;
    for (const def of PARAM_DEFS[state.cycle]) {
      const row = document.createElement('div');
      row.className = 'slider-row';
      const label = document.createElement('span');
      label.className = 'slider-label';
      label.innerHTML = '';
      label.appendChild(document.createTextNode(def.label));
      const small = document.createElement('small');
      small.textContent = def.hint;
      label.appendChild(small);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = def.min; input.max = def.max; input.step = def.step;
      input.value = state.params[state.cycle][def.key];
      input.setAttribute('aria-label', def.label);
      const output = document.createElement('output');
      output.textContent = paramText(def, Number(input.value));
      input.addEventListener('input', () => {
        state.params[state.cycle][def.key] = Number(input.value);
        output.textContent = paramText(def, Number(input.value));
        update();
      });
      row.append(label, input, output);
      wrap.appendChild(row);
    }
  }

  function buildPresets() {
    const row = $('preset-row');
    row.innerHTML = '';
    for (const preset of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        state.cycle = preset.cycle;
        Object.assign(state.params[preset.cycle], preset.params);
        $('cycle-select').value = preset.cycle;
        buildSliders();
        update();
      });
      row.appendChild(btn);
    }
  }

  function baseParams() {
    return {
      n: Number($('n-input').value) || 1,
      P1: C.units.kPaToPa(Number($('p1-input').value) || 101.3),
      T1: Number($('t1-input').value) || 300,
      gamma: C.GASES[state.gas].gamma,
    };
  }
  function limits() {
    return {
      maxTempK: Number($('tlimit-input').value) || Infinity,
      maxPressurePa: (Number($('plimit-input').value) || Infinity) * 1e6,
    };
  }

  // ---------- render hasil ----------
  function update() {
    const errBox = $('cycle-error');
    let cycle;
    try {
      cycle = C.computeCycle(state.cycle,
        Object.assign({}, baseParams(), state.params[state.cycle]));
    } catch (err) {
      errBox.hidden = false;
      errBox.textContent = '⚠ ' + err.message;
      state.result = null;
      return;
    }
    errBox.hidden = true;
    state.result = cycle;
    state.curves = cycle.processes.map((p) => C.processCurve(p, cycle.gamma, 60));
    if (state.phase >= cycle.processes.length) state.phase = 0;
    $('hero-eff').textContent = pct(cycle.efficiency);
    renderStats(cycle);
    renderTables(cycle);
    renderInsights(cycle);
    renderSweep(cycle);
    renderCompare();
    renderProcessExplorer();
    drawPV();
    drawPiston();
  }

  function statCard(value, label, warn) {
    const div = document.createElement('div');
    div.className = 'stat' + (warn ? ' warn' : '');
    const b = document.createElement('b');
    b.textContent = value;
    const span = document.createElement('span');
    span.textContent = label;
    div.append(b, span);
    return div;
  }

  function renderStats(cycle) {
    const lim = limits();
    const grid = $('stat-grid');
    grid.innerHTML = '';
    const qIn = cycle.QinExternal !== undefined ? cycle.QinExternal : cycle.Qin;
    grid.append(
      statCard(pct(cycle.efficiency), 'efisiensi termal η'),
      statCard(pct(cycle.carnotEfficiency), 'batas Carnot (Tmin–Tmaks)'),
      statCard(kj(cycle.Wnet), 'kerja bersih / siklus'),
      statCard(kj(qIn), 'kalor masuk / siklus'),
      statCard(kj(qIn - cycle.Wnet), 'kalor terbuang / siklus'),
      statCard(nf.format(cycle.mep / 1000) + ' kPa', 'tekanan efektif rata-rata (MEP)'),
      statCard(nf0.format(cycle.Tmax) + ' K', 'suhu puncak', cycle.Tmax > lim.maxTempK),
      statCard(nf.format(cycle.Pmax / 1e6) + ' MPa', 'tekanan puncak', cycle.Pmax > lim.maxPressurePa),
    );
    if (cycle.backWorkRatio !== undefined) {
      grid.append(statCard(pct(cycle.backWorkRatio), 'back-work ratio kompresor/turbin'));
    }
    if (cycle.qRegenerated !== undefined) {
      grid.append(statCard(kj(cycle.qRegenerated), 'kalor didaur ulang regenerator'));
    }
  }

  function renderTables(cycle) {
    const stBody = $('state-table').querySelector('tbody');
    stBody.innerHTML = '';
    cycle.states.forEach((s, i) => {
      const tr = document.createElement('tr');
      const cells = [
        String(i + 1),
        nf.format(s.P / 1000),
        nf.format(s.V * 1000),
        nf0.format(s.T),
        nf.format(C.exergy(s, cycle.gamma) / 1000),
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      stBody.appendChild(tr);
    });

    const prBody = $('process-table').querySelector('tbody');
    prBody.innerHTML = '';
    for (const p of cycle.processes) {
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      name.textContent = p.name;
      tr.appendChild(name);
      for (const value of [p.W, p.Q, p.dU]) {
        const td = document.createElement('td');
        td.textContent = nf.format(value / 1000);
        td.className = value > 1 ? 'pos' : value < -1 ? 'neg' : '';
        tr.appendChild(td);
      }
      const ds = document.createElement('td');
      ds.textContent = nf.format(p.dS);
      tr.appendChild(ds);
      prBody.appendChild(tr);
    }
  }

  function renderInsights(cycle) {
    const ul = $('insights');
    ul.innerHTML = '';
    for (const text of C.insights(cycle, limits())) {
      const li = document.createElement('li');
      li.textContent = text;
      ul.appendChild(li);
    }
  }

  // ---------- diagram P–V ----------
  function pvScales(canvas, cycle) {
    const pad = { l: 64, r: 18, t: 18, b: 46 };
    const w = canvas.width - pad.l - pad.r;
    const h = canvas.height - pad.t - pad.b;
    const vMax = cycle.Vmax * 1.08;
    const pMax = cycle.Pmax * 1.12;
    return {
      pad, w, h,
      x: (V) => pad.l + (V / vMax) * w,
      y: (P) => pad.t + h - (P / pMax) * h,
      vMax, pMax,
    };
  }

  function currentPoint() {
    const cycle = state.result;
    if (!cycle) return null;
    const idx = Math.min(Math.floor(state.phase), cycle.processes.length - 1);
    const frac = state.phase - idx;
    const curve = state.curves[idx];
    const pos = frac * (curve.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, curve.length - 1);
    const t = pos - i0;
    const a = curve[i0];
    const b = curve[i1];
    return {
      processIndex: idx,
      V: a.V + (b.V - a.V) * t,
      P: a.P + (b.P - a.P) * t,
      T: a.T + (b.T - a.T) * t,
    };
  }

  function drawPV() {
    const canvas = $('pv-canvas');
    const ctx = canvas.getContext('2d');
    const cycle = state.result;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!cycle) return;
    const sc = pvScales(canvas, cycle);

    // grid + sumbu
    ctx.strokeStyle = 'rgba(196,171,141,.18)';
    ctx.fillStyle = '#c4ab8d';
    ctx.font = '12px system-ui, sans-serif';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const P = (sc.pMax / 4) * i;
      const y = sc.y(P);
      ctx.beginPath(); ctx.moveTo(sc.pad.l, y); ctx.lineTo(canvas.width - sc.pad.r, y); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(nf0.format(P / 1000), sc.pad.l - 8, y + 4);
      const V = (sc.vMax / 4) * i;
      const x = sc.x(V);
      ctx.beginPath(); ctx.moveTo(x, sc.pad.t); ctx.lineTo(x, canvas.height - sc.pad.b); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(nf.format(V * 1000), x, canvas.height - sc.pad.b + 18);
    }
    ctx.textAlign = 'center';
    ctx.fillText('Volume V (liter)', sc.pad.l + sc.w / 2, canvas.height - 8);
    ctx.save();
    ctx.translate(16, sc.pad.t + sc.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Tekanan P (kPa)', 0, 0);
    ctx.restore();

    // luas siklus (kerja bersih) — isi poligon kurva
    ctx.beginPath();
    state.curves.forEach((curve) => {
      curve.forEach((pt, i) => {
        const x = sc.x(pt.V);
        const y = sc.y(pt.P);
        if (i === 0 && curve === state.curves[0]) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,138,61,.13)';
    ctx.fill();

    // kurva per proses
    state.curves.forEach((curve, idx) => {
      ctx.beginPath();
      curve.forEach((pt, i) => {
        const x = sc.x(pt.V);
        const y = sc.y(pt.P);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = PROCESS_COLORS[idx % PROCESS_COLORS.length];
      ctx.lineWidth = idx === Math.floor(state.phase) ? 3.5 : 2;
      ctx.stroke();
      // panah arah di tengah kurva
      const mid = curve[Math.floor(curve.length / 2)];
      const next = curve[Math.floor(curve.length / 2) + 2];
      const ang = Math.atan2(sc.y(next.P) - sc.y(mid.P), sc.x(next.V) - sc.x(mid.V));
      ctx.save();
      ctx.translate(sc.x(mid.V), sc.y(mid.P));
      ctx.rotate(ang);
      ctx.fillStyle = PROCESS_COLORS[idx % PROCESS_COLORS.length];
      ctx.beginPath();
      ctx.moveTo(7, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-5, 4.5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    });

    // titik keadaan bernomor
    cycle.states.forEach((s, i) => {
      ctx.beginPath();
      ctx.arc(sc.x(s.V), sc.y(s.P), 11, 0, Math.PI * 2);
      ctx.fillStyle = '#201914';
      ctx.fill();
      ctx.strokeStyle = '#ffc24d';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#f5ead9';
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(String(i + 1), sc.x(s.V), sc.y(s.P) + 4);
      ctx.font = '12px system-ui, sans-serif';
    });

    // penanda animasi
    const pt = currentPoint();
    if (pt) {
      ctx.beginPath();
      ctx.arc(sc.x(pt.V), sc.y(pt.P), 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#ff8a3d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // ---------- piston ----------
  function tempColor(T, Tmin, Tmax) {
    const f = Math.max(0, Math.min(1, (T - Tmin) / Math.max(1, Tmax - Tmin)));
    const hue = 210 - 210 * f; // biru dingin → merah panas
    return 'hsl(' + hue + ', 85%, ' + (45 + 12 * f) + '%)';
  }

  function drawPiston() {
    const canvas = $('piston-canvas');
    const ctx = canvas.getContext('2d');
    const cycle = state.result;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!cycle) return;
    const pt = currentPoint();
    if (!pt) return;
    const proc = cycle.processes[pt.processIndex];

    const cylX = 45;
    const cylW = 130;
    const topY = 40;
    const bottomY = 360;
    // posisi piston: Vmin di atas (gas terkompresi), Vmax di bawah
    const vFrac = (pt.V - cycle.Vmin) / Math.max(1e-12, cycle.Vmax - cycle.Vmin);
    const pistonY = topY + 36 + vFrac * (bottomY - topY - 70);

    // gas
    ctx.fillStyle = tempColor(pt.T, cycle.Tmin, cycle.Tmax);
    ctx.globalAlpha = 0.85;
    ctx.fillRect(cylX + 3, topY + 3, cylW - 6, pistonY - topY - 3);
    ctx.globalAlpha = 1;
    // molekul acak semu (deterministik per frame kasar)
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    const speed = Math.sqrt(pt.T / 300);
    for (let i = 0; i < 26; i++) {
      const seed = i * 137.5;
      const mx = cylX + 10 + ((seed * 7 + performance.now() * 0.02 * speed * (1 + (i % 5))) % (cylW - 20));
      const gasH = Math.max(12, pistonY - topY - 12);
      const my = topY + 8 + ((seed * 3 + performance.now() * 0.015 * speed * (1 + (i % 3))) % gasH);
      ctx.beginPath();
      ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // dinding silinder
    ctx.strokeStyle = '#c4ab8d';
    ctx.lineWidth = 4;
    ctx.strokeRect(cylX, topY, cylW, bottomY - topY);
    // piston + batang
    ctx.fillStyle = '#8a6a4a';
    ctx.fillRect(cylX + 2, pistonY, cylW - 4, 20);
    ctx.fillStyle = '#6b5138';
    ctx.fillRect(cylX + cylW / 2 - 7, pistonY + 20, 14, bottomY - pistonY - 6);
    // api saat kalor masuk, keping es saat kalor buang
    ctx.font = '26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (proc.Q > 1) ctx.fillText('🔥', cylX + cylW / 2, topY - 10);
    else if (proc.Q < -1) ctx.fillText('❄️', cylX + cylW / 2, topY - 10);

    $('phase-label').textContent = proc.name;
    $('phase-readout').textContent =
      'P ' + nf.format(pt.P / 1000) + ' kPa · V ' + nf.format(pt.V * 1000) +
      ' L · T ' + nf0.format(pt.T) + ' K';
  }

  function animate(ts) {
    if (state.lastTs === null) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    if (state.playing && state.result) {
      const speed = Number($('speed-input').value) || 1;
      state.phase = (state.phase + dt * 0.55 * speed) % state.result.processes.length;
      drawPV();
      drawPiston();
    }
    requestAnimationFrame(animate);
  }

  // ---------- sweep ----------
  function renderSweep(cycle) {
    const canvas = $('sweep-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const def = PARAM_DEFS[state.cycle][0];
    const values = [];
    for (let i = 0; i <= 40; i++) values.push(def.min + ((def.max - def.min) * i) / 40);
    const points = C.sweepCycle(state.cycle,
      Object.assign({}, baseParams(), state.params[state.cycle]), def.key, values);
    const lim = limits();
    const pad = { l: 56, r: 16, t: 16, b: 40 };
    const w = canvas.width - pad.l - pad.r;
    const h = canvas.height - pad.t - pad.b;
    const okPoints = points.filter((p) => p.ok);
    if (!okPoints.length) return;
    const effMax = Math.max(...okPoints.map((p) => Math.max(p.efficiency, p.carnotEfficiency))) * 1.08;
    const x = (v) => pad.l + ((v - def.min) / (def.max - def.min)) * w;
    const y = (e) => pad.t + h - (e / effMax) * h;

    ctx.strokeStyle = 'rgba(196,171,141,.18)';
    ctx.fillStyle = '#c4ab8d';
    ctx.font = '12px system-ui, sans-serif';
    for (let i = 0; i <= 4; i++) {
      const e = (effMax / 4) * i;
      ctx.beginPath(); ctx.moveTo(pad.l, y(e)); ctx.lineTo(canvas.width - pad.r, y(e)); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(pct(e), pad.l - 8, y(e) + 4);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const v = def.min + ((def.max - def.min) / 4) * i;
      ctx.fillText(paramText(def, v), x(v), canvas.height - pad.b + 18);
    }
    ctx.fillText(def.label + ' →', pad.l + w / 2, canvas.height - 6);

    // garis Carnot
    ctx.beginPath();
    okPoints.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(p.value), y(p.carnotEfficiency));
      else ctx.lineTo(x(p.value), y(p.carnotEfficiency));
    });
    ctx.strokeStyle = 'rgba(77,195,255,.7)';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4dc3ff';
    ctx.textAlign = 'left';
    ctx.fillText('batas Carnot', pad.l + 8, y(okPoints[okPoints.length - 1].carnotEfficiency) - 6);

    // garis efisiensi + titik pelanggaran batas
    ctx.beginPath();
    okPoints.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(p.value), y(p.efficiency));
      else ctx.lineTo(x(p.value), y(p.efficiency));
    });
    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    let bestFeasible = null;
    for (const p of okPoints) {
      const violates = p.Tmax > lim.maxTempK || p.Pmax > lim.maxPressurePa;
      if (!violates && (!bestFeasible || p.efficiency > bestFeasible.efficiency)) bestFeasible = p;
      if (violates) {
        ctx.beginPath();
        ctx.arc(x(p.value), y(p.efficiency), 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#ff6b6b';
        ctx.fill();
      }
    }
    // penanda nilai sekarang
    const current = state.params[state.cycle][def.key];
    ctx.beginPath();
    ctx.arc(x(current), y(cycle.efficiency), 6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    $('sweep-note').textContent = bestFeasible
      ? 'Efisiensi layak tertinggi dalam rentang ini: ' + pct(bestFeasible.efficiency) +
        ' pada ' + def.label + ' = ' + paramText(def, bestFeasible.value) +
        ' (tanpa melewati batas material/tekananmu).'
      : 'Semua titik dalam rentang ini melewati batas material/tekananmu — longgarkan batasnya di pengaturan.';
  }

  // ---------- perbandingan ----------
  function renderCompare() {
    const entries = Object.keys(C.CYCLE_DEFS).map((name) => ({
      name,
      params: Object.assign({}, baseParams(), COMPARE_PARAMS[name]),
    }));
    const results = C.compareCycles(entries);
    const body = $('compare-table').querySelector('tbody');
    body.innerHTML = '';
    for (const res of results) {
      const tr = document.createElement('tr');
      if (res.name === state.cycle) tr.className = 'active';
      tr.title = 'Klik untuk memuat ' + res.label;
      const cells = res.ok
        ? [res.label, pct(res.cycle.efficiency), pct(res.cycle.carnotEfficiency),
           nf.format(res.cycle.Wnet / 1000), nf.format(res.cycle.mep / 1000),
           nf0.format(res.cycle.Tmax), nf.format(res.cycle.Pmax / 1e6)]
        : [res.label, '⚠ ' + res.error, '', '', '', '', ''];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      tr.addEventListener('click', () => {
        state.cycle = res.name;
        Object.assign(state.params[res.name], COMPARE_PARAMS[res.name]);
        $('cycle-select').value = res.name;
        buildSliders();
        update();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      body.appendChild(tr);
    }
  }

  // ---------- eksplorasi proses ----------
  function buildProcessExplorer() {
    const sel = $('proc-type');
    sel.innerHTML = '';
    for (const type of C.PROCESS_TYPES) {
      const opt = document.createElement('option');
      opt.value = type;
      opt.textContent = C.PROCESS_LABELS[type];
      sel.appendChild(opt);
    }
    sel.value = 'adiabatic';
    const syncVisibility = () => {
      $('proc-k-wrap').hidden = sel.value !== 'polytropic';
      const iso = sel.value === 'isochoric';
      $('proc-tratio-wrap').hidden = !iso;
      $('proc-ratio').closest('label').hidden = iso;
    };
    sel.addEventListener('change', () => { syncVisibility(); renderProcessExplorer(); });
    for (const id of ['proc-k', 'proc-ratio', 'proc-tratio']) {
      $(id).addEventListener('input', renderProcessExplorer);
    }
    syncVisibility();
  }

  function renderProcessExplorer() {
    const wrap = $('proc-result');
    if (!wrap) return;
    const type = $('proc-type').value;
    const base = baseParams();
    const s1 = C.makeState({ n: base.n, P: base.P1, T: base.T1 });
    let proc;
    try {
      const target = type === 'isochoric'
        ? { T2: s1.T * (Number($('proc-tratio').value) || 2) }
        : { V2: s1.V * (Number($('proc-ratio').value) || 0.2) };
      proc = C.process(type, s1, target,
        { gamma: base.gamma, k: Number($('proc-k').value) || 1.2 });
    } catch (err) {
      wrap.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'error';
      p.textContent = '⚠ ' + err.message;
      wrap.appendChild(p);
      return;
    }
    wrap.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'stat-grid';
    grid.append(
      statCard(nf.format(proc.s2.P / 1000) + ' kPa', 'P₂ akhir'),
      statCard(nf.format(proc.s2.V * 1000) + ' L', 'V₂ akhir'),
      statCard(nf0.format(proc.s2.T) + ' K', 'T₂ akhir'),
      statCard(kj(proc.W), 'kerja oleh gas W'),
      statCard(kj(proc.Q), 'kalor masuk Q'),
      statCard(kj(proc.dU), 'ΔU (cek: Q − W)'),
      statCard(nf.format(proc.dS) + ' J/K', 'ΔS entropi'),
    );
    wrap.appendChild(grid);
    const note = document.createElement('p');
    note.className = 'muted small';
    note.textContent = proc.type === 'adiabatic'
      ? 'Adiabatik reversibel: Q = 0 dan ΔS = 0 — suhu berubah murni karena kerja kompresi/ekspansi.'
      : 'Hukum pertama terpenuhi persis: ΔU = Q − W = ' + kj(proc.Q - proc.W) + '.';
    wrap.appendChild(note);
  }

  // ---------- eksperimen tersimpan ----------
  const STORAGE_KEY = 'termoku.experiments.v1';
  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }
  function storeSaved(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }
  function currentConfig() {
    return {
      cycle: state.cycle,
      gas: state.gas,
      params: Object.assign({}, state.params[state.cycle]),
      base: {
        p1kPa: Number($('p1-input').value),
        t1: Number($('t1-input').value),
        n: Number($('n-input').value),
      },
    };
  }
  function applyConfig(config) {
    if (!config || !C.CYCLE_DEFS[config.cycle]) throw new Error('Konfigurasi tidak dikenal');
    state.cycle = config.cycle;
    if (C.GASES[config.gas]) state.gas = config.gas;
    Object.assign(state.params[config.cycle], config.params || {});
    if (config.base) {
      if (config.base.p1kPa) $('p1-input').value = config.base.p1kPa;
      if (config.base.t1) $('t1-input').value = config.base.t1;
      if (config.base.n) $('n-input').value = config.base.n;
    }
    $('cycle-select').value = state.cycle;
    $('gas-select').value = state.gas;
    buildSliders();
    update();
  }

  function renderSaved() {
    const query = ($('save-search').value || '').toLowerCase();
    const list = loadSaved().filter((item) =>
      !query || item.name.toLowerCase().includes(query) ||
      item.config.cycle.includes(query));
    const ul = $('saved-list');
    ul.innerHTML = '';
    $('saved-empty').hidden = list.length > 0;
    $('saved-empty').textContent = query
      ? 'Tidak ada eksperimen yang cocok dengan pencarian.'
      : 'Belum ada eksperimen tersimpan — atur parameter lalu simpan.';
    for (const item of list) {
      const li = document.createElement('li');
      const left = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.name;
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = C.CYCLE_DEFS[item.config.cycle].label + ' · ' +
        new Date(item.createdAt).toLocaleString('id-ID') +
        (item.efficiency !== undefined ? ' · η ' + pct(item.efficiency) : '');
      left.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'actions';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.textContent = 'Muat';
      loadBtn.addEventListener('click', () => {
        try { applyConfig(item.config); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        catch (err) { alert(err.message); }
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.textContent = 'Hapus';
      delBtn.addEventListener('click', () => {
        storeSaved(loadSaved().filter((x) => x.id !== item.id));
        renderSaved();
      });
      actions.append(loadBtn, delBtn);
      li.append(left, actions);
      ul.appendChild(li);
    }
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function buildSavedControls() {
    $('save-btn').addEventListener('click', () => {
      const nameInput = $('save-name');
      const name = nameInput.value.trim() ||
        C.CYCLE_DEFS[state.cycle].label + ' ' + new Date().toLocaleTimeString('id-ID');
      const list = loadSaved();
      list.unshift({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        name,
        createdAt: new Date().toISOString(),
        config: currentConfig(),
        efficiency: state.result ? state.result.efficiency : undefined,
      });
      storeSaved(list);
      nameInput.value = '';
      renderSaved();
    });
    $('save-search').addEventListener('input', renderSaved);
    $('export-json-btn').addEventListener('click', () => {
      download('termoku-eksperimen.json',
        JSON.stringify(loadSaved(), null, 2), 'application/json');
    });
    $('export-csv-btn').addEventListener('click', () => {
      const cycle = state.result;
      if (!cycle) return;
      const lines = ['bagian,nama,P_kPa,V_L,T_K,W_kJ,Q_kJ,dU_kJ,dS_J_per_K'];
      cycle.states.forEach((s, i) => {
        lines.push(['keadaan', i + 1, (s.P / 1000).toFixed(3),
          (s.V * 1000).toFixed(4), s.T.toFixed(2), '', '', '', ''].join(','));
      });
      for (const p of cycle.processes) {
        lines.push(['proses', '"' + p.name.replace(/"/g, '""') + '"', '', '', '',
          (p.W / 1000).toFixed(4), (p.Q / 1000).toFixed(4),
          (p.dU / 1000).toFixed(4), p.dS.toFixed(4)].join(','));
      }
      lines.push(['ringkasan', 'efisiensi', '', '', '', cycle.efficiency.toFixed(6), '', '', ''].join(','));
      lines.push(['ringkasan', 'kerja_bersih_kJ', '', '', '', (cycle.Wnet / 1000).toFixed(4), '', '', ''].join(','));
      download('termoku-' + state.cycle + '.csv', lines.join('\n'), 'text/csv');
    });
    $('import-file').addEventListener('change', (event) => {
      const file = event.target.files[0];
      if (!file) return;
      file.text().then((text) => {
        const parsed = JSON.parse(text);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        const valid = items.filter((item) => item && item.config && C.CYCLE_DEFS[item.config.cycle]);
        if (!valid.length) throw new Error('Tidak ada eksperimen valid di file itu');
        const list = loadSaved();
        for (const item of valid) {
          list.unshift({
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
            name: item.name || 'Impor ' + C.CYCLE_DEFS[item.config.cycle].label,
            createdAt: item.createdAt || new Date().toISOString(),
            config: item.config,
            efficiency: item.efficiency,
          });
        }
        storeSaved(list);
        renderSaved();
      }).catch((err) => alert('Impor gagal: ' + err.message));
      event.target.value = '';
    });
  }

  // ---------- inisialisasi ----------
  buildCycleSelect();
  buildGasSelect();
  buildSliders();
  buildPresets();
  buildProcessExplorer();
  buildSavedControls();
  renderSaved();
  for (const id of ['p1-input', 't1-input', 'n-input', 'tlimit-input', 'plimit-input']) {
    $(id).addEventListener('input', update);
  }
  const playBtn = $('play-btn');
  const syncPlayBtn = () => { playBtn.textContent = state.playing ? '⏸ Jeda' : '▶ Putar'; };
  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    syncPlayBtn();
    if (!state.playing) { drawPV(); drawPiston(); }
  });
  syncPlayBtn();
  update();
  requestAnimationFrame(animate);
})();
