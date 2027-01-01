/* FluidaKu — lapisan UI. Semua fisika di js/core.js (teruji unit test). */
(function () {
  'use strict';
  const C = window.FluidaCore;
  const $ = (id) => document.getElementById(id);
  const fmt = C.fmt;
  const num = (id, fallback = 0) => {
    const v = parseFloat($(id).value);
    return isFinite(v) ? v : fallback;
  };

  /* ---------- isi dropdown & fitting ---------- */
  $('fluid').innerHTML = C.FLUIDS.map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
  $('material').innerHTML = C.MATERIALS.map((m) =>
    `<option value="${m.id}">${m.name} (ε=${String(m.epsMm).replace('.', ',')} mm)</option>`).join('');
  $('material').value = 'commercial-steel';
  $('chN').innerHTML = C.MANNING_N.map((m) =>
    `<option value="${m.n}">${m.name} (n=${String(m.n).replace('.', ',')})</option>`).join('');
  $('chN').value = '0.022';
  $('fittingList').innerHTML = C.FITTINGS.map((f) => `
    <div class="fitting-row">
      <span>${f.name} <span class="k">K=${String(f.k).replace('.', ',')}</span></span>
      <input type="number" min="0" step="1" value="0" data-fitting="${f.id}" aria-label="Jumlah ${f.name}">
    </div>`).join('');
  const setFitting = (id, qty) => {
    const el = document.querySelector(`[data-fitting="${id}"]`);
    if (el) el.value = qty;
  };
  setFitting('entrance-sharp', 1); setFitting('exit', 1);
  setFitting('elbow90-threaded', 4); setFitting('gate-open', 1);

  const PIPE_PRESETS = [
    { name: '🚰 Keran rumah ½″', q: 0.25, d: 15, L: 25, mat: 'pvc', dz: 3 },
    { name: '🏠 Ke tandon lantai 3', q: 0.8, d: 25, L: 40, mat: 'pvc', dz: 9 },
    { name: '🏭 Pipa proses baja 4″', q: 10, d: 100, L: 100, mat: 'commercial-steel', dz: 8 },
    { name: '🛢️ Oli kental (laminar)', q: 0.5, d: 50, L: 30, mat: 'commercial-steel', dz: 0, fluid: 'oil-light' },
    { name: '🌬️ Duct udara', q: 120, d: 300, L: 20, mat: 'galvanized', dz: 0, fluid: 'air' },
  ];
  $('pipePresets').innerHTML = PIPE_PRESETS.map((p, i) =>
    `<button type="button" data-preset="${i}">${p.name}</button>`).join('');
  $('pipePresets').addEventListener('click', (e) => {
    const i = e.target.dataset && e.target.dataset.preset;
    if (i === undefined) return;
    const p = PIPE_PRESETS[Number(i)];
    $('fluid').value = p.fluid || 'water';
    $('flowLps').value = p.q; $('diameterMm').value = p.d;
    $('lengthM').value = p.L; $('material').value = p.mat; $('dzM').value = p.dz;
    render();
  });

  const BALL_PRESETS = [
    { name: 'Baja', rho: 7800 }, { name: 'Kaca', rho: 2500 },
    { name: 'Pasir kuarsa', rho: 2650 }, { name: 'Kayu', rho: 600 },
    { name: 'Tetes hujan ≈ air', rho: 1000 },
  ];
  $('ballPresets').innerHTML = BALL_PRESETS.map((p, i) =>
    `<button type="button" data-ball="${i}">${p.name}</button>`).join('');
  $('ballPresets').addEventListener('click', (e) => {
    const i = e.target.dataset && e.target.dataset.ball;
    if (i === undefined) return;
    $('ballRho').value = BALL_PRESETS[Number(i)].rho;
    render();
  });

  /* ---------- baca keadaan ---------- */
  function readState() {
    const fluidId = $('fluid').value;
    const temp = num('temp', 20);
    const props = C.fluidProps(fluidId, temp);
    const material = C.MATERIALS.find((m) => m.id === $('material').value) || C.MATERIALS[0];
    const fittings = C.FITTINGS.map((f) => {
      const el = document.querySelector(`[data-fitting="${f.id}"]`);
      return { id: f.id, name: f.name, k: f.k, qty: el ? Math.max(0, parseInt(el.value, 10) || 0) : 0 };
    }).filter((f) => f.qty > 0);
    return {
      fluidId, temp, props, material, fittings,
      q: num('flowLps') / 1000,           // m3/s
      d: num('diameterMm') / 1000,        // m
      length: num('lengthM'),
      dz: num('dzM'),
    };
  }
  const pipeArgs = (s) => ({
    q: s.q, d: s.d, length: s.length, epsMm: s.material.epsMm,
    rho: s.props.rho, mu: s.props.mu, fittings: s.fittings, dz: s.dz,
  });

  const stat = (label, value, unit, highlight) =>
    `<div class="stat${highlight ? ' highlight' : ''}"><div class="label">${label}</div>` +
    `<div class="value">${value} <span class="unit">${unit}</span></div></div>`;
  const warn = (html, cls = '') => `<div class="warning ${cls}">${html}</div>`;

  /* ---------- animasi pipa ---------- */
  const pipeCtx = $('pipeCanvas').getContext('2d');
  let particles = [];
  let lastPipe = null;
  function drawPipe(t) {
    const cv = $('pipeCanvas'), ctx = pipeCtx;
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    if (!lastPipe) { requestAnimationFrame(drawPipe); return; }
    const { result, state } = lastPipe;
    const pipeY = 70, pipeH = Math.max(26, Math.min(110, state.d * 700));
    // dinding pipa
    ctx.fillStyle = '#16405c';
    ctx.fillRect(30, pipeY - 8, W - 60, 8);
    ctx.fillRect(30, pipeY + pipeH, W - 60, 8);
    // fluida: warna menurut rezim
    const grad = ctx.createLinearGradient(0, pipeY, 0, pipeY + pipeH);
    if (result.regime === 'laminar') { grad.addColorStop(0, '#155e75'); grad.addColorStop(.5, '#22d3ee'); grad.addColorStop(1, '#155e75'); }
    else if (result.regime === 'transisi') { grad.addColorStop(0, '#713f12'); grad.addColorStop(.5, '#facc15'); grad.addColorStop(1, '#713f12'); }
    else { grad.addColorStop(0, '#0c4a6e'); grad.addColorStop(.5, '#38bdf8'); grad.addColorStop(1, '#0c4a6e'); }
    ctx.fillStyle = grad;
    ctx.fillRect(30, pipeY, W - 60, pipeH);
    // partikel: profil kecepatan parabolik bila laminar, rata bila turbulen
    if (particles.length === 0) {
      for (let i = 0; i < 90; i++) particles.push({ x: Math.random(), r: Math.random() * 2 - 1 });
    }
    const speed = Math.min(0.55, 0.05 + Math.abs(result.v) * 0.09);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const p of particles) {
      const profile = result.regime === 'laminar' ? Math.max(0, 1 - p.r * p.r)
        : 1 - 0.25 * Math.pow(Math.abs(p.r), 6);
      p.x += speed * profile * 0.016;
      if (p.x > 1) { p.x = 0; p.r = Math.random() * 2 - 1; }
      const jitter = result.regime === 'turbulen' ? Math.sin(t / 90 + p.x * 40) * 2.2 : 0;
      const y = pipeY + pipeH / 2 + p.r * (pipeH / 2 - 4) + jitter;
      ctx.beginPath(); ctx.arc(30 + p.x * (W - 60), y, 2.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#e8f4fb'; ctx.font = 'bold 15px system-ui';
    ctx.fillText(`v = ${fmt(result.v, 2)} m/s · Re = ${fmt(result.re, 0)} · ${result.regime}`, 30, 34);
    ctx.font = '13px system-ui'; ctx.fillStyle = '#9fc3d8';
    ctx.fillText(result.regime === 'laminar'
      ? 'Profil parabolik: tengah 2× kecepatan rata-rata, dinding diam (no-slip).'
      : result.regime === 'transisi'
        ? 'Zona transisi: aliran tak menentu, f diinterpolasi — hindari desain di sini.'
        : 'Profil turbulen hampir rata; partikel bergetar acak (eddy).', 30, pipeY + pipeH + 34);
    requestAnimationFrame(drawPipe);
  }
  requestAnimationFrame(drawPipe);

  /* ---------- grafik generik ---------- */
  function axes(ctx, W, H, pad, xLabel, yLabel) {
    ctx.strokeStyle = '#1d4258'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, H - pad.b); ctx.lineTo(W - pad.r, H - pad.b);
    ctx.stroke();
    ctx.fillStyle = '#9fc3d8'; ctx.font = '12px system-ui';
    ctx.fillText(xLabel, W / 2 - 40, H - 8);
    ctx.save(); ctx.translate(14, H / 2 + 40); ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0); ctx.restore();
  }

  function drawMoody(state, result) {
    const cv = $('moodyCanvas'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, pad = { l: 56, r: 16, t: 18, b: 42 };
    ctx.clearRect(0, 0, W, H);
    const reMin = 600, reMax = 1e8, fMin = 0.008, fMax = 0.12;
    const X = (re) => pad.l + (Math.log10(re) - Math.log10(reMin)) / (Math.log10(reMax) - Math.log10(reMin)) * (W - pad.l - pad.r);
    const Y = (f) => H - pad.b - (Math.log10(f) - Math.log10(fMin)) / (Math.log10(fMax) - Math.log10(fMin)) * (H - pad.t - pad.b);
    axes(ctx, W, H, pad, 'Re (log)', 'f Darcy (log)');
    ctx.font = '11px system-ui';
    for (let e = 3; e <= 8; e++) {
      const re = Math.pow(10, e);
      ctx.fillStyle = '#9fc3d8'; ctx.fillText(`10${'⁰¹²³⁴⁵⁶⁷⁸'[e]}`, X(re) - 8, H - pad.b + 16);
      ctx.strokeStyle = 'rgba(29,66,88,.5)';
      ctx.beginPath(); ctx.moveTo(X(re), pad.t); ctx.lineTo(X(re), H - pad.b); ctx.stroke();
    }
    [0.01, 0.02, 0.04, 0.08].forEach((f) => {
      ctx.fillStyle = '#9fc3d8'; ctx.fillText(String(f).replace('.', ','), 14, Y(f) + 4);
    });
    // zona transisi
    ctx.fillStyle = 'rgba(251,191,36,.08)';
    ctx.fillRect(X(2300), pad.t, X(4000) - X(2300), H - pad.t - pad.b);
    const curves = [0, 0.0001, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05];
    curves.forEach((rr, i) => {
      const mine = Math.abs(rr - result.relRough) === Math.min(...curves.map((c) => Math.abs(c - result.relRough)));
      ctx.strokeStyle = mine ? '#2dd4bf' : 'rgba(56,189,248,.45)';
      ctx.lineWidth = mine ? 2.4 : 1.2;
      ctx.beginPath();
      C.moodyCurve(rr, reMin, reMax, 110).forEach((p, j) => {
        const x = X(p.re), y = Y(Math.min(fMax, Math.max(fMin, p.f)));
        j === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
      if (i % 2 === 0 || mine) {
        ctx.fillStyle = mine ? '#2dd4bf' : '#7fb6d4'; ctx.font = '11px system-ui';
        ctx.fillText(rr === 0 ? 'halus' : `ε/D=${rr}`, W - pad.r - 62, Y(C.frictionFactor(reMax, rr)) - 4);
      }
    });
    // titik operasi
    if (result.re >= reMin && result.re <= reMax) {
      ctx.fillStyle = '#f87171';
      ctx.beginPath(); ctx.arc(X(result.re), Y(Math.min(fMax, result.f)), 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    $('moodyNote').textContent =
      `ε/D kamu = ${fmt(result.relRough, 5)} (garis teal terdekat). ` +
      (result.regime === 'laminar'
        ? 'Di laminar semua kurva menyatu di f = 64/Re — kekasaran tidak berpengaruh.'
        : 'Di kanan jauh kurva mendatar: zona kasar penuh, f hanya fungsi ε/D.');
  }

  function drawSweep(state) {
    const cv = $('sweepCanvas'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, pad = { l: 56, r: 16, t: 18, b: 42 };
    ctx.clearRect(0, 0, W, H);
    const diameters = [];
    for (let i = 0; i <= 40; i++) diameters.push(state.d * Math.pow(2.2, -1 + 2 * i / 40));
    const rows = C.sweepDiameter(pipeArgs(state), diameters);
    const yMax = Math.max(...rows.map((r) => r.frictionHead)) * 1.1 || 1;
    const X = (d) => pad.l + (Math.log(d) - Math.log(diameters[0])) /
      (Math.log(diameters[diameters.length - 1]) - Math.log(diameters[0])) * (W - pad.l - pad.r);
    const Y = (h) => H - pad.b - Math.log10(1 + h) / Math.log10(1 + yMax) * (H - pad.t - pad.b);
    axes(ctx, W, H, pad, 'Diameter pipa (mm, log)', 'Rugi head gesek (m)');
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.4; ctx.beginPath();
    rows.forEach((r, i) => { const x = X(r.d), y = Y(r.frictionHead); i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
    ctx.stroke();
    const cur = C.pipeFlow(pipeArgs(state));
    ctx.fillStyle = '#f87171';
    ctx.beginPath(); ctx.arc(X(state.d), Y(cur.frictionHead), 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#9fc3d8'; ctx.font = '11px system-ui';
    [0.5, 0.75, 1, 1.5, 2].forEach((k) => {
      ctx.fillText(fmt(state.d * 1000 * k, 0), X(state.d * k) - 10, H - pad.b + 16);
    });
    const tableRows = [0.6, 0.8, 1, 1.25, 1.6].map((k) => {
      const r = C.pipeFlow({ ...pipeArgs(state), d: state.d * k });
      return `<tr${k === 1 ? ' class="total"' : ''}><td>${fmt(state.d * 1000 * k, 0)} mm</td>` +
        `<td class="num">${fmt(r.v, 2)} m/s</td><td class="num">${fmt(r.frictionHead, 3)} m</td>` +
        `<td class="num">${fmt(r.powerLossW, 0)} W</td></tr>`;
    }).join('');
    $('sweepTable').innerHTML =
      `<tr><th>Diameter</th><th class="num">Kecepatan</th><th class="num">Rugi gesek</th><th class="num">Daya terbuang</th></tr>${tableRows}`;
  }

  function drawPump(state, op) {
    const cv = $('pumpCanvas'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, pad = { l: 56, r: 16, t: 18, b: 42 };
    ctx.clearRect(0, 0, W, H);
    const staticHead = num('staticHead'), H0 = num('pumpH0');
    const aSI = num('pumpA') * 1e6; // m/(L/s)^2 -> m/(m3/s)^2
    const qMax = Math.max(op.q * 1.7, Math.sqrt(Math.max(H0, 1) / Math.max(aSI, 1)) * 1.15, 1e-6);
    const hMax = Math.max(H0, staticHead) * 1.15 || 1;
    const X = (q) => pad.l + q / qMax * (W - pad.l - pad.r);
    const Y = (h) => H - pad.b - h / hMax * (H - pad.t - pad.b);
    axes(ctx, W, H, pad, 'Debit Q (L/s)', 'Head H (m)');
    ctx.fillStyle = '#9fc3d8'; ctx.font = '11px system-ui';
    for (let i = 0; i <= 4; i++) {
      ctx.fillText(fmt(qMax * 1000 * i / 4, 1), X(qMax * i / 4) - 8, H - pad.b + 16);
      ctx.fillText(fmt(hMax * i / 4, 0), 24, Y(hMax * i / 4) + 4);
    }
    // kurva sistem (dari pipa sungguhan)
    ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 2.4; ctx.beginPath();
    for (let i = 0; i <= 50; i++) {
      const q = qMax * i / 50;
      const h = staticHead + (q > 0 ? C.pipeFlow({ ...pipeArgs(state), q }).frictionHead : 0);
      i === 0 ? ctx.moveTo(X(q), Y(h)) : ctx.lineTo(X(q), Y(Math.min(h, hMax)));
    }
    ctx.stroke();
    // kurva pompa
    ctx.strokeStyle = '#38bdf8'; ctx.beginPath();
    for (let i = 0; i <= 50; i++) {
      const q = qMax * i / 50;
      const h = Math.max(0, H0 - aSI * q * q);
      i === 0 ? ctx.moveTo(X(q), Y(h)) : ctx.lineTo(X(q), Y(h));
    }
    ctx.stroke();
    ctx.font = 'bold 13px system-ui';
    ctx.fillStyle = '#38bdf8'; ctx.fillText('Kurva pompa', X(qMax * 0.62), Y(Math.max(0, H0 - aSI * Math.pow(qMax * 0.62, 2))) - 8);
    ctx.fillStyle = '#2dd4bf'; ctx.fillText('Kurva sistem', X(qMax * 0.66), Y(staticHead) + 22);
    if (!op.noFlow && op.q > 0) {
      ctx.fillStyle = '#f87171';
      ctx.beginPath(); ctx.arc(X(op.q), Y(op.head), 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#e8f4fb'; ctx.font = 'bold 13px system-ui';
      ctx.fillText(`Operasi: ${fmt(op.q * 1000, 2)} L/s @ ${fmt(op.head, 1)} m`, X(op.q) + 12, Y(op.head) - 10);
    }
  }

  function drawChannel(shape, b, y, m, result) {
    const cv = $('channelCanvas'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const topW = result.topWidth;
    const scale = Math.min((W - 120) / Math.max(topW, 0.1), (H - 130) / Math.max(y, 0.1));
    const cx = W / 2, baseY = H - 70;
    const bw = (shape === 'triangle' ? 0 : b) * scale;
    const tw = topW * scale, depth = y * scale;
    // tanah
    ctx.fillStyle = '#3f2d1d';
    ctx.fillRect(0, baseY, W, H - baseY);
    ctx.beginPath();
    ctx.moveTo(0, baseY); ctx.lineTo(cx - tw / 2 - 60, baseY);
    ctx.lineTo(cx - bw / 2, baseY); ctx.lineTo(cx + bw / 2, baseY);
    ctx.lineTo(cx + tw / 2 + 60, baseY); ctx.lineTo(W, baseY);
    ctx.lineTo(W, baseY - depth - 46); ctx.lineTo(cx + tw / 2 + 60, baseY - depth - 46);
    ctx.lineTo(cx + bw / 2, baseY); ctx.lineTo(cx - bw / 2, baseY);
    ctx.lineTo(cx - tw / 2 - 60, baseY - depth - 46); ctx.lineTo(0, baseY - depth - 46);
    ctx.closePath(); ctx.fillStyle = '#57402a'; ctx.fill();
    // air
    ctx.beginPath();
    ctx.moveTo(cx - bw / 2, baseY); ctx.lineTo(cx + bw / 2, baseY);
    ctx.lineTo(cx + tw / 2, baseY - depth); ctx.lineTo(cx - tw / 2, baseY - depth);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, baseY - depth, 0, baseY);
    grad.addColorStop(0, '#38bdf8'); grad.addColorStop(1, '#075985');
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - tw / 2, baseY - depth); ctx.lineTo(cx + tw / 2, baseY - depth); ctx.stroke();
    ctx.fillStyle = '#e8f4fb'; ctx.font = 'bold 14px system-ui';
    ctx.fillText(`y = ${fmt(y, 2)} m · lebar permukaan ${fmt(topW, 2)} m`, 24, 34);
    ctx.font = '13px system-ui'; ctx.fillStyle = '#9fc3d8';
    ctx.fillText(`A = ${fmt(result.A, 3)} m² · keliling basah ${fmt(result.P, 2)} m · R = ${fmt(result.R, 3)} m`, 24, 56);
  }

  /* ---------- render utama ---------- */
  let current = null;
  function render() {
    const s = readState();
    $('tempVal').textContent = `${fmt(s.temp, 0)}°C`;
    $('tempRow').style.display = s.fluidId === 'water' ? '' : 'none';
    $('effVal').textContent = `${fmt(num('efficiency'), 0)}%`;

    const errs = C.validatePipeInput({ q: s.q, d: s.d, length: s.length, epsMm: s.material.epsMm });
    if (errs.length || !(s.d > 0)) {
      $('pipeWarnings').innerHTML = errs.map((e) => warn(e, 'danger')).join('');
      return;
    }
    const r = C.pipeFlow(pipeArgs(s));
    lastPipe = { result: r, state: s };
    current = { state: s, result: r };

    $('heroStats').innerHTML =
      `<span class="chip">ρ <b>${fmt(s.props.rho, 1)} kg/m³</b></span>` +
      `<span class="chip">μ <b>${fmt(s.props.mu * 1000, 3)} mPa·s</b></span>` +
      `<span class="chip">Re <b>${fmt(r.re, 0)}</b> (${r.regime})</span>` +
      `<span class="chip">f <b>${fmt(r.f, 4)}</b></span>` +
      `<span class="chip">Rugi gesek <b>${fmt(r.frictionHead, 2)} m</b></span>`;

    const warnings = [];
    if (r.regime === 'transisi') warnings.push(warn('⚠️ Re di zona transisi (2.300–4.000): faktor gesek tak menentu di dunia nyata. Ubah diameter/debit agar keluar dari zona ini.'));
    if (s.fluidId === 'water' && r.v > 3) warnings.push(warn(`⚠️ Kecepatan ${fmt(r.v, 2)} m/s tergolong tinggi untuk air — risiko water hammer & erosi. Praktik umum 1–2 m/s; diameter untuk 1,5 m/s ≈ ${fmt(C.diameterForVelocity(s.q, 1.5) * 1000, 0)} mm.`));
    if (s.fluidId === 'water' && r.v < 0.3 && s.q > 0) warnings.push(warn('ℹ️ Kecepatan sangat rendah — pipa kebesaran untuk debit ini (biaya pipa naik, sedimen mudah mengendap).'));
    if (r.entranceLengthM > s.length && s.length > 0) warnings.push(warn(`ℹ️ Panjang masuk (entrance length) ≈ ${fmt(r.entranceLengthM, 1)} m melebihi panjang pipa — aliran belum berkembang penuh, hasil Colebrook adalah pendekatan.`));
    $('pipeWarnings').innerHTML = warnings.join('');

    $('pipeStats').innerHTML =
      stat('Kecepatan rata-rata', fmt(r.v, 3), 'm/s', true) +
      stat('Bilangan Reynolds', fmt(r.re, 0), r.regime) +
      stat('Faktor gesek f (Colebrook)', fmt(r.f, 5), '') +
      stat('ε/D kekasaran relatif', fmt(r.relRough, 5), '') +
      stat('Rugi head gesek', fmt(r.frictionHead, 3), 'm', true) +
      stat('Head total (+Δz)', fmt(r.totalHead, 3), 'm') +
      stat('Penurunan tekanan gesek', fmt(r.pressureDropPa / 1000, 2), 'kPa') +
      stat('Daya terbuang gesekan', fmt(r.powerLossW, 1), 'W') +
      stat('Tegangan geser dinding', fmt(r.wallShearPa, 2), 'Pa') +
      stat('Panjang masuk', fmt(r.entranceLengthM, 2), 'm');

    const fitRows = s.fittings.map((f) =>
      `<tr><td>${f.name} ×${f.qty}</td><td class="num">K=${fmt(f.k * f.qty, 2)}</td>` +
      `<td class="num">${fmt(f.k * f.qty * r.dynHead, 4)} m</td></tr>`).join('');
    $('headTable').innerHTML =
      `<tr><th>Komponen</th><th class="num">Koefisien</th><th class="num">Head</th></tr>` +
      `<tr><td>Gesekan dinding (f·L/D)</td><td class="num">${fmt(r.f * s.length / s.d, 2)}</td><td class="num">${fmt(r.majorHead, 4)} m</td></tr>` +
      fitRows +
      `<tr><td>Head kecepatan v²/2g</td><td class="num">—</td><td class="num">${fmt(r.dynHead, 4)} m</td></tr>` +
      `<tr class="total"><td>Total rugi gesek</td><td class="num">ΣK=${fmt(r.kTotal, 2)}</td><td class="num">${fmt(r.frictionHead, 4)} m</td></tr>` +
      `<tr><td>Beda elevasi Δz</td><td class="num">—</td><td class="num">${fmt(s.dz, 2)} m</td></tr>` +
      `<tr class="total"><td>Head yang harus disediakan</td><td class="num">—</td><td class="num">${fmt(r.totalHead, 3)} m</td></tr>`;

    $('pipeNote').textContent = r.fHaaland
      ? `Pembanding pendekatan: Haaland f=${fmt(r.fHaaland, 5)}, Swamee–Jain f=${fmt(r.fSwameeJain, 5)} — Colebrook iteratif di atas adalah acuannya.`
      : 'Di laminar f = 64/Re eksak; pendekatan Haaland/Swamee–Jain hanya untuk turbulen.';

    drawMoody(s, r);
    drawSweep(s);

    /* pompa */
    const op = C.pumpOperatingPoint({
      pipe: { d: s.d, length: s.length, epsMm: s.material.epsMm, mu: s.props.mu, fittings: s.fittings },
      staticHead: num('staticHead'), pumpH0: num('pumpH0'),
      pumpA: num('pumpA') * 1e6, efficiency: num('efficiency') / 100, rho: s.props.rho,
    });
    current.pump = op;
    const vapor = s.props.vaporPa !== null ? s.props.vaporPa : C.waterVaporPressure(20);
    const npsha = C.npshAvailable({
      vaporPa: vapor, rho: s.props.rho,
      suctionLift: num('suctionLift'), suctionLossHead: 0,
    });
    const risk = C.cavitationRisk(npsha, num('npshr'));
    $('pumpStats').innerHTML =
      stat('Debit operasi', fmt(op.q * 1000, 3), 'L/s', true) +
      stat('Head operasi', fmt(op.head, 2), 'm', true) +
      stat('Daya hidrolik', fmt(op.hydraulicW, 0), 'W') +
      stat('Daya poros (motor ≥)', fmt(op.shaftW, 0), 'W') +
      stat('NPSH tersedia', fmt(npsha, 2), 'm') +
      stat('Margin NPSH', fmt(npsha - num('npshr'), 2), 'm');
    $('pumpWarnings').innerHTML =
      (op.noFlow ? warn('⛔ H₀ pompa tidak melebihi head statis — pompa tidak akan mengalirkan apa pun (check valve menahan). Naikkan H₀ atau turunkan head statis.', 'danger') : '') +
      (risk === 'kavitasi'
        ? warn(`⛔ NPSH<sub>a</sub> (${fmt(npsha, 2)} m) &lt; NPSH<sub>r</sub> (${fmt(num('npshr'), 2)} m): kavitasi! Gelembung uap meledak di impeler — bunyi kerikil, getaran, impeler terkikis. Turunkan pompa / naikkan permukaan sumber / dinginkan fluida.`, 'danger')
        : risk === 'marginal'
          ? warn(`⚠️ Margin NPSH tipis (${fmt(npsha - num('npshr'), 2)} m). Praktik aman: margin ≥ 0,5–1 m di atas NPSH<sub>r</sub>.`)
          : warn(`✅ NPSH aman: margin ${fmt(npsha - num('npshr'), 2)} m di atas NPSH<sub>r</sub>.`, 'ok'));
    drawPump(s, op);

    /* saluran terbuka */
    const shape = $('chShape').value;
    const ch = {
      shape, b: num('chB'), y: Math.max(num('chY'), 0.001), sideSlope: num('chM'),
      n: parseFloat($('chN').value), slope: Math.max(num('chSlope'), 1e-9),
    };
    const chRes = C.manningFlow(ch);
    let chExtra = '';
    const qTarget = parseFloat($('chQTarget').value);
    if (isFinite(qTarget) && qTarget > 0) {
      const nd = C.normalDepth({ ...ch, qTarget });
      chExtra = stat('Kedalaman normal utk Q target', fmt(nd.y, 3), 'm', true) +
        stat('Fr pada kedalaman itu', fmt(nd.result.froude, 3), nd.result.flowRegime);
    }
    $('channelStats').innerHTML =
      stat('Debit Q', fmt(chRes.q, 3), 'm³/s', true) +
      stat('Kecepatan rata-rata', fmt(chRes.v, 3), 'm/s') +
      stat('Luas basah A', fmt(chRes.A, 3), 'm²') +
      stat('Jari-jari hidrolik R', fmt(chRes.R, 3), 'm') +
      stat('Bilangan Froude', fmt(chRes.froude, 3), chRes.flowRegime, true) +
      chExtra;
    $('channelWarnings').innerHTML =
      (chRes.flowRegime === 'superkritis'
        ? warn('⚠️ Aliran superkritis (Fr > 1): gelombang tidak bisa merambat ke hulu; rawan loncatan hidrolik (hydraulic jump) saat bertemu aliran subkritis.')
        : chRes.flowRegime === 'kritis'
          ? warn('⚠️ Mendekati kritis (Fr ≈ 1): permukaan tak stabil, hindari desain tepat di sini.')
          : warn('✅ Aliran subkritis (Fr < 1): tenang, dikendalikan hilir.', 'ok')) +
      (chRes.v > 3 ? warn(`⚠️ Kecepatan ${fmt(chRes.v, 2)} m/s tinggi untuk saluran tanah — risiko erosi; pertimbangkan pasangan beton/batu.`) : '');
    drawChannel(shape, ch.b, ch.y, ch.sideSlope, chRes);
    $('channelNote').textContent =
      `Rumus Manning: v = (1/n)·R^(2/3)·√S. Kedalaman kritis persegi untuk debit per lebar saat ini ≈ ` +
      `${shape === 'rectangle' && ch.b > 0 ? fmt(C.criticalDepthRect(chRes.q / ch.b), 3) + ' m' : '— (hanya persegi)'}.`;

    /* drag */
    const ballD = num('ballD') / 1000, ballRho = num('ballRho');
    if (ballD > 0) {
      const tv = C.terminalVelocity({ d: ballD, rhoParticle: ballRho, rho: s.props.rho, mu: s.props.mu });
      $('dragStats').innerHTML = tv.floats
        ? stat('Hasil', 'Mengapung', 'ρ bola ≤ ρ fluida', true)
        : stat('Kecepatan terminal', fmt(tv.v, 3), 'm/s', true) +
          stat('Re bola', fmt(tv.re, 0), '') +
          stat('Cd (Clift–Gauvin)', fmt(tv.cd, 3), '') +
          stat('Prediksi Stokes', fmt(tv.stokesV, 3), 'm/s');
      $('dragNote').textContent = tv.floats
        ? 'Densitas bola tidak melebihi fluida — gaya apung menang, bola naik/mengapung.'
        : (tv.re < 0.5
          ? 'Re < 0,5: rezim Stokes, rumus Stokes akurat.'
          : `Re jauh di atas 0,5 — rumus Stokes meleset ${fmt(tv.stokesV / tv.v, 1)}×; di sinilah Cd(Re) wajib dipakai.`);
    }

    /* hidrostatika + manometer */
    const gate = C.hydrostaticGate({
      rho: s.props.rho, depthCentroid: num('gateDepth'),
      width: num('gateW'), height: num('gateH'), angleDeg: num('gateAngle', 90),
    });
    $('gateStats').innerHTML =
      stat('Gaya hidrostatik total', fmt(gate.forceN / 1000, 2), 'kN', true) +
      stat('Setara beban', fmt(gate.forceN / C.G, 0), 'kg') +
      stat('Kedalaman pusat tekanan', fmt(gate.centerOfPressureDepth, 3), 'm');
    const mano = C.manometer({ rhoMano: 13550, rhoFluid: s.props.rho, h: num('manoH') / 1000 });
    $('manoStats').innerHTML =
      stat('Beda tekanan Δp', fmt(mano.dpPa / 1000, 2), 'kPa', true) +
      stat('Setara head fluida', fmt(mano.headM, 3), 'm');
  }

  /* ---------- eksperimen localStorage ---------- */
  const LS_KEY = 'fluidaku-experiments-v1';
  const loadExps = () => {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; }
  };
  const saveExps = (list) => localStorage.setItem(LS_KEY, JSON.stringify(list));

  function snapshot(name) {
    const s = current.state, r = current.result, op = current.pump;
    return {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name, savedAt: new Date().toISOString(),
      fluid: s.fluidId, tempC: s.temp, flowLps: s.q * 1000, diameterMm: s.d * 1000,
      lengthM: s.length, material: s.material.id, dzM: s.dz,
      fittings: s.fittings.map((f) => ({ id: f.id, qty: f.qty })),
      velocity: r.v, reynolds: r.re, regime: r.regime, frictionFactor: r.f,
      frictionHeadM: r.frictionHead, totalHeadM: r.totalHead,
      pumpFlowLps: op ? op.q * 1000 : null, pumpHeadM: op ? op.head : null,
      shaftPowerW: op ? op.shaftW : null,
    };
  }
  function renderExps() {
    const q = $('expSearch').value.trim().toLowerCase();
    const list = loadExps().filter((e) => !q || e.name.toLowerCase().includes(q));
    if (!list.length) {
      $('expList').innerHTML = '<div class="exp-empty">Belum ada eksperimen tersimpan. Atur pipa di atas, beri nama, lalu simpan.</div>';
      return;
    }
    $('expList').innerHTML = list.map((e) => `
      <div class="exp-item">
        <div class="meta">
          <div class="name">${e.name.replace(/</g, '&lt;')}</div>
          <div class="sub">${e.fluid} · Q=${fmt(e.flowLps, 2)} L/s · D=${fmt(e.diameterMm, 0)} mm · L=${fmt(e.lengthM, 0)} m ·
            v=${fmt(e.velocity, 2)} m/s · Re=${fmt(e.reynolds, 0)} (${e.regime}) ·
            rugi gesek ${fmt(e.frictionHeadM, 2)} m · pompa ${fmt(e.pumpFlowLps, 2)} L/s @ ${fmt(e.pumpHeadM, 1)} m</div>
        </div>
        <button type="button" data-load="${e.id}">Muat</button>
        <button type="button" data-del="${e.id}">Hapus</button>
      </div>`).join('');
  }
  $('expSave').addEventListener('click', () => {
    if (!current) return;
    const name = $('expName').value.trim() || `Eksperimen ${new Date().toLocaleString('id-ID')}`;
    const list = loadExps();
    list.unshift(snapshot(name));
    saveExps(list);
    $('expName').value = '';
    renderExps();
  });
  $('expSearch').addEventListener('input', renderExps);
  $('expList').addEventListener('click', (e) => {
    const loadId = e.target.dataset && e.target.dataset.load;
    const delId = e.target.dataset && e.target.dataset.del;
    if (delId) { saveExps(loadExps().filter((x) => x.id !== delId)); renderExps(); return; }
    if (!loadId) return;
    const exp = loadExps().find((x) => x.id === loadId);
    if (!exp) return;
    $('fluid').value = exp.fluid; $('temp').value = exp.tempC;
    $('flowLps').value = exp.flowLps; $('diameterMm').value = exp.diameterMm;
    $('lengthM').value = exp.lengthM; $('material').value = exp.material;
    $('dzM').value = exp.dzM;
    C.FITTINGS.forEach((f) => setFitting(f.id, 0));
    (exp.fittings || []).forEach((f) => setFitting(f.id, f.qty));
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  function download(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  $('expExportJson').addEventListener('click', () =>
    download('fluidaku-eksperimen.json', JSON.stringify(loadExps(), null, 2), 'application/json'));
  $('expExportCsv').addEventListener('click', () => {
    const list = loadExps();
    const cols = ['name', 'savedAt', 'fluid', 'flowLps', 'diameterMm', 'lengthM', 'material',
      'velocity', 'reynolds', 'regime', 'frictionFactor', 'frictionHeadM', 'totalHeadM',
      'pumpFlowLps', 'pumpHeadM', 'shaftPowerW'];
    const csv = [cols.join(',')].concat(list.map((e) =>
      cols.map((c) => `"${String(e[c] ?? '').replace(/"/g, '""')}"`).join(','))).join('\n');
    download('fluidaku-eksperimen.csv', csv, 'text/csv');
  });
  $('expImport').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const data = JSON.parse(text);
        if (!Array.isArray(data)) throw new Error('bukan array');
        const valid = data.filter((x) => x && typeof x.name === 'string' && isFinite(x.flowLps));
        const merged = valid.concat(loadExps());
        saveExps(merged);
        renderExps();
        alert(`Impor selesai: ${valid.length} eksperimen ditambahkan.`);
      } catch {
        alert('File tidak valid — pastikan JSON hasil ekspor FluidaKu.');
      }
      e.target.value = '';
    });
  });

  /* ---------- pasang listener ---------- */
  document.querySelectorAll('input, select').forEach((el) => {
    if (el.id === 'expName' || el.id === 'expSearch' || el.id === 'expImport') return;
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });
  render();
  renderExps();
})();
