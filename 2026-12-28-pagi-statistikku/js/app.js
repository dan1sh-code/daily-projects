// StatistikKu — UI: kelola dataset (localStorage), deskriptif, uji hipotesis,
// korelasi/regresi, kalkulator sampel & proporsi.
import {
  describe, parseNumbers, parseCsv, toCsv, oneSampleT, welchT, pairedT,
  anova, chiSquareIndependence, pearson, spearman, linearRegression,
  meanCI, wilsonCI, sampleSizeForProportion, effectLabel, correlationLabel, mean,
} from './stats.js';
import { drawHistogram, drawBoxplots, drawScatter } from './charts.js';

const KEY = 'statistikku.v1';
const $ = (id) => document.getElementById(id);
const fmt = (x, d = 3) => (Number.isFinite(x)
  ? Number(x.toFixed(d)).toLocaleString('id-ID', { maximumFractionDigits: d })
  : '—');
const fmtP = (p) => (!Number.isFinite(p) ? '—' : p < 0.001 ? '< 0,001' : fmt(p, 4));

const SAMPLES = [
  { name: 'Nilai Ujian Kelas A', data: [78, 82, 85, 90, 74, 88, 92, 81, 79, 84, 87, 76, 95, 83, 80, 86, 89, 77, 91, 84, 82, 88, 73, 85, 90] },
  { name: 'Nilai Ujian Kelas B', data: [70, 75, 72, 80, 68, 77, 74, 79, 71, 76, 73, 78, 69, 82, 74, 75, 77, 72, 80, 71] },
  { name: 'Jam Belajar per Minggu', data: [6, 8, 10, 12, 5, 9, 11, 7, 8, 10, 9, 6, 13, 9, 8, 10, 11, 7, 12, 9, 8, 10, 5, 9, 12] },
  { name: 'Waktu Tempuh (menit)', data: [25, 30, 28, 45, 32, 27, 31, 29, 35, 26, 33, 30, 52, 28, 31, 29, 34, 27, 36, 30] },
];

let state = load();
let activeId = state.datasets[0]?.id;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw?.datasets?.length) return raw;
  } catch { /* abaikan data rusak, mulai dari contoh */ }
  return { datasets: SAMPLES.map((s, i) => ({ id: `ds-${i}`, ...s })) };
}

const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const active = () => state.datasets.find((d) => d.id === activeId) || state.datasets[0];
const uid = () => `ds-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function renderList() {
  const q = $('search').value.trim().toLowerCase();
  const list = $('dataset-list');
  list.innerHTML = '';
  const shown = state.datasets.filter((d) => d.name.toLowerCase().includes(q));
  if (!shown.length) {
    list.innerHTML = '<li class="empty">Tidak ada dataset yang cocok.</li>';
  }
  for (const ds of shown) {
    const li = document.createElement('li');
    li.className = ds.id === activeId ? 'active' : '';
    li.innerHTML = `<span class="name"></span><span class="meta">n=${ds.data.length} · x̄=${fmt(mean(ds.data), 1)}</span>
      <button class="icon-btn" data-act="dup" title="Gandakan">⧉</button>
      <button class="icon-btn" data-act="del" title="Hapus">🗑</button>`;
    li.querySelector('.name').textContent = ds.name;
    li.addEventListener('click', (e) => {
      const act = e.target.dataset?.act;
      if (act === 'del') {
        if (state.datasets.length === 1) return flash('data-msg', 'Minimal harus ada satu dataset.', true);
        state.datasets = state.datasets.filter((d) => d.id !== ds.id);
        if (activeId === ds.id) activeId = state.datasets[0].id;
        save(); renderAll();
      } else if (act === 'dup') {
        const copy = { id: uid(), name: `${ds.name} (salinan)`, data: [...ds.data] };
        state.datasets.push(copy); activeId = copy.id; save(); renderAll();
      } else {
        activeId = ds.id; renderAll();
      }
    });
    list.appendChild(li);
  }
  // Pilihan dataset pembanding / Y regresi.
  for (const sel of [$('other-ds'), $('reg-y')]) {
    const prev = sel.value;
    sel.innerHTML = '';
    for (const ds of state.datasets) {
      const opt = document.createElement('option');
      opt.value = ds.id; opt.textContent = ds.name;
      sel.appendChild(opt);
    }
    sel.value = state.datasets.some((d) => d.id === prev) ? prev
      : (state.datasets.find((d) => d.id !== activeId)?.id || activeId);
  }
}

function flash(id, text, isError = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('error', isError);
  setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 4000);
}

function renderEditor() {
  const ds = active();
  if (!ds) return;
  if (document.activeElement !== $('ds-name')) $('ds-name').value = ds.name;
  if (document.activeElement !== $('ds-data')) $('ds-data').value = ds.data.join(', ');
  $('ds-meta').textContent = `n = ${ds.data.length}`;
}

function statCard(k, v, s = '') {
  return `<div class="stat-card"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
}

function renderDescriptive() {
  const ds = active();
  const d = ds ? describe(ds.data) : null;
  const grid = $('desc-grid');
  if (!d) {
    grid.innerHTML = '<p class="empty">Dataset kosong — masukkan angka di kotak data di atas.</p>';
    $('desc-insight').textContent = '';
    return;
  }
  const ci = meanCI(ds.data);
  grid.innerHTML = [
    statCard('Rata-rata (x̄)', fmt(d.mean), ci ? `IK 95%: ${fmt(ci.lo)} – ${fmt(ci.hi)}` : ''),
    statCard('Median', fmt(d.median), `Q1 ${fmt(d.q1)} · Q3 ${fmt(d.q3)}`),
    statCard('Modus', d.mode.values.length ? d.mode.values.map((v) => fmt(v)).join(', ') : '—',
      d.mode.values.length ? `muncul ${d.mode.count}×` : 'semua unik'),
    statCard('Simpangan baku (s)', fmt(d.stdev), `varians ${fmt(d.variance)}`),
    statCard('Min – Maks', `${fmt(d.min)} – ${fmt(d.max)}`, `rentang ${fmt(d.range)}`),
    statCard('IQR', fmt(d.iqr), `pagar ${fmt(d.loFence)} s.d. ${fmt(d.hiFence)}`),
    statCard('Koef. variasi', `${fmt(d.cv, 1)}%`, d.cv < 15 ? 'relatif homogen' : d.cv < 30 ? 'cukup beragam' : 'sangat beragam'),
    statCard('Skewness', fmt(d.skewness), Math.abs(d.skewness) < 0.5 ? 'cukup simetris' : d.skewness > 0 ? 'miring ke kanan' : 'miring ke kiri'),
    statCard('Kurtosis (excess)', fmt(d.kurtosis), d.kurtosis > 1 ? 'ekor berat' : d.kurtosis < -1 ? 'ekor ringan' : 'mendekati normal'),
    statCard('Outlier (1,5·IQR)', d.outliers.length ? d.outliers.map((v) => fmt(v)).join(', ') : 'tidak ada'),
  ].join('');

  const notes = [];
  if (d.mean > d.median * 1.05 && d.skewness > 0.5) {
    notes.push(`Rata-rata (${fmt(d.mean)}) tertarik ke atas oleh nilai besar — median (${fmt(d.median)}) lebih mewakili nilai tipikal.`);
  } else if (d.mean < d.median * 0.95 && d.skewness < -0.5) {
    notes.push(`Rata-rata (${fmt(d.mean)}) tertarik ke bawah oleh nilai kecil — median (${fmt(d.median)}) lebih mewakili nilai tipikal.`);
  } else {
    notes.push(`Rata-rata dan median berdekatan (${fmt(d.mean)} vs ${fmt(d.median)}) — distribusi cukup simetris.`);
  }
  if (d.outliers.length) notes.push(`Ada ${d.outliers.length} outlier menurut aturan 1,5·IQR: ${d.outliers.map((v) => fmt(v)).join(', ')}. Periksa apakah itu kesalahan input sebelum membuangnya.`);
  if (d.n < 15) notes.push(`n = ${d.n} masih kecil — interval kepercayaan lebar dan uji hipotesis kurang bertenaga (power rendah).`);
  $('desc-insight').textContent = `💡 ${notes.join(' ')}`;

  drawHistogram($('chart-hist'), ds.data, {
    bins: Number($('bins').value) || 0,
    showNormal: $('show-normal').checked,
  });
  drawBoxplots($('chart-box'), state.datasets.map((x) => ({ label: x.name, data: x.data })));
}

function verdictHtml(p, alpha, rejectText, keepText) {
  const reject = p < alpha;
  return `<div class="verdict ${reject ? 'reject' : 'keep'}">
    ${reject ? '✅ Tolak H₀' : '⏸ Gagal menolak H₀'} pada α = ${String(alpha).replace('.', ',')}
    (p = ${fmtP(p)}). ${reject ? rejectText : keepText}</div>`;
}

const kvTable = (rows) => `<table class="kv">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;

function runTest() {
  const kind = $('test-kind').value;
  const alpha = Number($('alpha').value);
  const ds = active();
  const other = state.datasets.find((d) => d.id === $('other-ds').value);
  const out = $('test-result');
  let html = '';

  if (kind === 'one') {
    const mu0 = Number($('mu0').value);
    const r = oneSampleT(ds.data, mu0);
    if (!r) return out.innerHTML = '<p class="empty">Butuh minimal 2 data.</p>';
    html = verdictHtml(r.p, alpha,
      `Rata-rata ${ds.name} (${fmt(r.mean)}) berbeda nyata dari μ₀ = ${fmt(mu0)}.`,
      `Belum cukup bukti rata-rata berbeda dari μ₀ = ${fmt(mu0)}.`)
      + kvTable([
        ['t hitung', fmt(r.t)], ['Derajat bebas', r.df], ['p-value (dua sisi)', fmtP(r.p)],
        ['Rata-rata sampel', fmt(r.mean)], ['Simpangan baku', fmt(r.sd)],
        ['IK 95% rata-rata', `${fmt(r.ci95[0])} – ${fmt(r.ci95[1])}`],
        ['Ukuran efek (Cohen d)', `${fmt(r.cohenD)} (${effectLabel(r.cohenD)})`],
      ]);
  } else if (kind === 'welch' || kind === 'paired') {
    if (!other || other.id === ds.id) return out.innerHTML = '<p class="empty">Pilih dataset pembanding yang berbeda.</p>';
    const r = kind === 'welch' ? welchT(ds.data, other.data) : pairedT(ds.data, other.data);
    if (!r) return out.innerHTML = '<p class="empty">Tiap dataset butuh minimal 2 data.</p>';
    const diff = kind === 'welch' ? r.diff : r.mean;
    html = verdictHtml(r.p, alpha,
      `Ada perbedaan nyata antara ${ds.name} dan ${other.name} (selisih ${fmt(diff)}).`,
      `Belum cukup bukti perbedaan antara ${ds.name} dan ${other.name}.`)
      + kvTable([
        ['t hitung', fmt(r.t)], ['Derajat bebas', fmt(r.df, 1)], ['p-value (dua sisi)', fmtP(r.p)],
        ...(kind === 'welch'
          ? [['Rata-rata A / B', `${fmt(r.meanA)} / ${fmt(r.meanB)}`], ['n A / n B', `${r.nA} / ${r.nB}`]]
          : [['Rata-rata selisih', fmt(r.mean)], ['Pasangan (n)', r.n]]),
        ['IK 95% selisih', `${fmt(r.ci95[0])} – ${fmt(r.ci95[1])}`],
        ['Ukuran efek (Cohen d)', `${fmt(r.cohenD)} (${effectLabel(r.cohenD)})`],
      ]);
  } else if (kind === 'anova') {
    const r = anova(state.datasets.map((d) => d.data));
    if (!r) return out.innerHTML = '<p class="empty">Butuh minimal 2 dataset berisi ≥2 data.</p>';
    html = verdictHtml(r.p, alpha,
      'Minimal ada satu rata-rata grup yang berbeda nyata — lanjutkan dengan uji post-hoc (mis. Tukey) untuk tahu yang mana.',
      'Belum cukup bukti rata-rata antar-grup berbeda.')
      + kvTable([
        ['F hitung', fmt(r.f)], ['df antar / dalam grup', `${r.dfB} / ${r.dfW}`],
        ['p-value', fmtP(r.p)], ['SS antar / dalam', `${fmt(r.ssBetween)} / ${fmt(r.ssWithin)}`],
        ['η² (eta kuadrat)', `${fmt(r.etaSquared)} (${fmt(r.etaSquared * 100, 1)}% varians dijelaskan grup)`],
        ['Rata-rata per grup', state.datasets.map((d, i) => `${d.name}: ${fmt(r.groupMeans[i])}`).join(' · ')],
      ]);
  } else if (kind === 'chi') {
    const table = $('chi-input').value.trim().split(/\n+/)
      .map((line) => parseNumbers(line)).filter((r) => r.length);
    const r = chiSquareIndependence(table);
    if (!r) return out.innerHTML = '<p class="empty">Tabel harus minimal 2×2.</p>';
    html = verdictHtml(r.p, alpha,
      'Ada hubungan (asosiasi) nyata antara baris dan kolom.',
      'Belum cukup bukti hubungan antara baris dan kolom.')
      + kvTable([
        ['χ² hitung', fmt(r.chi2)], ['Derajat bebas', r.df], ['p-value', fmtP(r.p)],
        ['Total observasi', r.total],
        ["Cramér's V", `${fmt(r.cramersV)} (${effectLabel(r.cramersV * 2)})`],
        ['Frekuensi harapan terkecil', fmt(r.minExpected, 1)
          + (r.lowExpected ? ' ⚠ < 5 — aproksimasi chi-square kurang andal, pertimbangkan uji Fisher' : '')],
        ['Tabel harapan', r.expected.map((row) => row.map((v) => fmt(v, 1)).join('  ')).join(' ⏎ ')],
      ]);
  }
  out.innerHTML = html;
}

function runRegression() {
  const ds = active();
  const other = state.datasets.find((d) => d.id === $('reg-y').value);
  const out = $('reg-result');
  if (!other || other.id === ds.id) return out.innerHTML = '<p class="empty">Pilih dataset Y yang berbeda dari X.</p>';
  const n = Math.min(ds.data.length, other.data.length);
  if (n < 3) return out.innerHTML = '<p class="empty">Butuh minimal 3 pasangan data.</p>';
  const xs = ds.data.slice(0, n), ys = other.data.slice(0, n);
  const r = pearson(xs, ys), rho = spearman(xs, ys), reg = linearRegression(xs, ys);
  out.innerHTML = kvTable([
    ['Pasangan data (n)', n + (ds.data.length !== other.data.length ? ' (dipotong ke yang terpendek)' : '')],
    ['Korelasi Pearson r', `${fmt(r.r)} — ${correlationLabel(r.r)} (p = ${fmtP(r.p)})`],
    ['Korelasi Spearman ρ', `${fmt(rho.rho)} (p = ${fmtP(rho.p)})`],
    ['Persamaan regresi', `ŷ = ${fmt(reg.intercept)} ${reg.slope >= 0 ? '+' : '−'} ${fmt(Math.abs(reg.slope))}·x`],
    ['R² / R² terkoreksi', `${fmt(reg.r2)} / ${fmt(reg.adjR2)} — ${fmt(reg.r2 * 100, 1)}% varians Y dijelaskan X`],
    ['RMSE (galat baku estimasi)', fmt(reg.rmse)],
    ['Uji kemiringan', `t = ${fmt(reg.tSlope)}, p = ${fmtP(reg.pSlope)}`],
  ]);
  drawScatter($('chart-scatter'), xs, ys, reg);
}

function download(filename, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function renderAll() { renderList(); renderEditor(); renderDescriptive(); }

// ---------- Event ----------
$('search').addEventListener('input', renderList);
$('btn-new').addEventListener('click', () => {
  const ds = { id: uid(), name: `Dataset ${state.datasets.length + 1}`, data: [] };
  state.datasets.push(ds); activeId = ds.id; save(); renderAll();
  $('ds-data').focus();
});
$('ds-name').addEventListener('input', (e) => { active().name = e.target.value; save(); renderList(); });
$('ds-data').addEventListener('input', (e) => {
  active().data = parseNumbers(e.target.value);
  save(); renderList(); renderDescriptive();
  $('ds-meta').textContent = `n = ${active().data.length}`;
});
$('btn-sort').addEventListener('click', () => {
  active().data.sort((a, b) => a - b); save(); renderAll();
});
$('btn-dedup').addEventListener('click', () => {
  const before = active().data.length;
  active().data = [...new Set(active().data)];
  save(); renderAll();
  flash('data-msg', `Duplikat dibuang: ${before - active().data.length} nilai.`);
});
$('btn-add-random').addEventListener('click', () => {
  // Box–Muller: 30 sampel normal μ=75, σ=10 dibulatkan 1 desimal.
  const gen = () => {
    const u = Math.random() || 1e-9, v = Math.random();
    return Math.round((75 + 10 * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)) * 10) / 10;
  };
  active().data.push(...Array.from({ length: 30 }, gen));
  save(); renderAll();
  flash('data-msg', '30 data normal acak (μ=75, σ=10) ditambahkan.');
});
$('btn-download-csv').addEventListener('click', () => {
  const ds = active();
  download(`${ds.name.replace(/[^\w-]+/g, '_')}.csv`, toCsv([ds.name], { [ds.name]: ds.data }), 'text/csv');
});
$('btn-csv').addEventListener('click', () => {
  const { headers, columns } = parseCsv($('csv-input').value);
  const usable = headers.filter((h) => columns[h].length >= 2);
  if (!usable.length) return flash('csv-msg', 'Tidak ada kolom numerik yang bisa diimpor.', true);
  for (const h of usable) state.datasets.push({ id: uid(), name: h, data: columns[h] });
  activeId = state.datasets[state.datasets.length - 1].id;
  save(); renderAll();
  flash('csv-msg', `${usable.length} dataset diimpor dari CSV.`);
});
$('btn-sample').addEventListener('click', () => {
  state = { datasets: SAMPLES.map((s) => ({ id: uid(), name: s.name, data: [...s.data] })) };
  activeId = state.datasets[0].id; save(); renderAll();
});
$('btn-export-all').addEventListener('click', () => {
  download('statistikku-dataset.json', JSON.stringify(state, null, 2), 'application/json');
});
$('file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const datasets = (parsed.datasets || []).filter((d) => d && Array.isArray(d.data))
      .map((d) => ({ id: uid(), name: String(d.name || 'Dataset'), data: d.data.map(Number).filter(Number.isFinite) }));
    if (!datasets.length) throw new Error('kosong');
    state = { datasets }; activeId = datasets[0].id; save(); renderAll();
    flash('data-msg', `${datasets.length} dataset diimpor.`);
  } catch {
    flash('data-msg', 'File JSON tidak valid / bukan ekspor StatistikKu.', true);
  }
  e.target.value = '';
});
$('bins').addEventListener('input', renderDescriptive);
$('show-normal').addEventListener('change', renderDescriptive);
$('test-kind').addEventListener('change', () => {
  const kind = $('test-kind').value;
  $('wrap-mu0').hidden = kind !== 'one';
  $('wrap-other').hidden = !(kind === 'welch' || kind === 'paired');
  $('wrap-chi').hidden = kind !== 'chi';
});
$('btn-run-test').addEventListener('click', runTest);
$('btn-run-reg').addEventListener('click', runRegression);
$('btn-ss').addEventListener('click', () => {
  const margin = Number($('ss-margin').value) / 100;
  const pop = Number($('ss-pop').value) || 0;
  if (!(margin > 0)) return $('ss-result').textContent = 'Margin harus > 0%.';
  const n = sampleSizeForProportion(margin, 0.95, 0.5, pop);
  $('ss-result').textContent = `Butuh minimal ${n.toLocaleString('id-ID')} responden (kepercayaan 95%, p=0,5${pop ? `, populasi ${pop.toLocaleString('id-ID')} dengan koreksi populasi terbatas` : ''}).`;
});
$('btn-wilson').addEventListener('click', () => {
  const k = Number($('wilson-k').value), n = Number($('wilson-n').value);
  const r = wilsonCI(k, n);
  $('wilson-result').textContent = r
    ? `Proporsi ${fmt(r.p * 100, 1)}% — IK 95% Wilson: ${fmt(r.lo * 100, 1)}% s.d. ${fmt(r.hi * 100, 1)}%.`
    : 'n harus lebih dari 0.';
});
window.addEventListener('resize', () => renderDescriptive());

renderAll();
runTest();
runRegression();
