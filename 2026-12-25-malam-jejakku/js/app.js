'use strict';
/* JejakKu app — UI, canvas peta/elevasi, CRUD koleksi, impor/ekspor, localStorage. */
const C = window.JejakCore;
const LS_KEY = 'jejakku.v1';
const ACT_ICON = { lari: '🏃', sepeda: '🚴', hiking: '🥾', jalan: '🚶', lainnya: '📍' };

const $ = (id) => document.getElementById(id);
const els = {
  summary: $('summary'), list: $('track-list'), search: $('search'),
  filterActivity: $('filter-activity'), sort: $('sort'),
  pasteName: $('paste-name'), pasteBox: $('paste-box'),
  pasteActivity: $('paste-activity'), pasteMsg: $('paste-msg'),
  title: $('detail-title'), sub: $('detail-sub'), actions: $('detail-actions'),
  editor: $('editor'), editName: $('edit-name'), editActivity: $('edit-activity'),
  editNotes: $('edit-notes'), statCards: $('stat-cards'),
  map: $('map'), elevation: $('elevation'), hover: $('map-hover'),
  simplifyRange: $('simplify-range'), simplifyLabel: $('simplify-label'),
  simplifyInfo: $('simplify-info'), toggleKm: $('toggle-km'),
  toggleFence: $('toggle-fence'), fenceRange: $('fence-range'),
  fenceLabel: $('fence-label'), fenceInfo: $('fence-info'),
  splitsBody: document.querySelector('#splits-table tbody'),
  insights: $('insights'), compareSelect: $('compare-select'), compareOut: $('compare-out'),
  toast: $('toast'),
};

let tracks = load();
let selectedId = tracks.length ? tracks[0].id : null;
let mapGeom = null; // { project(point)->{x,y}, points } untuk hover

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = C.validateCollection(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch (e) { /* localStorage rusak -> mulai dari contoh */ }
  return C.sampleTracks();
}
function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(tracks)); }
  catch (e) { toast('Gagal menyimpan ke localStorage (penyimpanan penuh?)'); }
}
function selected() { return tracks.find((t) => t.id === selectedId) || null; }

let toastTimer = null;
function toast(text) {
  els.toast.textContent = text;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3400);
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fmtDate(ms) {
  return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

/* ---------------- Ringkasan & daftar ---------------- */

function renderSummary() {
  const s = C.collectionSummary(tracks);
  const acts = Object.entries(s.byActivity)
    .map(([a, n]) => `${ACT_ICON[a] || '📍'} ${n}`).join(' · ') || '–';
  els.summary.innerHTML = [
    ['Trek tersimpan', s.count, acts],
    ['Total jarak', C.fmtDistance(s.distanceM), `${s.points.toLocaleString('id-ID')} titik GPS`],
    ['Total gain elevasi', `${Math.round(s.eleGain).toLocaleString('id-ID')} m`, 'ambang noise 3 m'],
    ['Total waktu', C.fmtDuration(s.durationSec), 'semua trek bertanda waktu'],
  ].map(([label, value, sub]) =>
    `<div class="card"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`
  ).join('');
}

function renderList() {
  const visible = C.searchTracks(tracks, els.search.value, els.filterActivity.value, els.sort.value);
  if (!visible.length) {
    els.list.innerHTML = '<div class="empty">Tidak ada trek yang cocok.<br>Ubah pencarian, atau muat trek contoh.</div>';
    return;
  }
  els.list.innerHTML = visible.map((tr) => {
    const s = C.trackStats(tr.points);
    return `<button type="button" class="track-item ${tr.id === selectedId ? 'active' : ''}" data-id="${tr.id}">
      <span class="t-name"><span>${ACT_ICON[tr.activity]} ${esc(tr.name)}</span>
      <span class="badge">${C.fmtDistance(s.distanceM)}</span></span>
      <span class="t-meta">${fmtDate(tr.createdAt)} · gain ${Math.round(s.eleGain)} m` +
      (s.durationSec ? ` · ${C.fmtDuration(s.durationSec)} · ${C.fmtPace(s.durationSec / (s.distanceM / 1000))}` : ' · tanpa waktu') +
      (tr.notes ? `<br>${esc(tr.notes)}` : '') + `</span></button>`;
  }).join('');
  els.list.querySelectorAll('.track-item').forEach((btn) => {
    btn.addEventListener('click', () => { selectedId = btn.dataset.id; renderAll(); });
  });
}

/* ---------------- Detail ---------------- */

function statCard(label, value, sub) {
  return `<div class="card"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub || ''}</div></div>`;
}

function renderDetail() {
  const tr = selected();
  const has = !!tr;
  els.actions.hidden = !has;
  els.editor.hidden = !has;
  if (!has) {
    els.title.textContent = 'Belum ada trek dipilih';
    els.sub.textContent = 'Pilih trek di koleksi, atau muat trek contoh.';
    els.statCards.innerHTML = '';
    els.splitsBody.innerHTML = '<tr><td colspan="5">–</td></tr>';
    els.insights.innerHTML = '<li>Belum ada data.</li>';
    drawMap(null); drawElevation(null);
    els.simplifyInfo.textContent = '';
    els.fenceInfo.textContent = '';
    renderCompare();
    return;
  }
  const s = C.trackStats(tr.points);
  els.title.textContent = `${ACT_ICON[tr.activity]} ${tr.name}`;
  els.sub.textContent = `${fmtDate(tr.createdAt)} · ${s.pointCount} titik` +
    (tr.notes ? ` · ${tr.notes}` : '') +
    (s.start ? ` · start ${s.start.lat.toFixed(5)}, ${s.start.lon.toFixed(5)}` : '');
  if (document.activeElement !== els.editName) els.editName.value = tr.name;
  els.editActivity.value = tr.activity;
  if (document.activeElement !== els.editNotes) els.editNotes.value = tr.notes;

  const pace = s.durationSec && s.distanceM ? s.durationSec / (s.distanceM / 1000) : null;
  els.statCards.innerHTML = [
    statCard('Jarak', C.fmtDistance(s.distanceM), s.isLoop ? 'rute loop' : `lurus ${C.fmtDistance(s.straightM)}`),
    statCard('Waktu total', C.fmtDuration(s.durationSec), s.durationSec ? `bergerak ${C.fmtDuration(s.movingSec)}` : 'tanpa cap waktu'),
    statCard('Pace rata-rata', C.fmtPace(pace), `bergerak ${C.fmtPace(s.movingSec ? s.movingSec / (s.distanceM / 1000) : null)}`),
    statCard('Kecepatan maks', C.fmtSpeed(s.maxSpeedRobust), `mentah ${C.fmtSpeed(s.maxSpeed)} (anti lonjakan GPS)`),
    statCard('Gain / turun', `${Math.round(s.eleGain)} / ${Math.round(s.eleLoss)} m`,
      s.maxEle !== null ? `${Math.round(s.minEle)}–${Math.round(s.maxEle)} mdpl` : 'tanpa elevasi'),
    statCard('Berhenti', C.fmtDuration(s.stoppedSec),
      s.durationSec ? `${((s.stoppedSec / s.durationSec) * 100).toFixed(0)}% dari total` : '–'),
  ].join('');

  drawMap(tr);
  drawElevation(tr);
  renderSimplifyInfo(tr);
  renderFenceInfo(tr);
  renderSplits(tr);
  els.insights.innerHTML = C.insights(tr).map((x) => `<li>${esc(x)}</li>`).join('');
  renderCompare();
}

function renderSplits(tr) {
  const rows = C.splits(tr.points, 1000);
  if (!rows.length) {
    els.splitsBody.innerHTML = '<tr><td colspan="5">Trek terlalu pendek untuk split.</td></tr>';
    return;
  }
  const paces = rows.filter((r) => !r.partial && r.paceSecPerKm).map((r) => r.paceSecPerKm);
  const best = paces.length ? Math.min(...paces) : null;
  els.splitsBody.innerHTML = rows.map((r) => `<tr class="${r.paceSecPerKm === best ? 'fastest' : ''}">
    <td>${r.index}${r.partial ? ' (sisa)' : ''}</td>
    <td>${C.fmtDistance(r.distanceM)}</td>
    <td>${C.fmtDuration(r.durationSec)}</td>
    <td>${C.fmtPace(r.paceSecPerKm)}</td>
    <td>${r.eleDelta === null ? '–' : `${r.eleDelta >= 0 ? '+' : ''}${r.eleDelta.toFixed(0)} m`}</td>
  </tr>`).join('');
}

function renderSimplifyInfo(tr) {
  const tol = Number(els.simplifyRange.value);
  els.simplifyLabel.textContent = `${tol} m`;
  const rep = C.simplifyReport(tr.points, tol);
  els.simplifyInfo.textContent =
    `${rep.originalCount} → ${rep.simplifiedCount} titik (−${rep.removedPct.toFixed(0)}%), ` +
    `jarak dipertahankan ${rep.distanceKeptPct.toFixed(1).replace('.', ',')}% ` +
    `(${C.fmtDistance(rep.originalM)} → ${C.fmtDistance(rep.simplifiedM)}).`;
}

function renderFenceInfo(tr) {
  const radius = Number(els.fenceRange.value);
  els.fenceLabel.textContent = C.fmtDistance(radius);
  if (!els.toggleFence.checked) { els.fenceInfo.textContent = ''; return; }
  const center = tr.points[0];
  const z = C.trackInZone(tr.points, C.circleZone(center, radius));
  els.fenceInfo.textContent =
    `Geofence lingkaran ${C.fmtDistance(radius)} dari titik start: ` +
    `${C.fmtDistance(z.distanceInsideM)} (${z.distanceInsidePct.toFixed(0)}% jarak) di dalam, ` +
    `${z.entries}× masuk kembali` +
    (z.timeInsideSec !== null ? `, waktu di dalam ${C.fmtDuration(z.timeInsideSec)}.` : '.');
}

function renderCompare() {
  const tr = selected();
  const others = tracks.filter((t) => !tr || t.id !== tr.id);
  const prev = els.compareSelect.value;
  els.compareSelect.innerHTML = '<option value="">— pilih pembanding —</option>' +
    others.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  if (others.some((t) => t.id === prev)) els.compareSelect.value = prev;
  const other = tracks.find((t) => t.id === els.compareSelect.value);
  if (!tr || !other) {
    els.compareOut.innerHTML = '<p class="hint">Pilih trek lain untuk melihat selisih jarak, gain, waktu, dan pace.</p>';
    return;
  }
  const cmp = C.compareTracks(tr, other);
  const signed = (v, fmt) => (v === null ? '–' : `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`);
  els.compareOut.innerHTML = `<table>
    <tr><td></td><th>${esc(tr.name)}</th><th>${esc(other.name)}</th><th>Selisih</th></tr>
    <tr><td>Jarak</td><td>${C.fmtDistance(cmp.a.distanceM)}</td><td>${C.fmtDistance(cmp.b.distanceM)}</td><td>${signed(cmp.distanceDiffM, C.fmtDistance)}</td></tr>
    <tr><td>Gain</td><td>${Math.round(cmp.a.eleGain)} m</td><td>${Math.round(cmp.b.eleGain)} m</td><td>${signed(cmp.gainDiffM, (v) => `${Math.round(v)} m`)}</td></tr>
    <tr><td>Waktu</td><td>${C.fmtDuration(cmp.a.durationSec)}</td><td>${C.fmtDuration(cmp.b.durationSec)}</td><td>${signed(cmp.durationDiffSec, C.fmtDuration)}</td></tr>
    <tr><td>Pace</td><td>${C.fmtPace(cmp.paceA)}</td><td>${C.fmtPace(cmp.paceB)}</td><td>${cmp.paceA && cmp.paceB ? signed(cmp.paceA - cmp.paceB, C.fmtPace) : '–'}</td></tr>
  </table>`;
}

/* ---------------- Canvas peta ---------------- */

function setupCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.width; const h = canvas.height;
  canvas.style.aspectRatio = `${w} / ${h}`;
  if (canvas.dataset.scaled !== String(dpr)) {
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.dataset.scaled = String(dpr);
    canvas.dataset.cssW = w; canvas.dataset.cssH = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: Number(canvas.dataset.cssW), h: Number(canvas.dataset.cssH) };
}

function drawMap(tr) {
  const { ctx, w, h } = setupCanvas(els.map);
  ctx.clearRect(0, 0, w, h);
  mapGeom = null;
  if (!tr || tr.points.length < 2) {
    ctx.fillStyle = '#9db4a7'; ctx.font = '15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('Belum ada trek untuk digambar', w / 2, h / 2);
    return;
  }
  const origin = C.centroid(tr.points);
  const xy = tr.points.map((p) => C.projectLocal(p, origin));
  let minX = Math.min(...xy.map((p) => p.x)); let maxX = Math.max(...xy.map((p) => p.x));
  let minY = Math.min(...xy.map((p) => p.y)); let maxY = Math.max(...xy.map((p) => p.y));
  if (els.toggleFence.checked) {
    const c = C.projectLocal(tr.points[0], origin);
    const r = Number(els.fenceRange.value);
    minX = Math.min(minX, c.x - r); maxX = Math.max(maxX, c.x + r);
    minY = Math.min(minY, c.y - r); maxY = Math.max(maxY, c.y + r);
  }
  const pad = 36;
  const scale = Math.min((w - pad * 2) / Math.max(maxX - minX, 1), (h - pad * 2) / Math.max(maxY - minY, 1));
  const offX = (w - (maxX - minX) * scale) / 2;
  const offY = (h - (maxY - minY) * scale) / 2;
  const project = (p) => {
    const q = C.projectLocal(p, origin);
    return { x: offX + (q.x - minX) * scale, y: h - (offY + (q.y - minY) * scale) };
  };
  mapGeom = { project, points: tr.points, cum: C.cumulativeDistances(tr.points) };

  // Bilah skala: pilih panjang "bulat" yang muat ~120 px.
  const targetM = 120 / scale;
  const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  const barM = steps.reduce((best, s) => (Math.abs(s - targetM) < Math.abs(best - targetM) ? s : best), steps[0]);
  ctx.strokeStyle = '#9db4a7'; ctx.fillStyle = '#9db4a7'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, h - 18); ctx.lineTo(pad + barM * scale, h - 18);
  ctx.moveTo(pad, h - 23); ctx.lineTo(pad, h - 13);
  ctx.moveTo(pad + barM * scale, h - 23); ctx.lineTo(pad + barM * scale, h - 13);
  ctx.stroke();
  ctx.font = '12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(C.fmtDistance(barM), pad, h - 28);
  // Panah utara
  ctx.textAlign = 'center';
  ctx.beginPath(); ctx.moveTo(w - 30, 40); ctx.lineTo(w - 30, 16);
  ctx.moveTo(w - 36, 26); ctx.lineTo(w - 30, 14); ctx.lineTo(w - 24, 26); ctx.stroke();
  ctx.fillText('U', w - 30, 54);

  if (els.toggleFence.checked) {
    const c = project(tr.points[0]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Number(els.fenceRange.value) * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(124,199,255,.08)'; ctx.fill();
    ctx.strokeStyle = 'rgba(124,199,255,.7)'; ctx.setLineDash([6, 5]); ctx.stroke();
    ctx.setLineDash([]);
  }

  const path = (points, style, width, dash) => {
    ctx.beginPath();
    points.forEach((p, i) => {
      const q = project(p);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.setLineDash(dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  path(tr.points, 'rgba(242,181,68,.28)', 7);
  path(tr.points, '#f2b544', 2.6);

  const tol = Number(els.simplifyRange.value);
  if (tol > 0) path(C.simplifyDouglasPeucker(tr.points, tol), '#7cc7ff', 1.8, [5, 4]);

  if (els.toggleKm.checked) {
    const total = mapGeom.cum[mapGeom.cum.length - 1];
    ctx.font = 'bold 11px system-ui';
    for (let d = 1000; d < total; d += 1000) {
      const p = C.pointAtDistance(tr.points, d);
      const q = project(p);
      ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#f2b544'; ctx.fill();
      ctx.fillStyle = '#231803'; ctx.textAlign = 'center';
      ctx.fillText(String(d / 1000), q.x, q.y + 3.5);
    }
  }

  const marker = (p, color, label) => {
    const q = project(p);
    ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#0d1512'; ctx.stroke();
    ctx.fillStyle = '#e8f0ea'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(label, q.x + 11, q.y + 4);
  };
  marker(tr.points[0], '#4cc38a', 'Start');
  marker(tr.points[tr.points.length - 1], '#e5534b', 'Finish');
}

els.map.addEventListener('mousemove', (ev) => {
  if (!mapGeom) return;
  const rect = els.map.getBoundingClientRect();
  const mx = ((ev.clientX - rect.left) / rect.width) * Number(els.map.dataset.cssW || els.map.width);
  const my = ((ev.clientY - rect.top) / rect.height) * Number(els.map.dataset.cssH || els.map.height);
  let best = null; let bestDist = Infinity;
  mapGeom.points.forEach((p, i) => {
    const q = mapGeom.project(p);
    const d = Math.hypot(q.x - mx, q.y - my);
    if (d < bestDist) { bestDist = d; best = { p, i }; }
  });
  if (!best || bestDist > 60) {
    els.hover.textContent = 'Arahkan kursor ke peta untuk titik terdekat';
    return;
  }
  const { p, i } = best;
  els.hover.textContent =
    `km ${(mapGeom.cum[i] / 1000).toFixed(2).replace('.', ',')} · ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` +
    (p.ele !== null ? ` · ${Math.round(p.ele)} mdpl` : '') +
    (p.t ? ` · ${new Date(p.t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : '');
});

/* ---------------- Canvas elevasi ---------------- */

function drawElevation(tr) {
  const { ctx, w, h } = setupCanvas(els.elevation);
  ctx.clearRect(0, 0, w, h);
  const pts = tr ? tr.points.filter((p) => p.ele !== null) : [];
  if (pts.length < 2) {
    ctx.fillStyle = '#9db4a7'; ctx.font = '14px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('Trek ini tidak punya data elevasi', w / 2, h / 2);
    return;
  }
  const cum = C.cumulativeDistances(tr.points);
  const total = cum[cum.length - 1] || 1;
  const eles = tr.points.map((p) => p.ele).filter((e) => e !== null);
  let minE = Math.min(...eles); let maxE = Math.max(...eles);
  if (maxE - minE < 10) { maxE += 5; minE -= 5; }
  const padL = 52; const padR = 14; const padT = 14; const padB = 28;
  const X = (d) => padL + (d / total) * (w - padL - padR);
  const Y = (e) => padT + (1 - (e - minE) / (maxE - minE)) * (h - padT - padB);

  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.fillStyle = '#9db4a7';
  ctx.font = '11px system-ui'; ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const e = minE + ((maxE - minE) * i) / 3;
    ctx.beginPath(); ctx.moveTo(padL, Y(e)); ctx.lineTo(w - padR, Y(e)); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(`${Math.round(e)} m`, padL - 6, Y(e) + 3.5);
  }
  ctx.textAlign = 'center';
  const kmStep = total > 20000 ? 5 : total > 8000 ? 2 : 1;
  for (let d = 0; d <= total; d += kmStep * 1000) {
    ctx.fillText(`${d / 1000} km`, X(d), h - 8);
  }

  const smoothed = C.smoothElevation(tr.points, 7);
  ctx.beginPath();
  let started = false;
  smoothed.forEach((p, i) => {
    if (p.ele === null) return;
    const x = X(cum[i]); const y = Y(p.ele);
    if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#4cc38a'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.lineTo(X(total), h - padB); ctx.lineTo(X(0), h - padB); ctx.closePath();
  ctx.fillStyle = 'rgba(76,195,138,.16)'; ctx.fill();

  const peakIdx = tr.points.findIndex((p) => p.ele === Math.max(...eles));
  if (peakIdx >= 0) {
    ctx.beginPath();
    ctx.arc(X(cum[peakIdx]), Y(tr.points[peakIdx].ele), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f2b544'; ctx.fill();
    ctx.fillStyle = '#e8f0ea'; ctx.textAlign = 'center';
    ctx.fillText(`puncak ${Math.round(tr.points[peakIdx].ele)} m`, X(cum[peakIdx]), Y(tr.points[peakIdx].ele) - 10);
  }
}

/* ---------------- Aksi koleksi ---------------- */

function addTracks(newTracks, sourceLabel) {
  const valid = newTracks.map(C.validateTrack).filter(Boolean);
  if (!valid.length) { toast('Tidak ada trek valid yang bisa ditambahkan.'); return 0; }
  tracks = [...valid, ...tracks];
  selectedId = valid[0].id;
  save(); renderAll();
  toast(`${valid.length} trek ditambahkan dari ${sourceLabel}.`);
  return valid.length;
}

$('btn-samples').addEventListener('click', () => {
  const samples = C.sampleTracks();
  const fresh = samples.filter((s) => !tracks.some((t) => t.name === s.name));
  if (!fresh.length) { toast('Trek contoh sudah ada di koleksi.'); return; }
  addTracks(fresh, 'data contoh');
});

$('btn-paste').addEventListener('click', () => {
  const parsed = C.parseAnyTrackText(els.pasteBox.value);
  if (!parsed) {
    els.pasteMsg.className = 'msg error';
    els.pasteMsg.textContent = 'Gagal parse: pastikan format GPX, CSV (lat,lon,…), atau JSON koleksi JejakKu, dengan minimal 2 titik valid.';
    return;
  }
  els.pasteMsg.className = 'msg ok';
  if (parsed.kind === 'json') {
    const n = addTracks(parsed.tracks, 'JSON tempelan');
    els.pasteMsg.textContent = `${n} trek dari JSON ditambahkan.`;
  } else {
    const name = els.pasteName.value.trim() || parsed.name ||
      `Trek ${parsed.kind.toUpperCase()} ${fmtDate(Date.now())}`;
    addTracks([{ name, activity: els.pasteActivity.value, notes: '', points: parsed.points }], parsed.kind.toUpperCase());
    els.pasteMsg.textContent =
      `Berhasil: ${parsed.points.length} titik` +
      (parsed.dropped ? `, ${parsed.dropped} titik tidak valid/duplikat dibuang.` : '.');
  }
  els.pasteBox.value = '';
  els.pasteName.value = '';
});

$('file-import').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = C.parseAnyTrackText(text);
    if (!parsed) { toast(`Berkas ${file.name} tidak dikenali sebagai GPX/CSV/JSON trek.`); return; }
    if (parsed.kind === 'json') addTracks(parsed.tracks, file.name);
    else {
      addTracks([{
        name: parsed.name || file.name.replace(/\.[^.]+$/, ''),
        activity: 'lainnya', notes: `Impor dari ${file.name}`, points: parsed.points,
      }], file.name);
    }
  } catch (e) {
    toast(`Gagal membaca berkas: ${e.message}`);
  }
});

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trek';

$('btn-export-json').addEventListener('click', () => {
  download('jejakku-koleksi.json', JSON.stringify({ app: 'JejakKu', version: 1, tracks }, null, 2), 'application/json');
  toast('Koleksi diekspor sebagai JSON.');
});
$('btn-export-gpx').addEventListener('click', () => {
  const tr = selected(); if (!tr) return;
  download(`${slugify(tr.name)}.gpx`, C.toGPX(tr), 'application/gpx+xml');
});
$('btn-export-csv').addEventListener('click', () => {
  const tr = selected(); if (!tr) return;
  download(`${slugify(tr.name)}.csv`, C.toCSV(tr), 'text/csv');
});
$('btn-duplicate').addEventListener('click', () => {
  const tr = selected(); if (!tr) return;
  addTracks([{ ...tr, id: undefined, name: `${tr.name} (salinan)`, createdAt: Date.now() }], 'duplikat');
});
$('btn-delete').addEventListener('click', () => {
  const tr = selected(); if (!tr) return;
  if (!window.confirm(`Hapus trek "${tr.name}"? Tindakan ini tidak bisa dibatalkan.`)) return;
  tracks = tracks.filter((t) => t.id !== tr.id);
  selectedId = tracks.length ? tracks[0].id : null;
  save(); renderAll();
  toast(`Trek "${tr.name}" dihapus.`);
});
els.editor.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const tr = selected(); if (!tr) return;
  tr.name = els.editName.value.trim() || tr.name;
  tr.activity = els.editActivity.value;
  tr.notes = els.editNotes.value.trim();
  save(); renderAll();
  toast('Perubahan trek disimpan.');
});

/* ---------------- Kontrol & filter ---------------- */

[els.search, els.filterActivity, els.sort].forEach((el) =>
  el.addEventListener('input', renderList));
els.compareSelect.addEventListener('change', renderCompare);
[els.simplifyRange, els.toggleKm, els.toggleFence, els.fenceRange].forEach((el) =>
  el.addEventListener('input', () => {
    const tr = selected();
    if (tr) { drawMap(tr); renderSimplifyInfo(tr); renderFenceInfo(tr); }
  }));
window.addEventListener('resize', () => {
  const tr = selected();
  if (tr) { drawMap(tr); drawElevation(tr); }
});

/* ---------------- Lab geodesi ---------------- */

function geoInputs() {
  const num = (id) => parseFloat($(id).value);
  return {
    a: { lat: num('geo-a-lat'), lon: num('geo-a-lon') },
    b: { lat: num('geo-b-lat'), lon: num('geo-b-lon') },
    bearing: num('geo-bearing'),
    distKm: num('geo-dist'),
  };
}
function runGeodesy() {
  const { a, b, bearing, distKm } = geoInputs();
  const out = $('geo-out');
  if (!C.isValidPoint(a) || !C.isValidPoint(b)) {
    out.innerHTML = '<div class="row"><span>Koordinat tidak valid</span><b>lintang −90…90, bujur −180…180</b></div>';
    return;
  }
  const dist = C.haversineM(a, b);
  const brg = C.bearingDeg(a, b);
  const fin = C.finalBearingDeg(a, b);
  const mid = C.midpoint(a, b);
  const rows = [
    ['Jarak lingkaran besar A → B', `${C.fmtDistance(dist)} (${Math.round(dist).toLocaleString('id-ID')} m)`],
    ['Bearing awal', `${brg.toFixed(2).replace('.', ',')}° (${C.compassName(brg)})`],
    ['Bearing saat tiba di B', `${fin.toFixed(2).replace('.', ',')}° (${C.compassName(fin)})`],
    ['Bearing balik B → A', `${C.bearingDeg(b, a).toFixed(2).replace('.', ',')}° (${C.compassName(C.bearingDeg(b, a))})`],
    ['Titik tengah', `${mid.lat.toFixed(6)}, ${mid.lon.toFixed(6)}`],
  ];
  if (Number.isFinite(bearing) && Number.isFinite(distKm) && distKm >= 0) {
    const dest = C.destinationPoint(a, bearing, distKm * 1000);
    rows.push([`Tujuan dari A: bearing ${bearing}°, ${String(distKm).replace('.', ',')} km`,
      `${dest.lat.toFixed(6)}, ${dest.lon.toFixed(6)}`]);
  }
  out.innerHTML = rows.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');
}
$('btn-geo').addEventListener('click', runGeodesy);
$('btn-geo-from-track').addEventListener('click', () => {
  const tr = selected();
  if (!tr) { toast('Pilih trek dulu.'); return; }
  const s = tr.points[0]; const f = tr.points[tr.points.length - 1];
  $('geo-a-lat').value = s.lat.toFixed(6); $('geo-a-lon').value = s.lon.toFixed(6);
  $('geo-b-lat').value = f.lat.toFixed(6); $('geo-b-lon').value = f.lon.toFixed(6);
  runGeodesy();
});

/* ---------------- Mulai ---------------- */

function renderAll() {
  renderSummary();
  renderList();
  renderDetail();
}
renderAll();
runGeodesy();
