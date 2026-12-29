'use strict';
const L = window.LogikaCore, M = window.LogikaMinimize;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PRESETS = [
  ['Modus ponens (tautologi)', '((A -> B) & A) -> B'],
  ['De Morgan', '!(A & B)'],
  ['Distributif', '(A & B) | (A & C)'],
  ['Mayoritas 3 suara', '(A & B) | (B & C) | (A & C)'],
  ['Full adder carry', '(A & B) | (Cin & (A ^ B))'],
  ['Konsensus', '(A & B) | (!A & C) | (B & C)'],
  ['Kontradiksi', 'A & !A'],
  ['Implikasi berantai', '(A -> B) & (B -> C) -> (A -> C)'],
];
const SYMBOLS = [['¬', '!'], ['∧', ' & '], ['∨', ' | '], ['⊕', ' ^ '], ['→', ' -> '], ['↔', ' <-> '], ['( )', '()']];

let current = null; // {ast, vars, table, sop, pos}

function renderSymbols() {
  $('symbols').innerHTML = SYMBOLS.map(([label, ins], i) =>
    `<button type="button" data-ins="${i}">${label}</button>`).join('');
  $('symbols').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ins]'); if (!b) return;
    const input = $('formula'), ins = SYMBOLS[+b.dataset.ins][1];
    const s = input.selectionStart ?? input.value.length;
    input.value = input.value.slice(0, s) + ins + input.value.slice(input.selectionEnd ?? s);
    input.focus(); input.selectionStart = input.selectionEnd = s + (ins === '()' ? 1 : ins.length);
    update();
  });
  $('presets').innerHTML = PRESETS.map(([name], i) =>
    `<button type="button" data-preset="${i}">${esc(name)}</button>`).join('');
  $('presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    $('formula').value = PRESETS[+b.dataset.preset][1]; update();
  });
}

function badge(label, value, warn) {
  return `<span class="badge${warn ? ' warn' : ''}">${esc(label)} <b>${esc(value)}</b></span>`;
}

function renderSummary(ast, cls) {
  const vars = L.variables(ast);
  $('summary').innerHTML =
    badge('Bentuk rapi', L.pretty(ast)) +
    badge('Klasifikasi', cls.kind, cls.kind === 'kontradiksi') +
    badge('Benar', `${cls.trueCount}/${cls.total} baris`) +
    badge('Variabel', vars.join(', ') || '—') +
    badge('Operator', L.countOperators(ast)) +
    (cls.satisfying.length && cls.kind === 'kontingen'
      ? badge('Contoh memenuhi', L.envToString(cls.satisfying[0], vars)) : '');
}

function renderTruth(table) {
  const head = [...table.vars, ...table.subs.map(s => s.label)];
  // Kolom terakhir sub-rumus = rumus utuh; tandai baris yang memenuhi.
  $('truth').innerHTML =
    '<tr>' + head.map(h => `<th>${esc(h)}</th>`).join('') + '</tr>' +
    table.rows.map(r => {
      const cells = [...table.vars.map(v => r.env[v]), ...r.subValues];
      return `<tr class="${r.value ? 'sat' : ''}">` + cells.map(v =>
        `<td class="${v ? 'one' : 'zero'}">${v ? 1 : 0}</td>`).join('') + '</tr>';
    }).join('');
}

function renderForms(ast, sop, pos) {
  const min = L.minterms(ast), max = L.maxterms(ast);
  const line = (name, expr) =>
    `<p class="form-line"><span class="name">${esc(name)}</span><span class="expr">${esc(expr)}</span></p>`;
  $('forms').innerHTML =
    line('NNF (negasi di daun)', L.pretty(L.toNNF(ast))) +
    line('DNF kanonik', L.canonicalDNF(ast)) +
    line('CNF kanonik', L.canonicalCNF(ast)) +
    line(`Minterm Σm`, min.terms.length ? min.terms.join(', ') : '∅') +
    line(`Maxterm ΠM`, max.terms.length ? max.terms.join(', ') : '∅') +
    line('SOP minimal (QMC)', sop.expression) +
    line('POS minimal (QMC)', pos.expression) +
    `<p class="hint">SOP minimal: ${sop.termCount} suku, ${sop.literalTotal} literal, ` +
    `perkiraan ${sop.gateEstimate} gerbang (AND/OR/NOT). ` +
    `Prime implicant: ${sop.primes.length ? sop.primes.map(p => M.implicantToTerm(p, min.vars)).join(' · ') : '—'}; ` +
    `esensial: ${sop.essential.length ? sop.essential.map(p => M.implicantToTerm(p, min.vars)).join(' · ') : '—'}.</p>`;
}

function renderKmap(vars, minTerms, sop) {
  const km = M.karnaugh(vars, minTerms, [], sop.selected);
  if (!km) { $('kmap').innerHTML = '<p class="empty">Peta Karnaugh hanya untuk 2–4 variabel.</p>'; return; }
  const groupOf = {};
  km.groups.forEach(g => g.minterms.forEach(m => { (groupOf[m] = groupOf[m] || []).push(g.index % 4); }));
  const head = `<tr><th>${esc(km.rowVars.join(''))}\\${esc(km.colVars.join(''))}</th>` +
    km.colOrder.map(c => `<th>${M.grayLabel(c, km.colVars.length)}</th>`).join('') + '</tr>';
  const body = km.cells.map((row, ri) => '<tr><th>' +
    M.grayLabel(km.rowOrder[ri], km.rowVars.length) + '</th>' +
    row.map(cell => {
      const gs = (groupOf[cell.minterm] || []).map(g => 'g' + g).join(' ');
      return `<td class="${gs}"><span class="${cell.value === 1 ? 'one' : 'zero'}">${cell.value}</span>` +
        `<small>m${cell.minterm}</small></td>`;
    }).join('') + '</tr>').join('');
  $('kmap').innerHTML = `<table class="kmap">${head}${body}</table>` +
    '<p class="legend">Grup: ' + km.groups.map((g, i) =>
      `<span style="color:${['#ffb454', '#5ee0b8', '#7ab8ff', '#ff8ad4'][i % 4]}">■</span> ${esc(g.term)} (m${g.minterms.join(', m')})`
    ).join(' &nbsp; ') + '</p>';
}

/* Rangkaian SOP: literal -> gerbang AND per suku -> gerbang OR -> F. */
function renderCircuit(vars, sop) {
  if (!sop.selected.length) {
    $('circuit').innerHTML = `<p class="empty">F = ${esc(sop.expression)} (konstanta, tanpa gerbang).</p>`; return;
  }
  const terms = sop.selected.map(p => {
    const lits = [];
    vars.forEach((v, i) => {
      const bit = 1 << (vars.length - 1 - i);
      if (!(p.dash & bit)) lits.push({ name: v, neg: !(p.bits & bit) });
    });
    return lits;
  });
  const rowH = 34, top = 26;
  const height = Math.max(120, top * 2 + terms.reduce((s, t) => s + Math.max(1, t.length) * rowH, 0));
  const width = 640, xLit = 70, xAnd = 250, xOr = 430, xOut = 560;
  let y = top, parts = [], termYs = [];
  terms.forEach((lits) => {
    const ys = lits.map(() => { const yy = y; y += rowH; return yy; });
    const midY = (ys[0] + ys[ys.length - 1]) / 2;
    termYs.push(midY);
    lits.forEach((lit, i) => {
      parts.push(`<text x="${xLit - 12}" y="${ys[i] + 5}" fill="#e8ecf6" text-anchor="end" font-size="15">${esc(lit.name)}</text>`);
      if (lit.neg) parts.push(`<circle cx="${xLit + 22}" cy="${ys[i]}" r="9" fill="none" stroke="#ffb454"/>` +
        `<text x="${xLit + 22}" y="${ys[i] + 4}" fill="#ffb454" text-anchor="middle" font-size="11">¬</text>`);
      parts.push(`<line x1="${xLit}" y1="${ys[i]}" x2="${lits.length > 1 ? xAnd : xOr}" y2="${lits.length > 1 ? ys[i] : midY}" stroke="#9aa7c4"/>`);
    });
    if (lits.length > 1) {
      parts.push(`<path d="M ${xAnd} ${ys[0] - 12} L ${xAnd + 26} ${ys[0] - 12} A ${(ys[ys.length - 1] - ys[0] + 24) / 2} ${(ys[ys.length - 1] - ys[0] + 24) / 2} 0 0 1 ${xAnd + 26} ${ys[ys.length - 1] + 12} L ${xAnd} ${ys[ys.length - 1] + 12} Z" fill="#1f2942" stroke="#5ee0b8"/>`);
      parts.push(`<text x="${xAnd + 16}" y="${midY + 5}" fill="#5ee0b8" font-size="14">∧</text>`);
      parts.push(`<line x1="${xAnd + 52}" y1="${midY}" x2="${terms.length > 1 ? xOr : xOut}" y2="${midY}" stroke="#9aa7c4"/>`);
    }
    y += 14;
  });
  if (terms.length > 1) {
    const midY = (termYs[0] + termYs[termYs.length - 1]) / 2;
    parts.push(`<path d="M ${xOr} ${termYs[0] - 14} Q ${xOr + 34} ${midY} ${xOr} ${termYs[termYs.length - 1] + 14} Q ${xOr + 58} ${midY} ${xOr} ${termYs[0] - 14} Z" fill="#1f2942" stroke="#ffb454"/>`);
    parts.push(`<text x="${xOr + 22}" y="${midY + 5}" fill="#ffb454" font-size="14">∨</text>`);
    parts.push(`<line x1="${xOr + 46}" y1="${midY}" x2="${xOut}" y2="${midY}" stroke="#9aa7c4"/>`);
    parts.push(`<text x="${xOut + 10}" y="${midY + 5}" fill="#e8ecf6" font-size="16">F</text>`);
  } else {
    parts.push(`<text x="${xOut + 10}" y="${termYs[0] + 5}" fill="#e8ecf6" font-size="16">F</text>`);
  }
  $('circuit').innerHTML = `<svg width="${width}" height="${height}" role="img" aria-label="Rangkaian gerbang SOP minimal">${parts.join('')}</svg>`;
}

function renderCompare() {
  const box = $('compareResult');
  if (!current) { box.innerHTML = ''; return; }
  let other;
  try { other = L.parse($('formula2').value); }
  catch (e) { box.innerHTML = `<p class="error">${esc(e.message)} (posisi ${e.pos})</p>`; return; }
  try {
    const c = L.compare(current.ast, other);
    box.innerHTML = c.equivalent
      ? `<p>✅ <b>Ekuivalen</b> — sama di semua ${1 << c.vars.length} kombinasi (${esc(c.vars.join(', '))}).</p>`
      : `<p>❌ <b>Tidak ekuivalen</b> — berbeda di ${c.diffCount} kombinasi. Contoh pembeda: ` +
        `<code>${esc(L.envToString(c.counterexample.env, c.vars))}</code> → rumus utama=${c.counterexample.a ? 1 : 0}, ` +
        `pembanding=${c.counterexample.b ? 1 : 0}.` +
        `${c.aImpliesB ? ' Rumus utama tetap mengimplikasikan pembanding.' : ''}` +
        `${c.bImpliesA ? ' Pembanding tetap mengimplikasikan rumus utama.' : ''}</p>`;
  } catch (e) { box.innerHTML = `<p class="error">${esc(e.message)}</p>`; }
}

function update() {
  const src = $('formula').value;
  let ast;
  try { ast = L.parse(src); }
  catch (e) {
    current = null;
    $('error').hidden = false;
    $('error').textContent = `⚠ ${e.message} (posisi ${e.pos})\n${src}\n${' '.repeat(e.pos)}^`;
    $('summary').innerHTML = ''; renderCompare(); return;
  }
  $('error').hidden = true;
  try {
    const table = L.truthTable(ast);
    const vars = table.vars;
    const sop = M.minimizeSOP(vars, L.minterms(ast).terms, []);
    const pos = M.minimizePOS(vars, L.maxterms(ast).terms, []);
    current = { ast, vars, table, sop, pos };
    renderSummary(ast, L.classify(ast));
    renderTruth(table);
    renderForms(ast, sop, pos);
    renderKmap(vars, L.minterms(ast).terms, sop);
    renderCircuit(vars, sop);
  } catch (e) {
    current = null;
    $('error').hidden = false; $('error').textContent = '⚠ ' + e.message;
  }
  renderCompare();
}

/* Koleksi localStorage */
const KEY = 'logikaku-koleksi-v1';
const loadCollection = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const saveCollection = (items) => localStorage.setItem(KEY, JSON.stringify(items));

function renderCollection() {
  const q = $('search').value.trim().toLowerCase();
  const items = loadCollection().filter(it =>
    !q || it.name.toLowerCase().includes(q) || it.formula.toLowerCase().includes(q));
  $('collection').innerHTML = items.length ? items.map(it => {
    let kind = '';
    try { kind = L.classify(L.parse(it.formula)).kind; } catch { kind = 'tidak valid'; }
    return `<div class="item"><div class="grow"><b>${esc(it.name)}</b> ` +
      `<span class="badge">${esc(kind)}</span><div class="expr">${esc(it.formula)}</div></div>` +
      `<button data-load="${it.id}">Muat</button><button data-del="${it.id}">Hapus</button></div>`;
  }).join('') : '<p class="empty">Belum ada rumus tersimpan yang cocok.</p>';
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function init() {
  renderSymbols();
  $('formula').addEventListener('input', update);
  $('formula2').addEventListener('input', renderCompare);
  $('copyMd').addEventListener('click', async () => {
    if (!current) return;
    const { table } = current;
    const head = [...table.vars, ...table.subs.map(s => s.label)];
    const md = '| ' + head.join(' | ') + ' |\n| ' + head.map(() => '---').join(' | ') + ' |\n' +
      table.rows.map(r => '| ' + [...table.vars.map(v => r.env[v] ? 1 : 0),
        ...r.subValues.map(v => v ? 1 : 0)].join(' | ') + ' |').join('\n');
    await navigator.clipboard.writeText(md);
    $('copyMd').textContent = 'Tersalin ✓';
    setTimeout(() => { $('copyMd').textContent = 'Salin tabel (Markdown)'; }, 1500);
  });
  $('downloadCsv').addEventListener('click', () => {
    if (!current) return;
    const { table } = current;
    const head = [...table.vars, ...table.subs.map(s => s.label)];
    const csv = head.join(',') + '\n' + table.rows.map(r =>
      [...table.vars.map(v => r.env[v] ? 1 : 0), ...r.subValues.map(v => v ? 1 : 0)].join(',')).join('\n');
    download('tabel-kebenaran.csv', csv, 'text/csv');
  });
  $('saveBtn').addEventListener('click', () => {
    const name = $('saveName').value.trim() || $('formula').value.trim();
    const items = loadCollection();
    items.unshift({ id: Date.now(), name, formula: $('formula').value.trim() });
    saveCollection(items); $('saveName').value = ''; renderCollection();
  });
  $('search').addEventListener('input', renderCollection);
  $('collection').addEventListener('click', (e) => {
    const load = e.target.closest('[data-load]'), del = e.target.closest('[data-del]');
    if (load) {
      const it = loadCollection().find(x => x.id === +load.dataset.load);
      if (it) { $('formula').value = it.formula; update(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    }
    if (del) { saveCollection(loadCollection().filter(x => x.id !== +del.dataset.del)); renderCollection(); }
  });
  $('exportBtn').addEventListener('click', () =>
    download('logikaku-koleksi.json', JSON.stringify(loadCollection(), null, 2), 'application/json'));
  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error('Format harus array JSON');
      const valid = data.filter(it => it && typeof it.formula === 'string')
        .map((it, i) => ({ id: Date.now() + i, name: String(it.name || it.formula), formula: it.formula }));
      saveCollection([...valid, ...loadCollection()]); renderCollection();
    } catch (err) { alert('Impor gagal: ' + err.message); }
    e.target.value = '';
  });
  update(); renderCollection();
}
document.addEventListener('DOMContentLoaded', init);
