import {
  parseFormula, molarMass, composition, hillFormula, subscript,
  empiricalFromPercent, molecularFormula, balanceEquation, limitingReagent,
  percentYield, atomEconomy, dilution, titrationPH, titrationSummary,
  titrationCurve, ChemError,
} from './chemistry.js';
import { ELEMENTS, BY_SYMBOL, CATEGORIES } from './elements.js';

const $ = id => document.getElementById(id);
const fmt = (n, d = 2) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let visuals = null;
try { visuals = await import('./visuals.js'); } catch { /* visualisasi opsional */ }

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
function showError(id, err) {
  const el = $(id);
  if (!err) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.textContent = err instanceof ChemError ? err.message : 'Terjadi kesalahan: ' + err.message;
}

/* ---------- Tab ---------- */
document.querySelectorAll('.tabs button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.panel').forEach(p =>
      p.classList.toggle('active', p.id === 'tab-' + btn.dataset.tab));
  });
});
function openTab(name) {
  document.querySelector(`.tabs button[data-tab="${name}"]`).click();
}

/* ---------- Reaksi & stoikiometri ---------- */
const REACTION_PRESETS = [
  ['Pembakaran metana', 'CH4 + O2 -> CO2 + H2O'],
  ['Fotosintesis', 'CO2 + H2O -> C6H12O6 + O2'],
  ['Proses Haber', 'N2 + H2 -> NH3'],
  ['Termit', 'Fe2O3 + Al -> Al2O3 + Fe'],
  ['Permanganat + HCl', 'KMnO4 + HCl -> KCl + MnCl2 + Cl2 + H2O'],
  ['Karbonat + asam', 'CaCO3 + HCl -> CaCl2 + CO2 + H2O'],
  ['Fermentasi glukosa', 'C6H12O6 -> C2H5OH + CO2'],
  ['Perkaratan besi', 'Fe + O2 + H2O -> Fe(OH)3'],
  ['Pembakaran propana', 'C3H8 + O2 -> CO2 + H2O'],
  ['Aluminium sulfat', 'Al(OH)3 + H2SO4 -> Al2(SO4)3 + H2O'],
];
let balanced = null;

$('eq-presets').innerHTML = REACTION_PRESETS.map(([name, eq], i) =>
  `<button data-preset="${i}" title="${esc(eq)}">${esc(name)}</button>`).join('');
$('eq-presets').addEventListener('click', e => {
  const i = e.target.dataset.preset;
  if (i == null) return;
  $('eq-input').value = REACTION_PRESETS[i][1];
  runBalance();
});

function runBalance() {
  showError('eq-error', null);
  try {
    balanced = balanceEquation($('eq-input').value);
  } catch (err) {
    balanced = null;
    $('eq-result').innerHTML = '';
    $('stoich-card').hidden = true;
    showError('eq-error', err);
    return;
  }
  const b = balanced;
  const species = [...b.reactants, ...b.products];
  const checkRows = b.check.map(c =>
    `<tr><td>${c.element} · ${BY_SYMBOL.get(c.element).name}</td><td>${c.left}</td><td>${c.right}</td>
     <td><span class="badge ok">seimbang</span></td></tr>`).join('');
  const massRows = species.map((f, j) => {
    const mm = molarMass(parseFormula(f));
    return `<tr><td>${j < b.reactants.length ? 'pereaksi' : 'produk'}</td>
      <td>${b.coefficients[j]} ${subscript(f)}</td><td>${fmt(mm)} g/mol</td>
      <td>${fmt(mm * b.coefficients[j])} g</td></tr>`;
  }).join('');
  $('eq-result').innerHTML = `
    <div class="equation">${esc(b.text)}</div>
    <div class="two-col">
      <div><h3>Cek atom</h3><table><tr><th>Unsur</th><th>Kiri</th><th>Kanan</th><th></th></tr>${checkRows}</table></div>
      <div><h3>Massa molar spesi</h3><table><tr><th>Peran</th><th>Spesi</th><th>Mr</th><th>× koefisien</th></tr>${massRows}</table></div>
    </div>`;
  // Siapkan panel stoikiometri
  $('stoich-card').hidden = false;
  $('stoich-inputs').innerHTML = b.reactants.map((f, j) =>
    `<label class="field">Massa ${subscript(f)} tersedia (g)
       <input type="number" min="0" step="any" data-stoich="${j}" placeholder="berlebih"></label>`).join('');
  $('yield-product').innerHTML = b.products.map((f, j) =>
    `<option value="${j}">${subscript(f)}</option>`).join('');
  $('stoich-result').innerHTML = '';
  showError('stoich-error', null);
}
$('eq-balance').addEventListener('click', runBalance);
$('eq-input').addEventListener('keydown', e => { if (e.key === 'Enter') runBalance(); });

$('stoich-run').addEventListener('click', () => {
  showError('stoich-error', null);
  if (!balanced) return;
  try {
    const grams = balanced.reactants.map((_, j) => {
      const v = document.querySelector(`[data-stoich="${j}"]`).value;
      return v === '' ? null : parseFloat(v.replace(',', '.'));
    });
    const res = limitingReagent(balanced, grams);
    const productIdx = parseInt($('yield-product').value, 10);
    const productRow = res.rows[balanced.reactants.length + productIdx];
    const eco = atomEconomy(balanced, productIdx);
    const actual = parseFloat($('yield-actual').value.replace(',', '.'));
    const rows = res.rows.map(r => `<tr class="${r.isLimiting ? 'limiting' : ''}">
      <td>${r.isReactant ? 'pereaksi' : 'produk'} ${r.isLimiting ? '<span class="badge bad">pembatas</span>' : ''}</td>
      <td>${r.coefficient} ${subscript(r.formula)}</td>
      <td>${r.initialGrams == null ? 'berlebih' : fmt(r.initialGrams) + ' g'}</td>
      <td>${r.isReactant ? '−' : '+'}${fmt(r.reactedGrams)} g</td>
      <td>${r.finalGrams == null ? '—' : fmt(r.finalGrams) + ' g'}</td>
      <td>${fmt(r.moles, 4)} mol</td></tr>`).join('');
    $('stoich-result').innerHTML = `
      <div class="kpi-row">
        <div class="kpi"><strong>${subscript(balanced.reactants[res.limitingIndex])}</strong><small>pereaksi pembatas</small></div>
        <div class="kpi"><strong>${fmt(productRow.finalGrams)} g</strong><small>hasil teoretis ${subscript(productRow.formula)}</small></div>
        <div class="kpi"><strong>${fmt(eco, 1)}%</strong><small>ekonomi atom ke ${subscript(productRow.formula)}</small></div>
        ${actual > 0 ? `<div class="kpi"><strong>${fmt(percentYield(actual, productRow.finalGrams), 1)}%</strong><small>rendemen aktual (${fmt(actual)} g)</small></div>` : ''}
      </div>
      <table><tr><th>Peran</th><th>Spesi</th><th>Awal</th><th>Berubah</th><th>Akhir</th><th>Mol bereaksi/terbentuk</th></tr>${rows}</table>
      <p class="hint">Ekonomi atom rendah berarti banyak massa pereaksi berakhir jadi produk samping —
        pertimbangan penting di kimia hijau, terpisah dari rendemen.</p>`;
  } catch (err) { showError('stoich-error', err); }
});

/* ---------- Rumus & komposisi ---------- */
const FORMULA_PRESETS = ['H2O', 'C6H12O6', 'Ca(OH)2', 'CuSO4·5H2O', 'H2SO4', 'C8H10N4O2', 'Al2(SO4)3', 'Fe4[Fe(CN)6]3'];
$('formula-presets').innerHTML = FORMULA_PRESETS.map(f =>
  `<button data-formula="${esc(f)}">${subscript(f)}</button>`).join('');
$('formula-presets').addEventListener('click', e => {
  if (!e.target.dataset.formula) return;
  $('formula-input').value = e.target.dataset.formula;
  runFormula();
});

function runFormula() {
  showError('formula-error', null);
  try {
    const counts = parseFormula($('formula-input').value);
    const comp = composition(counts);
    const atoms = [...counts.values()].reduce((a, b) => a + b, 0);
    const visual = visuals ? visuals.compositionDonut(comp)
      : comp.map(c => `<div class="bar-row"><span>${c.symbol} · ${c.name}</span>
          <span class="bar-track"><span class="bar-fill" style="display:block;width:${c.percent}%;background:var(--teal)"></span></span>
          <strong>${fmt(c.percent)}%</strong></div>`).join('');
    $('formula-result').innerHTML = `
      <div class="kpi-row">
        <div class="kpi"><strong>${subscript(hillFormula(counts))}</strong><small>rumus Hill</small></div>
        <div class="kpi"><strong>${fmt(molarMass(counts))} g/mol</strong><small>massa molar</small></div>
        <div class="kpi"><strong>${atoms}</strong><small>atom per satuan rumus</small></div>
        <div class="kpi"><strong>${counts.size}</strong><small>unsur berbeda</small></div>
      </div>${visual}`;
  } catch (err) { $('formula-result').innerHTML = ''; showError('formula-error', err); }
}
$('formula-run').addEventListener('click', runFormula);
$('formula-input').addEventListener('keydown', e => { if (e.key === 'Enter') runFormula(); });

$('empirical-run').addEventListener('click', () => {
  showError('empirical-error', null);
  try {
    const percents = {};
    for (const line of $('empirical-input').value.split('\n')) {
      const m = line.trim().match(/^([A-Z][a-z]?)\s*[:=]?\s*([\d.,]+)\s*%?$/);
      if (line.trim() && !m) throw new ChemError(`Baris "${line.trim()}" tidak terbaca — format: "C 40.0".`);
      if (m) percents[m[1]] = parseFloat(m[2].replace(',', '.'));
    }
    const emp = empiricalFromPercent(percents);
    const mm = parseFloat($('empirical-mm').value.replace(',', '.'));
    let mol = '';
    if (mm > 0) {
      const mf = molecularFormula(emp, mm);
      mol = `<div class="kpi"><strong>${subscript(hillFormula(mf))}</strong>
             <small>rumus molekul (Mr ${fmt(molarMass(mf))} g/mol)</small></div>`;
    }
    $('empirical-result').innerHTML = `<div class="kpi-row">
      <div class="kpi"><strong>${subscript(hillFormula(emp))}</strong>
        <small>rumus empiris (Mr ${fmt(molarMass(emp))} g/mol)</small></div>${mol}</div>`;
  } catch (err) { $('empirical-result').innerHTML = ''; showError('empirical-error', err); }
});

$('dil-run').addEventListener('click', () => {
  showError('dil-error', null);
  const num = id => { const v = $(id).value; return v === '' ? null : parseFloat(v.replace(',', '.')); };
  try {
    const r = dilution(num('dil-c1'), num('dil-v1'), num('dil-c2'), num('dil-v2'));
    $('dil-result').textContent =
      `C₁=${fmt(r.c1, 4)} M · V₁=${fmt(r.v1)} mL · C₂=${fmt(r.c2, 4)} M · V₂=${fmt(r.v2)} mL`;
  } catch (err) { $('dil-result').textContent = ''; showError('dil-error', err); }
});

/* ---------- Titrasi ---------- */
function titrationConfig() {
  const [analyte, strength] = $('tit-analyte').value.split('-');
  return {
    analyte, strength,
    analyteConc: parseFloat($('tit-ca').value.replace(',', '.')) || 0.1,
    analyteVol: parseFloat($('tit-va').value.replace(',', '.')) || 25,
    titrantConc: parseFloat($('tit-ct').value.replace(',', '.')) || 0.1,
    pK: parseFloat($('tit-pk').value.replace(',', '.')) || 4.76,
  };
}
function runTitration() {
  const cfg = titrationConfig();
  $('tit-pk-wrap').style.display = cfg.strength === 'weak' ? '' : 'none';
  $('tit-titrant-note').textContent = cfg.analyte === 'acid'
    ? 'Titran: basa kuat (NaOH).' : 'Titran: asam kuat (HCl).';
  const sum = titrationSummary(cfg);
  const slider = $('tit-vol');
  slider.max = (sum.vEq * 2).toFixed(1);
  if (parseFloat(slider.value) > sum.vEq * 2) slider.value = 0;
  const v = parseFloat(slider.value);
  const pH = titrationPH(cfg, v);
  $('tit-vol-label').textContent = fmt(v, 1) + ' mL';
  $('titration-chart').innerHTML = visuals
    ? visuals.titrationChart(titrationCurve(cfg), sum.vEq, sum.pHEq, v, pH)
    : '<p class="hint">Modul visualisasi tidak termuat.</p>';
  const phase = v < sum.vEq * 0.98 ? 'sebelum ekuivalen'
    : v > sum.vEq * 1.02 ? 'sesudah ekuivalen' : 'di titik ekuivalen';
  $('titration-readout').innerHTML =
    `<span>pH sekarang <b>${fmt(pH)}</b></span><span>${phase}</span>
     <span>${fmt(v / sum.vEq * 100, 0)}% ternetralkan</span>`;
  const ind = sum.indicator;
  $('titration-summary').innerHTML = `
    <div class="kpi-row">
      <div class="kpi"><strong>${fmt(sum.vEq, 1)} mL</strong><small>volume ekuivalen</small></div>
      <div class="kpi"><strong>pH ${fmt(sum.pHEq)}</strong><small>di titik ekuivalen</small></div>
      <div class="kpi"><strong>pH ${fmt(sum.pHHalf)}</strong><small>setengah ekuivalen${cfg.strength === 'weak' ? (cfg.analyte === 'acid' ? ' (= pKa)' : ' (= 14 − pKb)') : ''}</small></div>
      <div class="kpi"><strong>pH ${fmt(sum.pHStart)}</strong><small>awal, tanpa titran</small></div>
    </div>
    <p><span class="badge ${ind.contains ? 'ok' : 'warn'}">indikator: ${esc(ind.name)}</span>
       berubah ${esc(ind.from)} → ${esc(ind.to)} pada pH ${fmt(ind.low, 1)}–${fmt(ind.high, 1)}.
       ${ind.contains ? 'Rentangnya memuat pH ekuivalen.' : 'Tidak ada indikator baku yang persis memuat pH ekuivalen; ini yang terdekat.'}</p>
    <p class="hint">${cfg.analyte === 'acid' && cfg.strength === 'weak'
      ? 'pH ekuivalen > 7 karena basa konjugat A⁻ terhidrolisis — fenolftalein cocok, metil jingga akan berubah terlalu dini.'
      : cfg.analyte === 'base' && cfg.strength === 'weak'
      ? 'pH ekuivalen < 7 karena asam konjugat BH⁺ terhidrolisis — metil jingga/merah cocok.'
      : 'Asam–basa kuat: pH ekuivalen tepat 7, hampir semua indikator bekerja karena lompatan pH sangat curam.'}</p>`;
}
['tit-analyte', 'tit-pk', 'tit-ca', 'tit-va', 'tit-ct', 'tit-vol'].forEach(id =>
  $(id).addEventListener('input', runTitration));

/* ---------- Tabel periodik ---------- */
$('pt-category').innerHTML = '<option value="">Semua kategori</option>' +
  Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
let selectedElement = BY_SYMBOL.get('Fe');

function renderPeriodic() {
  const q = $('pt-search').value.trim().toLowerCase();
  const cat = $('pt-category').value;
  const matches = e => (!cat || e.category === cat) &&
    (!q || e.name.toLowerCase().includes(q) || e.symbol.toLowerCase() === q ||
     String(e.number) === q);
  $('pt-grid').innerHTML = visuals
    ? visuals.periodicGrid(ELEMENTS, matches)
    : ELEMENTS.filter(matches).map(e => `<button data-symbol="${e.symbol}">${e.symbol}</button>`).join(' ');
  $('pt-legend').innerHTML = visuals ? visuals.legendHTML() : '';
  renderElementDetail();
}
function renderElementDetail() {
  const e = selectedElement;
  const color = visuals ? visuals.CATEGORY_COLORS[e.category] : '#2dd4bf';
  $('pt-detail').innerHTML = `
    <div class="pt-big" style="background:${color}"><small>${e.number}</small>
      <span class="sym">${e.symbol}</span><small>${e.mass}</small></div>
    <div style="flex:1;min-width:220px">
      <h3 style="margin:.1rem 0">${e.name} <span class="badge info">${CATEGORIES[e.category]}</span></h3>
      <p class="hint" style="margin:.2rem 0">Nomor atom ${e.number} · massa atom relatif ${e.mass} ·
        ${e.group ? 'golongan ' + e.group : 'blok-f'} · periode ${e.period}</p>
      <div class="row wrap" style="margin-top:.5rem">
        <button id="pt-to-formula">Pakai di rumus</button>
        <button id="pt-to-equation">Tambah ke persamaan</button>
      </div>
    </div>`;
  $('pt-to-formula').addEventListener('click', () => {
    $('formula-input').value = e.symbol; openTab('rumus'); runFormula();
  });
  $('pt-to-equation').addEventListener('click', () => {
    $('eq-input').value += ($('eq-input').value.trim() ? ' + ' : '') + e.symbol;
    openTab('reaksi'); toast(e.symbol + ' ditambahkan ke persamaan — sunting lalu setarakan.');
  });
}
$('pt-grid').addEventListener('click', e => {
  const cell = e.target.closest('[data-symbol]');
  if (!cell) return;
  selectedElement = BY_SYMBOL.get(cell.dataset.symbol);
  renderElementDetail();
});
$('pt-search').addEventListener('input', renderPeriodic);
$('pt-category').addEventListener('change', renderPeriodic);

/* ---------- Koleksi (localStorage) ---------- */
const LS_KEY = 'reaksiku-collection-v1';
const loadCollection = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; } };
let collection = loadCollection();
const saveCollection = () => localStorage.setItem(LS_KEY, JSON.stringify(collection));

function renderCollection() {
  $('stat-saved').textContent = collection.length;
  $('tab-count').textContent = collection.length;
  const q = $('collection-search').value.trim().toLowerCase();
  const items = collection.filter(it =>
    !q || it.name.toLowerCase().includes(q) || it.payload.toLowerCase().includes(q));
  $('collection-list').innerHTML = items.length ? items.map(it => `
    <div class="collection-item">
      <div><strong>${esc(it.name)}</strong>
        <span class="badge info">${esc(it.kind)}</span>
        <small>${esc(it.payload)}</small>
        <small>${new Date(it.createdAt).toLocaleString('id-ID')}</small></div>
      <div class="actions">
        <button data-load="${it.id}">Muat</button>
        <button data-del="${it.id}" class="danger">Hapus</button>
      </div>
    </div>`).join('')
    : '<div class="empty">Belum ada eksperimen tersimpan yang cocok. Setarakan reaksi atau analisis rumus, lalu simpan di sini.</div>';
}
$('save-run').addEventListener('click', () => {
  const kind = $('save-kind').value;
  const payload = kind === 'reaksi' ? $('eq-input').value
    : kind === 'rumus' ? $('formula-input').value
    : JSON.stringify(titrationConfig());
  const name = $('save-name').value.trim() ||
    (kind === 'reaksi' && balanced ? balanced.text : payload.slice(0, 48));
  collection.unshift({ id: Date.now().toString(36), name, kind, payload, createdAt: Date.now() });
  saveCollection(); renderCollection();
  $('save-name').value = '';
  toast('Eksperimen tersimpan ke koleksi.');
});
$('collection-list').addEventListener('click', e => {
  const loadId = e.target.dataset.load, delId = e.target.dataset.del;
  if (delId) {
    collection = collection.filter(it => it.id !== delId);
    saveCollection(); renderCollection(); toast('Dihapus dari koleksi.');
  }
  if (loadId) {
    const it = collection.find(x => x.id === loadId);
    if (!it) return;
    if (it.kind === 'reaksi') { $('eq-input').value = it.payload; openTab('reaksi'); runBalance(); }
    else if (it.kind === 'rumus') { $('formula-input').value = it.payload; openTab('rumus'); runFormula(); }
    else {
      try {
        const cfg = JSON.parse(it.payload);
        $('tit-analyte').value = cfg.analyte + '-' + cfg.strength;
        $('tit-pk').value = cfg.pK; $('tit-ca').value = cfg.analyteConc;
        $('tit-va').value = cfg.analyteVol; $('tit-ct').value = cfg.titrantConc;
        openTab('titrasi'); runTitration();
      } catch { toast('Pengaturan titrasi tersimpan tidak terbaca.'); }
    }
  }
});
$('collection-search').addEventListener('input', renderCollection);

function download(filename, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename; a.click();
  URL.revokeObjectURL(a.href);
}
$('export-json').addEventListener('click', () =>
  download('reaksiku-koleksi.json', JSON.stringify(collection, null, 2), 'application/json'));
$('export-csv').addEventListener('click', () => {
  const csv = 'nama,jenis,isi,tanggal\n' + collection.map(it =>
    [it.name, it.kind, it.payload, new Date(it.createdAt).toISOString()]
      .map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n');
  download('reaksiku-koleksi.csv', csv, 'text/csv');
});
$('import-json').addEventListener('change', async e => {
  showError('collection-error', null);
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(data)) throw new Error('File harus berisi array JSON hasil ekspor ReaksiKu.');
    const valid = data.filter(it => it && it.name && it.kind && it.payload);
    if (!valid.length) throw new Error('Tidak ada entri valid di file itu.');
    collection = [...valid.map(it => ({ ...it, id: Math.random().toString(36).slice(2), createdAt: it.createdAt || Date.now() })), ...collection];
    saveCollection(); renderCollection();
    toast(valid.length + ' eksperimen diimpor.');
  } catch (err) { showError('collection-error', err); }
  e.target.value = '';
});

/* ---------- Awal ---------- */
runBalance();
runFormula();
runTitration();
renderPeriodic();
renderCollection();
