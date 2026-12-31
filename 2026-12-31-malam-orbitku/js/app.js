'use strict';
/* OrbitKu — lapisan UI: canvas animasi, kontrol elemen, panel transfer,
   propelan, skenario localStorage, grafik pindai Δv, ekspor. */
const O = window.OrbitKu;
const $ = (id) => document.getElementById(id);
const LS_KEY = 'orbitku-skenario-v1';

const PRESETS = [
  { nama: 'ISS', alt: 408, e: 0.0005, omega: 0, inc: 51.6, target: 35786 },
  { nama: 'Starlink', alt: 550, e: 0.0002, omega: 0, inc: 53, target: 20200 },
  { nama: 'Sun-sync 800', alt: 800, e: 0.001, omega: 0, inc: 98.6, target: 35786 },
  { nama: 'GPS', alt: 20200, e: 0.005, omega: 0, inc: 55, target: 35786 },
  { nama: 'GEO', alt: 35786, e: 0.0002, omega: 0, inc: 0.05, target: 550 },
  { nama: 'Molniya', alt: 600, e: 0.72, omega: 270, inc: 63.4, target: 35786 },
  { nama: 'Transfer GTO', alt: 300, e: 0.726, omega: 0, inc: 7, target: 35786 },
];

const state = {
  bodyKey: 'bumi',
  altPeri: 408, e: 0.0005, omegaDeg: 0, incDeg: 51.6,
  targetAlt: 35786, showTransfer: true,
  playing: true, speed: 40, simTime: 0, lastTs: null,
  stars: Array.from({ length: 170 }, () => ({
    x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + 0.3, tw: Math.random() * Math.PI * 2,
  })),
};

const body = () => O.BODIES[state.bodyKey];
const elements = () => {
  const rp = body().radius + state.altPeri;
  const a = rp / (1 - state.e);
  return { a, e: state.e, omega: O.rad(state.omegaDeg), rp };
};
const fmt = (x, d = 2) => x.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

function buildBodySelect() {
  const sel = $('bodySelect');
  sel.innerHTML = Object.entries(O.BODIES)
    .map(([k, b]) => `<option value="${k}">${b.nama}</option>`).join('');
  sel.value = state.bodyKey;
  sel.addEventListener('change', () => { state.bodyKey = sel.value; state.simTime = 0; refresh(); });
}

function buildPresets() {
  const wrap = $('presets');
  wrap.innerHTML = '';
  PRESETS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = p.nama;
    btn.addEventListener('click', () => {
      Object.assign(state, { altPeri: p.alt, e: p.e, omegaDeg: p.omega, incDeg: p.inc, targetAlt: p.target, simTime: 0 });
      syncControls();
      wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      refresh();
    });
    wrap.appendChild(btn);
  });
}

function syncControls() {
  $('altRange').value = state.altPeri;
  $('eccRange').value = state.e;
  $('omegaRange').value = state.omegaDeg;
  $('incRange').value = state.incDeg;
  $('targetRange').value = state.targetAlt;
  $('showTransfer').checked = state.showTransfer;
}

function bindControls() {
  const on = (id, key, parse = Number) => $(id).addEventListener('input', (ev) => {
    state[key] = parse(ev.target.value);
    refresh();
  });
  on('altRange', 'altPeri'); on('eccRange', 'e'); on('omegaRange', 'omegaDeg');
  on('incRange', 'incDeg'); on('targetRange', 'targetAlt');
  $('showTransfer').addEventListener('change', (ev) => { state.showTransfer = ev.target.checked; refresh(); });
  $('speedRange').addEventListener('input', (ev) => {
    state.speed = Number(ev.target.value);
    $('speedLabel').textContent = `${state.speed}×`;
  });
  $('playBtn').addEventListener('click', () => {
    state.playing = !state.playing;
    $('playBtn').textContent = state.playing ? '⏸ Jeda' : '▶ Jalan';
  });
  ['ispInput', 'dryInput'].forEach((id) => $(id).addEventListener('input', refreshPanels));
}

function derived() {
  const b = body();
  const el = elements();
  const T = O.orbitalPeriod(el.a, b.mu);
  const peri = O.periapsis(el.a, el.e), apo = O.apoapsis(el.a, el.e);
  const sPeri = O.stateFromElements({ ...el, nu: 0 }, b.mu);
  const sApo = O.stateFromElements({ ...el, nu: Math.PI }, b.mu);
  const rTarget = b.radius + state.targetAlt;
  const hoh = O.hohmann(el.rp, rTarget, b.mu);
  const bi = rTarget > el.rp ? O.bielliptic(el.rp, rTarget, Math.max(rTarget * 2, el.rp * 4), b.mu) : null;
  const inc = O.rad(state.incDeg);
  const regresiDegHari = O.deg(O.nodalRegression(el.a, el.e, inc, b)) * 86400;
  const iSS = O.sunSyncInclination(el.a, el.e, b);
  const gerhana = O.eclipseFraction(el.a, b.radius, 0);
  const kelas = O.classifyOrbit(el.a, el.e, b);
  const masalah = O.validateOrbit(el.a, el.e, b);
  return { b, el, T, peri, apo, sPeri, sApo, rTarget, hoh, bi, regresiDegHari, iSS, gerhana, kelas, masalah };
}

function refreshPanels() {
  const d = derived();
  $('altOut').textContent = `${fmt(state.altPeri, 0)} km`;
  $('eccOut').textContent = state.e.toFixed(3);
  $('omegaOut').textContent = `${state.omegaDeg}°`;
  $('incOut').textContent = `${fmt(state.incDeg, 1)}°`;
  $('targetOut').textContent = `${fmt(state.targetAlt, 0)} km`;
  $('classInfo').innerHTML = `<b>${d.kelas.kelas}</b> — ${d.kelas.keterangan}`;

  const warn = $('orbitWarning');
  warn.hidden = d.masalah.length === 0;
  warn.textContent = d.masalah.length ? `⚠️ ${d.masalah.join(' ')}` : '';

  const stats = [
    ['Periode orbit', O.formatDuration(d.T), `${fmt(86400 / d.T, 2)} putaran/hari`],
    ['Sumbu semi-mayor a', `${fmt(d.el.a, 0)} km`, `e = ${state.e.toFixed(3)}`],
    ['Periapsis', `${fmt(d.peri - d.b.radius, 0)} km`, `${fmt(d.sPeri.speed)} km/s di titik tercepat`],
    ['Apoapsis', `${fmt(d.apo - d.b.radius, 0)} km`, `${fmt(d.sApo.speed)} km/s di titik terlambat`],
    ['Energi spesifik', `${fmt(O.specificEnergy(d.el.a, d.b.mu))} km²/s²`, 'negatif = terikat gravitasi'],
    ['Regresi node (J2)', `${fmt(d.regresiDegHari)}°/hari`, d.iSS ? `sun-sync di i = ${fmt(O.deg(d.iSS), 1)}°` : 'sun-sync tak tercapai di a ini'],
    ['Fraksi gerhana', `${fmt(d.gerhana * 100, 1)}%`, `≈ ${O.formatDuration(d.gerhana * d.T)} per orbit (β=0)`],
    ['Kecepatan lepas lokal', `${fmt(O.escapeSpeed(d.el.rp, d.b.mu))} km/s`, `lingkaran: ${fmt(O.circularSpeed(d.el.rp, d.b.mu))} km/s`],
  ];
  $('stats').innerHTML = stats.map(([k, v, s]) =>
    `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join('');

  const h = d.hoh;
  const faseDeg = O.deg(h.phaseRequired);
  const tunggu = O.waitForPhase(d.el.rp, d.rTarget, d.b.mu, 0, h.phaseRequired);
  const rows = [
    ['Arah transfer', h.direction === 'naik' ? 'Naik (prograde)' : h.direction === 'turun' ? 'Turun (retrograde)' : 'Sudah di target'],
    ['Δv bakar 1', `${fmt(h.dv1, 3)} km/s`],
    ['Δv bakar 2 (sirkularisasi)', `${fmt(h.dv2, 3)} km/s`],
    ['Δv total Hohmann', `${fmt(h.dvTotal, 3)} km/s`],
    ['Waktu transfer', O.formatDuration(h.transferTime)],
    ['Sudut fase target dibutuhkan', `${fmt(faseDeg, 1)}° di depan`],
    ['Tunggu jendela (fase awal 0°)', O.formatDuration(tunggu)],
    ['Periode sinodis', O.formatDuration(O.synodicPeriod(d.el.rp, d.rTarget, d.b.mu))],
  ];
  if (d.bi) rows.push(['Δv bi-eliptik (pembanding)', `${fmt(d.bi.dvTotal, 3)} km/s · ${O.formatDuration(d.bi.transferTime)}`]);
  const planeDv = O.planeChange(O.circularSpeed(d.el.rp, d.b.mu), O.rad(Math.abs(state.incDeg)));
  rows.push([`Plane change ${fmt(Math.abs(state.incDeg), 1)}° di orbit awal`, `${fmt(planeDv, 3)} km/s`]);
  $('transferInfo').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');

  const isp = Number($('ispInput').value) || 320;
  const dry = Number($('dryInput').value) || 1000;
  try {
    const p = O.propellantForDeltaV(isp, h.dvTotal, dry);
    $('propInfo').innerHTML = [
      ['Δv yang harus disediakan', `${fmt(h.dvTotal, 3)} km/s`],
      ['Rasio massa (basah/kering)', `${fmt(p.massRatio, 3)}×`],
      ['Propelan dibutuhkan', `${fmt(p.propellant, 0)} kg`],
      ['Massa basah total', `${fmt(p.wetMass, 0)} kg`],
      ['Fraksi propelan', `${fmt((p.propellant / p.wetMass) * 100, 1)}% massa awal`],
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  } catch {
    $('propInfo').innerHTML = '<div><span>Input tidak valid</span><b>—</b></div>';
  }
  drawScan(d);
}

function drawScan(d) {
  const cv = $('scanChart');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, pad = { l: 56, r: 16, t: 14, b: 36 };
  ctx.clearRect(0, 0, W, H);
  const alts = [];
  for (let i = 0; i <= 90; i++) alts.push(250 * Math.pow(42000 / 250, i / 90));
  const scan = O.hohmannScan(d.el.rp, alts, d.b);
  const maxDv = Math.max(...scan.map((s) => s.dvTotal)) * 1.12;
  const x = (alt) => pad.l + ((Math.log(alt) - Math.log(250)) / (Math.log(42000) - Math.log(250))) * (W - pad.l - pad.r);
  const y = (dv) => H - pad.b - (dv / maxDv) * (H - pad.t - pad.b);
  ctx.strokeStyle = 'rgba(147,164,195,.35)'; ctx.fillStyle = '#93a4c3';
  ctx.font = '12px system-ui'; ctx.lineWidth = 1;
  [250, 1000, 5000, 20200, 35786].forEach((alt) => {
    ctx.beginPath(); ctx.moveTo(x(alt), pad.t); ctx.lineTo(x(alt), H - pad.b); ctx.stroke();
    ctx.fillText(alt >= 1000 ? `${alt / 1000}rb km` : `${alt} km`, x(alt) - 18, H - 14);
  });
  for (let dv = 0; dv <= maxDv; dv += 1) {
    ctx.fillText(`${dv} km/s`, 4, y(dv) + 4);
    ctx.beginPath(); ctx.moveTo(pad.l, y(dv)); ctx.lineTo(W - pad.r, y(dv));
    ctx.strokeStyle = 'rgba(147,164,195,.14)'; ctx.stroke(); ctx.strokeStyle = 'rgba(147,164,195,.35)';
  }
  ctx.beginPath();
  scan.forEach((s, i) => (i ? ctx.lineTo(x(s.alt), y(s.dvTotal)) : ctx.moveTo(x(s.alt), y(s.dvTotal))));
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.4; ctx.stroke();
  // Penanda target saat ini
  ctx.fillStyle = '#facc15';
  ctx.beginPath(); ctx.arc(x(Math.max(250, state.targetAlt)), y(d.hoh.dvTotal), 5, 0, O.TAU); ctx.fill();
  ctx.fillText(`target: ${fmt(d.hoh.dvTotal)} km/s`, x(Math.max(250, state.targetAlt)) + 9, y(d.hoh.dvTotal) - 8);
}

function drawStage(ts) {
  const cv = $('stage');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  if (state.lastTs != null && state.playing) {
    state.simTime += ((ts - state.lastTs) / 1000) * state.speed;
  }
  state.lastTs = ts;
  const d = derived();
  const { b, el } = d;

  ctx.clearRect(0, 0, W, H);
  state.stars.forEach((s) => {
    ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(ts / 900 + s.tw));
    ctx.fillStyle = '#dbeafe';
    ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, O.TAU); ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Skala: muat apoapsis terbesar di antara orbit & target
  const rMax = Math.max(d.apo, d.rTarget) * 1.12;
  const scale = (Math.min(W, H) / 2 - 18) / rMax;
  const cx = W / 2, cy = H / 2;
  const px = (p) => [cx + p.x * scale, cy - p.y * scale];

  const ring = (pts, color, width, dash = []) => {
    ctx.beginPath();
    pts.forEach((p, i) => { const [X, Y] = px(p); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
  };

  // Orbit target (lingkaran) + elips transfer dari titik bakar di periapsis orbit awal
  ring(O.sampleOrbit({ a: d.rTarget, e: 0 }, b.mu, 180), 'rgba(167,139,250,.75)', 1.6, [6, 6]);
  if (state.showTransfer && Math.abs(d.rTarget - el.rp) > 1) {
    const at = d.hoh.aTransfer, et = d.hoh.eTransfer;
    const naik = d.rTarget > el.rp;
    // Elips transfer: periapsis di titik bakar saat naik, apoapsis saat turun.
    const omegaT = el.omega + (naik ? 0 : Math.PI);
    const pts = [];
    for (let i = 0; i <= 140; i++) {
      const nu = (i / 140) * Math.PI; // setengah elips yang benar-benar ditempuh
      pts.push(O.stateFromElements({ a: at, e: et, nu, omega: omegaT }, b.mu).pos);
    }
    ring(pts, 'rgba(52,211,153,.9)', 2);
  }

  // Orbit utama + jejak posisi wahana (busur yang baru dilewati)
  ring(O.sampleOrbit(el, b.mu, 260), 'rgba(56,189,248,.55)', 1.6);
  const sat = O.propagate(el, b.mu, state.simTime);
  const trail = [];
  for (let i = 0; i <= 40; i++) trail.push(O.propagate(el, b.mu, state.simTime - (i / 40) * d.T * 0.16).pos);
  ring(trail, 'rgba(250,204,21,.85)', 2.6);

  // Benda pusat
  const rPx = Math.max(7, b.radius * scale);
  const grad = ctx.createRadialGradient(cx - rPx * 0.35, cy - rPx * 0.35, rPx * 0.15, cx, cy, rPx);
  grad.addColorStop(0, '#e0f2fe'); grad.addColorStop(0.45, b.warna); grad.addColorStop(1, '#0b2440');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, rPx, 0, O.TAU); ctx.fill();
  ctx.fillStyle = '#e6edf7'; ctx.font = '600 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(b.nama, cx, cy + rPx + 16);

  // Penanda peri/apo + wahana
  const mark = (nu, color, label) => {
    const p = O.stateFromElements({ ...el, nu }, b.mu).pos;
    const [X, Y] = px(p);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(X, Y, 4.5, 0, O.TAU); ctx.fill();
    ctx.fillStyle = '#cbd5e1'; ctx.font = '11px system-ui'; ctx.fillText(label, X, Y - 10);
  };
  mark(0, '#fb923c', 'periapsis');
  mark(Math.PI, '#f472b6', 'apoapsis');
  const [sx, sy] = px(sat.pos);
  ctx.save();
  ctx.shadowColor = '#facc15'; ctx.shadowBlur = 14;
  ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, O.TAU); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fef9c3'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`${fmt(sat.speed)} km/s · alt ${fmt(sat.r - b.radius, 0)} km`, sx + 11, sy - 9);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#93a4c3'; ctx.font = '12px system-ui';
  ctx.fillText(`t simulasi: ${O.formatDuration(state.simTime)} · ν = ${fmt(O.deg(O.wrapTau(sat.nu)), 1)}°`, 14, H - 14);

  requestAnimationFrame(drawStage);
}

/* ---------- Skenario localStorage ---------- */
function loadScenarios() {
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; }
}
function saveScenarios(list) { localStorage.setItem(LS_KEY, JSON.stringify(list)); }
function renderScenarios() {
  const list = loadScenarios();
  const ul = $('scenarioList');
  if (!list.length) {
    ul.innerHTML = '<li class="empty">Belum ada skenario. Atur orbit lalu simpan untuk dibandingkan nanti.</li>';
    return;
  }
  ul.innerHTML = '';
  list.forEach((s, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `<div><b></b><div class="meta"></div></div>
      <div class="acts"><button type="button" data-act="load">Muat</button>
      <button type="button" data-act="del">Hapus</button></div>`;
    li.querySelector('b').textContent = s.nama;
    li.querySelector('.meta').textContent =
      `${O.BODIES[s.bodyKey].nama} · peri ${fmt(s.altPeri, 0)} km · e ${s.e} · i ${s.incDeg}° → target ${fmt(s.targetAlt, 0)} km`;
    li.querySelector('[data-act=load]').addEventListener('click', () => {
      Object.assign(state, { ...s, simTime: 0 });
      $('bodySelect').value = state.bodyKey;
      syncControls(); refresh();
    });
    li.querySelector('[data-act=del]').addEventListener('click', () => {
      const next = loadScenarios(); next.splice(idx, 1); saveScenarios(next); renderScenarios();
    });
    ul.appendChild(li);
  });
}
function bindScenarios() {
  $('saveBtn').addEventListener('click', () => {
    const nama = $('scenarioName').value.trim() || `Skenario ${loadScenarios().length + 1}`;
    const list = loadScenarios();
    list.push({
      nama, bodyKey: state.bodyKey, altPeri: state.altPeri, e: state.e,
      omegaDeg: state.omegaDeg, incDeg: state.incDeg, targetAlt: state.targetAlt,
    });
    saveScenarios(list);
    $('scenarioName').value = '';
    renderScenarios();
  });
  $('exportJson').addEventListener('click', () => {
    const d = derived();
    download('orbitku-skenario.json', JSON.stringify({
      benda: d.b.nama, elemen: { a_km: d.el.a, e: d.el.e, omega_deg: state.omegaDeg, i_deg: state.incDeg },
      periode_detik: d.T, hohmann: { dv_total_km_s: d.hoh.dvTotal, waktu_detik: d.hoh.transferTime },
      skenario_tersimpan: loadScenarios(),
    }, null, 2), 'application/json');
  });
  $('exportCsv').addEventListener('click', () => {
    const d = derived();
    const alts = [300, 550, 800, 1200, 2000, 5000, 10000, 20200, 30000, 35786];
    const rows = [['ketinggian_target_km', 'dv_hohmann_km_s', 'waktu_transfer_jam'],
      ...O.hohmannScan(d.el.rp, alts, d.b).map((s) => [s.alt, s.dvTotal.toFixed(4), s.transferJam.toFixed(3)])];
    download('orbitku-pindai-dv.csv', rows.map((r) => r.join(',')).join('\n'), 'text/csv');
  });
}
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function refresh() { refreshPanels(); }

buildBodySelect();
buildPresets();
bindControls();
bindScenarios();
syncControls();
renderScenarios();
refresh();
requestAnimationFrame(drawStage);
