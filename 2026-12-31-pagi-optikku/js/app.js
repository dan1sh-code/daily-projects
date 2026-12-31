// Antarmuka OptikKu — mengikat inti optika (optics.js) ke DOM,
// mengelola koleksi eksperimen di localStorage, impor/ekspor.
import {
  MATERIALS, PRESETS, imaging, lensMaker, refract, prismDeviation,
  prismMinDeviation, prismSpectrum, doubleSlit, diffractionGrating,
  twoLensSystem, validateExperiment, searchExperiments,
  summarizeExperiments, experimentsToCSV, parseExperimentsJSON, fmt, OptikError,
} from './optics.js';
import { rayDiagramSVG, drawSweepChart, drawFringePattern, spectrumSVG } from './visuals.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS_KEY = 'optikku-experiments-v1';

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/* ---------- Koleksi ---------- */

function loadCollection() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(raw) ? raw.map((e) => validateExperiment(e)) : [];
  } catch { return []; }
}
let collection = loadCollection();
function persist() {
  localStorage.setItem(LS_KEY, JSON.stringify(collection));
  renderCollection();
  renderHeroStats();
}
function saveExperiment(type, params, summary, nameInputId, fallbackName) {
  const name = $(nameInputId).value.trim() || fallbackName;
  try {
    const exp = validateExperiment({ name, type, params, summary });
    collection.push(exp);
    $(nameInputId).value = '';
    persist();
    toast(`Tersimpan: ${name}`);
  } catch (err) { toast(err.message); }
}
function renderHeroStats() {
  const s = summarizeExperiments(collection);
  $('hero-stats').innerHTML = `
    <div class="stat-chip"><b>${s.total}</b><span>eksperimen tersimpan</span></div>
    <div class="stat-chip"><b>5</b><span>lab interaktif</span></div>
    <div class="stat-chip"><b>0</b><span>dependensi / API key</span></div>`;
}
function renderCollection() {
  const list = searchExperiments(collection, {
    query: $('col-search').value, type: $('col-type').value, sort: $('col-sort').value,
  });
  $('col-status').textContent = collection.length
    ? `Menampilkan ${list.length} dari ${collection.length} eksperimen.`
    : 'Belum ada eksperimen. Atur lab mana pun lalu klik “Simpan ke koleksi”.';
  $('col-list').innerHTML = list.length ? list.map((e) => `
    <article class="exp-item">
      <div>
        <h3>${esc(e.name)}<span class="badge">${esc(e.type)}</span></h3>
        <p>${esc(e.summary)}</p>
        <p>${Object.entries(e.params).map(([k, v]) => `${esc(k)}=${fmt(v, 3)}`).join(' · ')}
           · ${new Date(e.createdAt).toLocaleString('id-ID')}</p>
      </div>
      <div class="actions">
        <button class="btn small" data-load="${esc(e.id)}">Muat</button>
        <button class="btn small danger" data-delete="${esc(e.id)}">Hapus</button>
      </div>
    </article>`).join('')
    : '<p class="empty">Tidak ada eksperimen yang cocok dengan pencarian/filter ini.</p>';
}
function download(filename, text, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Tab ---------- */

function activateTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => activateTab(t.dataset.tab)));

/* ---------- Lab lensa & cermin ---------- */

const imagingState = { element: 'lens', kind: 1, fAbs: 10, s: 30, h: 6 };
let diagramScale = null;

function imagingParams() {
  return {
    element: imagingState.element,
    focalLength: imagingState.kind * imagingState.fAbs,
    objectDistance: imagingState.s,
    objectHeight: imagingState.h,
  };
}

function renderImaging() {
  $('im-f-out').textContent = `${fmt(imagingState.fAbs)} cm`;
  $('im-s-out').textContent = `${fmt(imagingState.s)} cm`;
  $('im-h-out').textContent = `${fmt(imagingState.h)} cm`;
  const p = imagingParams();
  let r;
  try { r = imaging(p); } catch (err) { $('im-result').innerHTML = `<p class="verdict warn">${esc(err.message)}</p>`; return; }
  const elName = p.element === 'mirror'
    ? (p.focalLength > 0 ? 'Cermin cekung' : 'Cermin cembung')
    : (p.focalLength > 0 ? 'Lensa cembung' : 'Lensa cekung');
  $('im-result').innerHTML = `
    <p class="verdict ${r.atFocalPoint ? 'warn' : ''}">${esc(elName)} — ${esc(r.nature.label)}</p>
    <dl class="kv">
      <dt>Jarak fokus f</dt><dd>${fmt(r.focalLength)} cm</dd>
      <dt>Daya optik P = 1/f</dt><dd>${fmt(r.powerDioptre)} dioptri</dd>
      <dt>Jarak benda s</dt><dd>${fmt(r.objectDistance)} cm</dd>
      <dt>Jarak bayangan s′</dt><dd>${r.atFocalPoint ? '∞' : `${fmt(r.imageDistance)} cm`}</dd>
      <dt>Perbesaran m = −s′/s</dt><dd>${r.atFocalPoint ? '∞' : `${fmt(r.magnification, 3)}×`}</dd>
      <dt>Tinggi bayangan h′</dt><dd>${r.atFocalPoint ? '∞' : `${fmt(r.imageHeight)} cm`}</dd>
      <dt>Wilayah benda</dt><dd>${esc(r.region)}</dd>
    </dl>`;
  const insights = [];
  if (r.atFocalPoint) {
    insights.push('Benda tepat di titik fokus: sinar keluar sejajar, bayangan terbentuk di tak hingga — prinsip lampu sorot & kolimator.');
  } else if (!r.nature.real && p.focalLength > 0) {
    insights.push('Bayangan maya, tegak, diperbesar di sisi yang sama dengan benda: inilah cara kerja lup dan cermin rias.');
  } else if (!r.nature.real) {
    insights.push('Elemen divergen selalu membentuk bayangan maya, tegak, diperkecil — medan pandang luas, makanya dipakai di spion dan kacamata minus.');
  } else if (Math.abs(r.magnification) < 0.2) {
    insights.push('Bayangan nyata sangat kecil dekat bidang fokus: benda jauh “dipadatkan” ke sensor — prinsip kamera dan mata.');
  } else if (Math.abs(r.magnification) > 2) {
    insights.push('Bayangan nyata diperbesar jauh dari elemen: prinsip proyektor, benda di ruang II bayangannya di ruang III.');
  }
  if (p.element === 'lens' && r.powerDioptre < 0) {
    insights.push(`Daya ${fmt(r.powerDioptre)} dioptri setara kacamata minus ${fmt(Math.abs(r.powerDioptre))} untuk miopi.`);
  }
  $('im-insights').innerHTML = insights.map((t) => `<div class="insight">${esc(t)}</div>`).join('');
  const diagram = rayDiagramSVG(p);
  $('im-diagram').innerHTML = diagram.svg;
  diagramScale = diagram;
  attachDrag();
  drawSweepChart($('im-chart'), p);
  return r;
}

// Seret ujung benda: konversi posisi pointer -> koordinat data diagram.
function attachDrag() {
  const handle = $('im-diagram').querySelector('[data-drag-object]');
  const svg = $('im-diagram').querySelector('svg');
  if (!handle || !svg || !diagramScale) return;
  handle.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    const move = (e) => {
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * diagramScale.width;
      const { xMin, xMax, padL, padR, width } = diagramScale;
      const dataX = xMin + ((px - padL) / (width - padL - padR)) * (xMax - xMin);
      const s = Math.min(120, Math.max(1, -dataX));
      imagingState.s = Math.round(s * 2) / 2;
      $('im-s').value = imagingState.s;
      renderImaging();
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

function syncImagingControls() {
  $('im-element').value = imagingState.element;
  $('im-kind').value = String(imagingState.kind);
  $('im-f').value = Math.min(60, imagingState.fAbs);
  $('im-s').value = Math.min(120, imagingState.s);
  $('im-h').value = Math.min(20, imagingState.h);
}
$('im-element').addEventListener('change', (e) => { imagingState.element = e.target.value; renderImaging(); });
$('im-kind').addEventListener('change', (e) => { imagingState.kind = Number(e.target.value); renderImaging(); });
$('im-f').addEventListener('input', (e) => { imagingState.fAbs = Number(e.target.value); renderImaging(); });
$('im-s').addEventListener('input', (e) => { imagingState.s = Number(e.target.value); renderImaging(); });
$('im-h').addEventListener('input', (e) => { imagingState.h = Number(e.target.value); renderImaging(); });
$('im-save').addEventListener('click', () => {
  const p = imagingParams();
  const r = imaging(p);
  saveExperiment(p.element === 'mirror' ? 'cermin' : 'lensa',
    { focalLength: p.focalLength, objectDistance: p.objectDistance, objectHeight: p.objectHeight },
    `${r.nature.label}; s'=${r.atFocalPoint ? '∞' : `${fmt(r.imageDistance)} cm`}, m=${r.atFocalPoint ? '∞' : `${fmt(r.magnification, 3)}×`}`,
    'im-save-name',
    `${p.element === 'mirror' ? 'Cermin' : 'Lensa'} f=${fmt(p.focalLength)} s=${fmt(p.objectDistance)}`);
});

/* Pembuat lensa */
$('lm-material').innerHTML = MATERIALS.filter((m) => m.n > 1.2)
  .map((m) => `<option value="${m.n}" ${m.id === 'kaca-crown' ? 'selected' : ''}>${esc(m.name)} (n=${m.n})</option>`).join('');
const parseRadius = (v) => {
  const t = String(v).trim().toLowerCase();
  if (['∞', 'inf', 'infinity', 'datar', ''].includes(t)) return Infinity;
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n)) throw new OptikError(`Jari-jari "${v}" tidak terbaca.`);
  return n;
};
$('lm-apply').addEventListener('click', () => {
  try {
    const res = lensMaker({
      refractiveIndex: Number($('lm-material').value),
      radius1: parseRadius($('lm-r1').value),
      radius2: parseRadius($('lm-r2').value),
    });
    if (!Number.isFinite(res.focalLength)) {
      $('lm-result').textContent = 'Kombinasi permukaan ini tidak punya daya (f = ∞).';
      return;
    }
    imagingState.element = 'lens';
    imagingState.kind = res.focalLength > 0 ? 1 : -1;
    imagingState.fAbs = Math.min(60, Math.max(2, Math.abs(res.focalLength)));
    $('lm-result').textContent =
      `f = ${fmt(res.focalLength)} cm (${res.kind}, ${fmt(res.powerDioptre)} dioptri) — diterapkan ke lab di atas${Math.abs(res.focalLength) > 60 ? ' (dibatasi slider 60 cm)' : ''}.`;
    syncImagingControls();
    renderImaging();
  } catch (err) { $('lm-result').textContent = err.message; }
});

/* Preset lensa/cermin & kombinasi */
function applyImagingPreset(preset) {
  imagingState.element = preset.type === 'cermin' ? 'mirror' : 'lens';
  imagingState.kind = preset.params.focalLength > 0 ? 1 : -1;
  imagingState.fAbs = Math.min(60, Math.abs(preset.params.focalLength));
  imagingState.s = Math.min(120, preset.params.objectDistance);
  imagingState.h = Math.min(20, preset.params.objectHeight);
  syncImagingControls();
  renderImaging();
  activateTab('imaging');
  if (preset.params.objectDistance > 120 || preset.params.objectHeight > 20) {
    toast('Preset diterapkan; s/h dibatasi rentang slider, sifat bayangan tetap sama.');
  }
}
$('preset-row').innerHTML = PRESETS.filter((p) => p.type === 'lensa' || p.type === 'cermin')
  .map((p) => `<button class="btn" data-preset="${p.id}">${esc(p.name)}</button>`).join('');
$('combo-preset-row').innerHTML = PRESETS.filter((p) => p.type === 'kombinasi')
  .map((p) => `<button class="btn" data-preset="${p.id}">${esc(p.name)}</button>`).join('');
document.querySelectorAll('[data-preset]').forEach((btn) => btn.addEventListener('click', () => {
  const preset = PRESETS.find((p) => p.id === btn.dataset.preset);
  if (!preset) return;
  if (preset.type === 'kombinasi') {
    $('cb-f1').value = preset.params.f1; $('cb-f2').value = preset.params.f2;
    $('cb-sep').value = preset.params.separation; $('cb-s').value = preset.params.objectDistance;
    $('cb-h').value = preset.params.objectHeight;
    renderCombo(); activateTab('combo');
  } else applyImagingPreset(preset);
}));

/* ---------- Pembiasan & prisma ---------- */

const materialOptions = (selected) => MATERIALS
  .map((m) => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)} (n=${m.n})</option>`).join('');
$('rf-m1').innerHTML = materialOptions('air');
$('rf-m2').innerHTML = materialOptions('udara');

function refractionParams() {
  const m1 = MATERIALS.find((m) => m.id === $('rf-m1').value);
  const m2 = MATERIALS.find((m) => m.id === $('rf-m2').value);
  return { m1, m2, incidenceDeg: Number($('rf-angle').value) };
}
function renderRefraction() {
  const { m1, m2, incidenceDeg } = refractionParams();
  $('rf-angle-out').textContent = `${fmt(incidenceDeg, 1)}°`;
  const r = refract({ n1: m1.n, n2: m2.n, incidenceDeg });
  const rows = [
    ['Indeks bias', `${m1.n} → ${m2.n}`],
    ['Sudut datang θ₁', `${fmt(incidenceDeg, 1)}°`],
    ['Sudut bias θ₂', r.totalInternalReflection ? '— (tidak ada)' : `${fmt(r.refractionDeg, 2)}°`],
    ['Sudut kritis', r.criticalAngleDeg == null ? '— (ke medium lebih rapat)' : `${fmt(r.criticalAngleDeg, 2)}°`],
    ['Sudut Brewster', r.totalInternalReflection ? '—' : `${fmt(r.brewsterDeg, 2)}°`],
    ['Daya pantul (Fresnel)', `${fmt(r.reflectance * 100, 2)}%`],
    ['Kecepatan cahaya di medium 2', `${fmt(r.speedRatio ?? 1 / m2.n, 3)}c`],
  ];
  $('rf-result').innerHTML = `
    <p class="verdict ${r.totalInternalReflection ? 'warn' : ''}">${r.totalInternalReflection
      ? `Pantulan total internal — θ₁ melewati sudut kritis ${fmt(r.criticalAngleDeg, 1)}°, cahaya tidak keluar ${esc(m1.name)}.`
      : `Cahaya ${esc(m1.name)} → ${esc(m2.name)} dibiaskan ke ${fmt(r.refractionDeg, 1)}° ${r.refractionDeg > incidenceDeg ? '(menjauhi garis normal)' : r.refractionDeg < incidenceDeg ? '(mendekati garis normal)' : '(lurus)'}.`}</p>
    <dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${r.totalInternalReflection ? '<div class="insights"><div class="insight">Prinsip serat optik: cahaya terperangkap memantul di dalam inti serat selama sudutnya melewati sudut kritis.</div></div>' : ''}`;
  return r;
}
['rf-m1', 'rf-m2', 'rf-angle'].forEach((id) => $(id).addEventListener('input', renderRefraction));
$('rf-save').addEventListener('click', () => {
  const { m1, m2, incidenceDeg } = refractionParams();
  const r = refract({ n1: m1.n, n2: m2.n, incidenceDeg });
  saveExperiment('pembiasan', { n1: m1.n, n2: m2.n, incidenceDeg },
    r.totalInternalReflection ? `Pantulan total (kritis ${fmt(r.criticalAngleDeg, 1)}°)` : `θ₂=${fmt(r.refractionDeg, 1)}°, pantul ${fmt(r.reflectance * 100, 1)}%`,
    'rf-save-name', `${m1.name} → ${m2.name} @ ${fmt(incidenceDeg, 0)}°`);
});

function renderPrism() {
  const apexDeg = Number($('pr-apex').value);
  const incidenceDeg = Number($('pr-incidence').value);
  $('pr-apex-out').textContent = `${fmt(apexDeg, 0)}°`;
  $('pr-incidence-out').textContent = `${fmt(incidenceDeg, 1)}°`;
  const nYellow = 1.517; // crown ~589 nm
  const d = prismDeviation({ apexDeg, refractiveIndex: nYellow, incidenceDeg });
  let minDev = null;
  try { minDev = prismMinDeviation({ apexDeg, refractiveIndex: nYellow }); } catch { /* ditampilkan sebagai — */ }
  const spec = prismSpectrum({ apexDeg, incidenceDeg });
  $('pr-result').innerHTML = `
    <p class="verdict ${d.exits ? '' : 'warn'}">${d.exits
      ? `Sinar kuning dibelokkan ${fmt(d.deviationDeg)}° oleh prisma A=${fmt(apexDeg, 0)}°.`
      : esc(d.reason)}</p>
    <dl class="kv">
      <dt>Sudut bias permukaan 1 (r₁)</dt><dd>${fmt(d.r1)}°</dd>
      <dt>Sudut datang permukaan 2 (r₂)</dt><dd>${fmt(d.r2)}°</dd>
      <dt>Sudut keluar i₂</dt><dd>${d.exits ? `${fmt(d.emergenceDeg)}°` : '—'}</dd>
      <dt>Deviasi minimum (kuning)</dt><dd>${minDev ? `${fmt(minDev.deviationDeg)}° pada i₁=${fmt(minDev.incidenceDeg)}°` : '—'}</dd>
      <dt>Lebar spektrum merah–ungu</dt><dd>${spec.spreadDeg == null ? '—' : `${fmt(spec.spreadDeg)}°`}</dd>
    </dl>`;
  $('pr-spectrum').innerHTML = spectrumSVG({ apexDeg, incidenceDeg }).svg;
  return { d, spec };
}
['pr-apex', 'pr-incidence'].forEach((id) => $(id).addEventListener('input', renderPrism));
$('pr-save').addEventListener('click', () => {
  const apexDeg = Number($('pr-apex').value), incidenceDeg = Number($('pr-incidence').value);
  const { d, spec } = renderPrism();
  saveExperiment('prisma', { apexDeg, incidenceDeg },
    d.exits ? `Deviasi kuning ${fmt(d.deviationDeg)}°, spektrum selebar ${fmt(spec.spreadDeg)}°` : d.reason,
    'pr-save-name', `Prisma A=${fmt(apexDeg, 0)}° i₁=${fmt(incidenceDeg, 0)}°`);
});

/* ---------- Interferensi & kisi ---------- */

function waveParams() {
  return {
    wavelengthNm: Number($('wv-lambda').value),
    slitSeparationMm: Number($('wv-d').value),
    slitWidthMm: Number($('wv-a').value),
    screenDistanceM: Number($('wv-L').value),
  };
}
function renderWave() {
  const p = waveParams();
  $('wv-lambda-out').textContent = `${fmt(p.wavelengthNm, 0)} nm`;
  $('wv-d-out').textContent = `${fmt(p.slitSeparationMm)} mm`;
  $('wv-a-out').textContent = p.slitWidthMm === 0 ? '0 (celah ideal)' : `${fmt(p.slitWidthMm, 3)} mm`;
  $('wv-L-out').textContent = `${fmt(p.screenDistanceM, 1)} m`;
  const r = doubleSlit(p);
  $('wv-result').innerHTML = `
    <p class="verdict">Jarak antar frinji terang Δy = λL/d = ${fmt(r.fringeSpacingMm)} mm</p>
    <dl class="kv">
      <dt>Orde terang tertinggi |m|</dt><dd>${r.maxOrder.toLocaleString('id-ID')}</dd>
      <dt>Minimum difraksi pertama</dt><dd>${r.firstMinimumCm == null ? '— (a=0)' : `±${fmt(r.firstMinimumCm)} cm`}</dd>
      ${r.fringes.filter((f) => f.order >= 0).map((f) =>
        `<dt>Terang orde ${f.order}</dt><dd>${f.order === 0 ? '0 (pusat)' : `±${fmt(f.positionCm)} cm`}</dd>`).join('')}
    </dl>`;
  const halfWidthCm = Math.max(1, Math.min(12, (r.fringeSpacingMm / 10) * 6));
  drawFringePattern($('wv-chart'), { ...p, halfWidthCm });
  renderGrating(p.wavelengthNm);
  return r;
}
function renderGrating(wavelengthNm) {
  const linesPerMm = Number($('gr-lines').value);
  $('gr-lines-out').textContent = `${linesPerMm} garis/mm`;
  const g = diffractionGrating({ wavelengthNm, linesPerMm });
  $('gr-result').innerHTML = `
    <p class="verdict">Jarak antar garis d = ${fmt(g.spacingUm, 3)} µm — orde maks ${g.maxOrder}</p>
    <table class="data"><thead><tr><th>Orde m</th><th>Sudut θ</th></tr></thead>
    <tbody>${g.orders.map((o) => `<tr><td>${o.order}</td><td>${fmt(o.angleDeg)}°</td></tr>`).join('')}</tbody></table>
    <p class="hint">Kisi menyebar warna jauh lebih lebar daripada prisma — dasar spektrometer.</p>`;
}
['wv-lambda', 'wv-d', 'wv-a', 'wv-L', 'gr-lines'].forEach((id) => $(id).addEventListener('input', renderWave));
$('wv-save').addEventListener('click', () => {
  const p = waveParams();
  const r = doubleSlit(p);
  saveExperiment('interferensi', p,
    `Δy=${fmt(r.fringeSpacingMm)} mm pada λ=${fmt(p.wavelengthNm, 0)} nm`,
    'wv-save-name', `Celah ganda λ=${fmt(p.wavelengthNm, 0)} nm d=${fmt(p.slitSeparationMm)} mm`);
});

/* ---------- Dua lensa ---------- */

function comboParams() {
  return {
    f1: Number($('cb-f1').value), f2: Number($('cb-f2').value),
    separation: Number($('cb-sep').value), objectDistance: Number($('cb-s').value),
    objectHeight: Number($('cb-h').value),
  };
}
function renderCombo() {
  const p = comboParams();
  try {
    const r = twoLensSystem(p);
    $('cb-result').innerHTML = `
      <p class="verdict">Bayangan akhir ${r.nature.real ? 'nyata' : 'maya'}, ${r.nature.orientation},
        ${r.nature.size} — perbesaran total ${fmt(r.totalMagnification, 2)}×</p>
      <dl class="kv">
        <dt>Tahap 1: bayangan lensa 1</dt><dd>s₁′ = ${fmt(r.first.imageDistance)} cm, m₁ = ${fmt(r.first.magnification, 3)}×</dd>
        <dt>Benda bagi lensa 2</dt><dd>s₂ = ${fmt(r.objectDistance2)} cm${r.virtualObject ? ' (maya — bayangan 1 di belakang lensa 2)' : ''}</dd>
        <dt>Tahap 2: bayangan akhir</dt><dd>s₂′ = ${fmt(r.imageDistance)} cm dari lensa 2, m₂ = ${fmt(r.magnification2, 3)}×</dd>
        <dt>Tinggi bayangan akhir</dt><dd>${fmt(r.imageHeight)} cm</dd>
      </dl>`;
    $('cb-insights').innerHTML = r.virtualObject
      ? '<div class="insight warn">Benda maya bagi lensa 2: lensa 2 “menangkap” sinar sebelum bayangan 1 sempat terbentuk — persis cara okuler teleskop/mikroskop bekerja.</div>'
      : '<div class="insight">Bayangan antara terbentuk sebelum lensa 2, lalu diperbesar lagi oleh tahap kedua.</div>';
    return r;
  } catch (err) {
    $('cb-result').innerHTML = `<p class="verdict warn">${esc(err.message)}</p>`;
    $('cb-insights').innerHTML = '';
    return null;
  }
}
['cb-f1', 'cb-f2', 'cb-sep', 'cb-s', 'cb-h'].forEach((id) => $(id).addEventListener('input', renderCombo));
$('cb-save').addEventListener('click', () => {
  const p = comboParams();
  const r = renderCombo();
  if (!r) { toast('Perbaiki parameter dulu sebelum menyimpan.'); return; }
  saveExperiment('kombinasi', p,
    `Perbesaran total ${fmt(r.totalMagnification, 2)}×, bayangan akhir s₂′=${fmt(r.imageDistance)} cm`,
    'cb-save-name', `Dua lensa f₁=${fmt(p.f1)} f₂=${fmt(p.f2)}`);
});

/* ---------- Koleksi: muat / hapus / impor / ekspor ---------- */

$('col-list').addEventListener('click', (ev) => {
  const loadId = ev.target.dataset?.load;
  const deleteId = ev.target.dataset?.delete;
  if (deleteId) {
    const exp = collection.find((e) => e.id === deleteId);
    collection = collection.filter((e) => e.id !== deleteId);
    persist();
    toast(`Dihapus: ${exp?.name ?? deleteId}`);
    return;
  }
  if (!loadId) return;
  const exp = collection.find((e) => e.id === loadId);
  if (!exp) return;
  const p = exp.params;
  if (exp.type === 'lensa' || exp.type === 'cermin') {
    imagingState.element = exp.type === 'cermin' ? 'mirror' : 'lens';
    imagingState.kind = p.focalLength > 0 ? 1 : -1;
    imagingState.fAbs = Math.min(60, Math.abs(p.focalLength));
    imagingState.s = Math.min(120, p.objectDistance);
    imagingState.h = Math.min(20, p.objectHeight ?? 6);
    syncImagingControls(); renderImaging(); activateTab('imaging');
  } else if (exp.type === 'pembiasan') {
    const m1 = MATERIALS.reduce((b, m) => (Math.abs(m.n - p.n1) < Math.abs(b.n - p.n1) ? m : b));
    const m2 = MATERIALS.reduce((b, m) => (Math.abs(m.n - p.n2) < Math.abs(b.n - p.n2) ? m : b));
    $('rf-m1').value = m1.id; $('rf-m2').value = m2.id; $('rf-angle').value = p.incidenceDeg;
    renderRefraction(); activateTab('refraction');
  } else if (exp.type === 'prisma') {
    $('pr-apex').value = p.apexDeg; $('pr-incidence').value = p.incidenceDeg;
    renderPrism(); activateTab('refraction');
  } else if (exp.type === 'interferensi') {
    $('wv-lambda').value = p.wavelengthNm; $('wv-d').value = p.slitSeparationMm;
    $('wv-a').value = p.slitWidthMm ?? 0; $('wv-L').value = p.screenDistanceM;
    renderWave(); activateTab('wave');
  } else if (exp.type === 'kombinasi') {
    $('cb-f1').value = p.f1; $('cb-f2').value = p.f2; $('cb-sep').value = p.separation;
    $('cb-s').value = p.objectDistance; $('cb-h').value = p.objectHeight ?? 2;
    renderCombo(); activateTab('combo');
  }
  toast(`Dimuat: ${exp.name}`);
});
['col-search', 'col-type', 'col-sort'].forEach((id) => $(id).addEventListener('input', renderCollection));
$('col-export-json').addEventListener('click', () => {
  download('optikku-eksperimen.json', JSON.stringify(collection, null, 2), 'application/json');
  toast(`Diekspor ${collection.length} eksperimen (JSON).`);
});
$('col-export-csv').addEventListener('click', () => {
  download('optikku-eksperimen.csv', experimentsToCSV(collection), 'text/csv');
  toast(`Diekspor ${collection.length} eksperimen (CSV).`);
});
$('col-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const imported = parseExperimentsJSON(await file.text());
    const known = new Set(collection.map((x) => x.id));
    const fresh = imported.filter((x) => !known.has(x.id));
    collection.push(...fresh);
    persist();
    toast(`Impor selesai: ${fresh.length} baru, ${imported.length - fresh.length} duplikat dilewati.`);
  } catch (err) { toast(`Impor gagal: ${err.message}`); }
});

/* ---------- Inisialisasi ---------- */

syncImagingControls();
renderImaging();
renderRefraction();
renderPrism();
renderWave();
renderCombo();
renderCollection();
renderHeroStats();
