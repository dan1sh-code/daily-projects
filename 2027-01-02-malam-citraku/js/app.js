/* CitraKu UI — pipeline builder di atas CitraCore. */
'use strict';
const C = window.CitraCore;
const $ = id => document.getElementById(id);
const LS_KEY = 'citraku-eksperimen';

/* definisi parameter per operasi: [namaParam, min, maks, langkah, default, format] */
const PARAMS = {
  clahe: ['clip', 0.5, 6, 0.1, 2, v => 'clip ' + v],
  gamma: ['g', 0.2, 3, 0.05, 0.6, v => 'γ ' + v],
  blur: ['sigma', 0.4, 4, 0.1, 1.4, v => 'σ ' + v],
  median: ['size', 3, 5, 2, 3, v => v + '×' + v],
  threshold: ['t', 0, 255, 1, 128, v => 't=' + v],
  adaptif: ['C', 0, 30, 1, 7, v => 'C=' + v],
  erosi: ['size', 3, 5, 2, 3, v => v + '×' + v],
  dilasi: ['size', 3, 5, 2, 3, v => v + '×' + v],
  opening: ['size', 3, 5, 2, 3, v => v + '×' + v],
  closing: ['size', 3, 5, 2, 3, v => v + '×' + v],
  gradienMorf: ['size', 3, 5, 2, 3, v => v + '×' + v],
  saltPepper: ['amount', 0.01, 0.3, 0.01, 0.06, v => Math.round(v * 100) + '%'],
  noiseGaussian: ['sigma', 2, 60, 1, 18, v => 'σ ' + v],
};
const PRESETS = {
  tepi: [{ op: 'blur', params: { sigma: 1.2 } }, { op: 'sobel', params: {} }, { op: 'stretch', params: {} }],
  dokumen: [{ op: 'adaptif', params: { radius: 12, C: 8 } }, { op: 'opening', params: { size: 3 } }, { op: 'invert', params: {} }],
  segmentasi: [{ op: 'blur', params: { sigma: 1.4 } }, { op: 'otsu', params: {} }, { op: 'opening', params: { size: 3 } }, { op: 'closing', params: { size: 3 } }],
  denoise: [{ op: 'saltPepper', params: { amount: 0.08, seed: 7 } }, { op: 'median', params: { size: 3 } }],
};

let source = C.pattern('objek', 320, 240);
let steps = PRESETS.segmentasi.map(s => ({ ...s, params: { ...s.params } }));

function drawGray(canvas, img) {
  canvas.width = img.w; canvas.height = img.h;
  canvas.getContext('2d').putImageData(new ImageData(C.toRGBA(img), img.w, img.h), 0, 0);
}
function drawHist(a, b) {
  const cv = $('cvHist'), ctx = cv.getContext('2d');
  const ha = C.histogram(a), hb = C.histogram(b);
  const peak = Math.max(...ha, ...hb, 1);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const bar = (hist, color) => {
    ctx.fillStyle = color;
    for (let v = 0; v < 256; v++) {
      const hgt = Math.sqrt(hist[v] / peak) * (cv.height - 18); // skala akar: puncak tak menenggelamkan ekor
      ctx.fillRect(v / 256 * cv.width, cv.height - hgt, cv.width / 256, hgt);
    }
  };
  bar(ha, 'rgba(88,166,255,.55)');
  bar(hb, 'rgba(240,136,62,.65)');
  ctx.fillStyle = '#8b949e'; ctx.font = '11px system-ui';
  ctx.fillText('0', 2, 12); ctx.fillText('128', cv.width / 2 - 10, 12); ctx.fillText('255', cv.width - 26, 12);
}
function fmt(n, d = 1) { return Number.isFinite(n) ? n.toFixed(d) : '∞'; }
function render() {
  const t0 = performance.now();
  const out = C.applyPipeline(source, steps);
  const ms = performance.now() - t0;
  drawGray($('cvOrig'), source);
  const lab = C.labelComponents(C.threshold(out, 127), 8);
  if ($('showLabels').checked) {
    const cv = $('cvOut'); cv.width = out.w; cv.height = out.h;
    cv.getContext('2d').putImageData(new ImageData(C.colorizeLabels(lab, out.w, out.h), out.w, out.h), 0, 0);
  } else drawGray($('cvOut'), out);
  drawHist(source, out);
  const sa = C.stats(source), sb = C.stats(out);
  $('metrics').innerHTML = `<table>
    <tr><th></th><th>Asli</th><th>Hasil</th></tr>
    <tr><td>Rerata</td><td>${fmt(sa.mean)}</td><td>${fmt(sb.mean)}</td></tr>
    <tr><td>Simpangan baku</td><td>${fmt(sa.std)}</td><td>${fmt(sb.std)}</td></tr>
    <tr><td>Min–maks</td><td>${sa.min}–${sa.max}</td><td>${sb.min}–${sb.max}</td></tr>
    <tr><td>Median</td><td>${sa.median}</td><td>${sb.median}</td></tr>
    <tr><td>Entropi (bit)</td><td>${fmt(sa.entropy, 2)}</td><td>${fmt(sb.entropy, 2)}</td></tr>
    <tr><td>Ambang Otsu</td><td>${C.otsu(sa.hist)}</td><td>${C.otsu(sb.hist)}</td></tr>
    <tr><td>PSNR vs asli</td><td colspan="2">${fmt(C.psnr(source, out), 2)} dB</td></tr></table>`;
  const top = lab.components.slice(0, 8);
  $('components').innerHTML = lab.count
    ? `<p class="hint">${lab.count} komponen; terbesar:</p><table>
       <tr><th>#</th><th>Luas (px)</th><th>Centroid</th><th>Kotak batas</th></tr>
       ${top.map(c => `<tr><td>${c.id}</td><td>${c.area}</td>
         <td>(${fmt(c.centroid.x, 0)}, ${fmt(c.centroid.y, 0)})</td>
         <td>${c.minX},${c.minY} – ${c.maxX},${c.maxY}</td></tr>`).join('')}</table>`
    : '<p class="hint">Tidak ada piksel terang (&gt;127) pada hasil.</p>';
  $('status').textContent = `${source.w}×${source.h} px · ${steps.length} langkah · diproses ${ms.toFixed(1)} ms`;
  renderSteps();
}
function renderSteps() {
  $('emptySteps').style.display = steps.length ? 'none' : '';
  $('steps').innerHTML = steps.map((s, i) => {
    const p = Object.entries(s.params).map(([k, v]) => `${k}=${v}`).join(' ');
    return `<li><strong>${C.OPS[s.op].label}</strong> <code>${p}</code>
      <span class="ops">
        <button data-act="up" data-i="${i}" title="Naik">↑</button>
        <button data-act="down" data-i="${i}" title="Turun">↓</button>
        <button data-act="del" data-i="${i}" title="Hapus">✕</button>
      </span></li>`;
  }).join('');
}
$('steps').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.dataset.i;
  if (b.dataset.act === 'del') steps.splice(i, 1);
  else if (b.dataset.act === 'up' && i > 0) [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
  else if (b.dataset.act === 'down' && i < steps.length - 1) [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
  render();
});

/* --- kontrol operasi & parameter --- */
const opSel = $('op');
opSel.innerHTML = Object.entries(C.OPS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
function syncParam() {
  const def = PARAMS[opSel.value], wrap = $('paramWrap');
  if (!def) { wrap.style.visibility = 'hidden'; return; }
  wrap.style.visibility = '';
  const [, min, max, step, dflt, label] = def;
  const slider = $('param');
  Object.assign(slider, { min, max, step, value: dflt });
  $('paramVal').textContent = label(dflt);
}
opSel.addEventListener('change', syncParam);
$('param').addEventListener('input', () => {
  const def = PARAMS[opSel.value];
  if (def) $('paramVal').textContent = def[5](+$('param').value);
});
$('addStep').addEventListener('click', () => {
  const def = PARAMS[opSel.value], params = {};
  if (def) params[def[0]] = +$('param').value;
  if (opSel.value === 'adaptif') params.radius = 12;
  steps.push({ op: opSel.value, params });
  render();
});
document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
  steps = PRESETS[b.dataset.preset].map(s => ({ ...s, params: { ...s.params } }));
  if (b.dataset.preset === 'dokumen') { $('pattern').value = 'dokumen'; source = C.pattern('dokumen', 320, 240); }
  if (b.dataset.preset === 'segmentasi') { $('pattern').value = 'objek'; source = C.pattern('objek', 320, 240); }
  render();
}));
$('clearSteps').addEventListener('click', () => { steps = []; render(); });
$('showLabels').addEventListener('change', render);

/* --- sumber citra --- */
$('pattern').addEventListener('change', () => { source = C.pattern($('pattern').value, 320, 240); render(); });
$('upload').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 512 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
    source = C.fromRGBA(ctx.getImageData(0, 0, w, h).data, w, h);
    URL.revokeObjectURL(img.src);
    render();
  };
  img.onerror = () => { $('status').textContent = 'Gagal membaca gambar itu — coba file lain.'; };
  img.src = URL.createObjectURL(file);
});

/* --- eksperimen tersimpan (localStorage) --- */
const loadExps = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch { return {}; } };
function refreshExpList() {
  $('expList').innerHTML = '<option value="">— eksperimen tersimpan —</option>' +
    Object.keys(loadExps()).map(n => `<option>${n.replace(/</g, '&lt;')}</option>`).join('');
}
$('saveExp').addEventListener('click', () => {
  const name = $('expName').value.trim() || ('Eksperimen ' + new Date().toLocaleTimeString('id-ID'));
  const exps = loadExps();
  exps[name] = { pattern: $('pattern').value, steps };
  localStorage.setItem(LS_KEY, JSON.stringify(exps));
  refreshExpList(); $('status').textContent = 'Tersimpan: ' + name;
});
$('loadExp').addEventListener('click', () => {
  const exp = loadExps()[$('expList').value]; if (!exp) return;
  $('pattern').value = exp.pattern; source = C.pattern(exp.pattern, 320, 240);
  steps = exp.steps; render();
});
$('delExp').addEventListener('click', () => {
  const exps = loadExps(); delete exps[$('expList').value];
  localStorage.setItem(LS_KEY, JSON.stringify(exps)); refreshExpList();
});
$('exportPng').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'citraku-hasil.png';
  a.href = $('cvOut').toDataURL('image/png');
  a.click();
});

syncParam(); refreshExpList(); render();
