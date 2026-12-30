'use strict';
/* GrafKu UI — editor SVG + panel algoritma. Logika murni ada di graf.js. */
const G = window.GrafKu;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PALETTE = ['#0ea5e9', '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#f87171', '#facc15', '#2dd4bf', '#fb923c', '#94a3b8'];
const LS_CURRENT = 'grafku.current.v1';
const LS_COLLECTION = 'grafku.collection.v1';

let graph = loadCurrent() || G.PRESETS[0].graph();
let mode = 'geser';
let selected = null;        // {type:'node'|'edge', id}
let pendingEdgeFrom = null; // id simpul pertama mode sisi
let highlightNodes = new Set();
let highlightEdges = new Set();
let cutEdges = new Set();
let nodeColors = {};        // id -> warna isi (pewarnaan/bipartit/SCC)
let drag = null;

function loadCurrent() {
  try {
    const raw = localStorage.getItem(LS_CURRENT);
    if (!raw) return null;
    const g = G.normalizeGraph(JSON.parse(raw));
    return G.validateGraph(g).length ? null : g;
  } catch { return null; }
}
function persist() { try { localStorage.setItem(LS_CURRENT, JSON.stringify(graph)); } catch { /* abaikan */ } }

function nextNodeId() {
  let i = 1;
  while (graph.nodes.some(n => n.id === 'N' + i)) i++;
  return 'N' + i;
}
function nextEdgeId() {
  let i = 1;
  while (graph.edges.some(e => e.id === 'e' + i)) i++;
  return 'e' + i;
}
function nodeById(id) { return graph.nodes.find(n => n.id === id); }
function edgeBetween(a, b) {
  return graph.edges.find(e => (e.from === a && e.to === b) ||
    (!graph.directed && e.from === b && e.to === a));
}
function clearHighlight() {
  highlightNodes = new Set(); highlightEdges = new Set(); cutEdges = new Set(); nodeColors = {};
}
function highlightPath(path) {
  highlightNodes = new Set(path);
  highlightEdges = new Set();
  for (let i = 0; i + 1 < path.length; i++) {
    const e = graph.edges.find(x => (x.from === path[i] && x.to === path[i + 1]) ||
      (!graph.directed && x.from === path[i + 1] && x.to === path[i]));
    if (e) highlightEdges.add(e.id);
  }
}

/* ---------- Render kanvas ---------- */
function svgPoint(evt) {
  const rect = $('canvas').getBoundingClientRect();
  return {
    x: Math.round((evt.clientX - rect.left) / rect.width * 800),
    y: Math.round((evt.clientY - rect.top) / rect.height * 560),
  };
}

function render() {
  const svg = $('canvas');
  const R = 24;
  let html = '';
  // sisi dulu (di bawah simpul)
  for (const e of graph.edges) {
    const a = nodeById(e.from), b = nodeById(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const x1 = a.x + ux * R, y1 = a.y + uy * R;
    const x2 = b.x - ux * (graph.directed ? R + 9 : R), y2 = b.y - uy * (graph.directed ? R + 9 : R);
    const cls = cutEdges.has(e.id) ? 'edge cut' : highlightEdges.has(e.id) ? 'edge hl' : 'edge';
    html += `<line class="edge-hit" data-edge="${esc(e.id)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    html += `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    if (graph.directed) {
      const tipX = b.x - ux * R, tipY = b.y - uy * R;
      const px = -uy, py = ux;
      html += `<polygon class="arrow${highlightEdges.has(e.id) ? ' hl' : ''}" points="${tipX},${tipY} ${x2 + px * 6},${y2 + py * 6} ${x2 - px * 6},${y2 - py * 6}"/>`;
    }
    const mx = (a.x + b.x) / 2 - uy * 12, my = (a.y + b.y) / 2 + ux * 12;
    html += `<text class="edge-label" x="${mx}" y="${my}">${esc(e.weight)}</text>`;
  }
  for (const n of graph.nodes) {
    const cls = ['node',
      highlightNodes.has(n.id) ? 'hl' : '',
      selected && selected.type === 'node' && selected.id === n.id ? 'selected' : '',
      pendingEdgeFrom === n.id ? 'pending' : ''].join(' ');
    const fill = nodeColors[n.id] ? ` style="fill:${nodeColors[n.id]}"` : '';
    const label = n.label.length > 9 ? n.label.slice(0, 8) + '…' : n.label;
    html += `<g class="${cls}" data-node="${esc(n.id)}" transform="translate(${n.x},${n.y})">
      <circle r="${R}"${fill}></circle><text>${esc(label)}</text></g>`;
  }
  if (!graph.nodes.length)
    html += '<text x="400" y="280" fill="#94a3b8" text-anchor="middle" font-size="17">Graf kosong — pilih mode “Tambah simpul” lalu klik di sini.</text>';
  svg.innerHTML = html;
  $('directedToggle').checked = graph.directed;
  const stats = G.degreeStats(graph);
  $('graphSummary').textContent =
    `${stats.nodeCount} simpul · ${stats.edgeCount} sisi · ${graph.directed ? 'berarah' : 'tak berarah'} · total bobot ${stats.totalWeight}`;
  renderStats(); renderNodeSelects(); renderSelection();
}

function renderStats() {
  const stats = G.degreeStats(graph);
  const comps = G.components(graph);
  const cells = [
    [stats.nodeCount, 'simpul'], [stats.edgeCount, 'sisi'], [comps.length, 'komponen'],
    [stats.avgDegree.toFixed(2), 'derajat rata-rata'],
    [(stats.density * 100).toFixed(0) + '%', 'kepadatan'],
    [stats.totalWeight, 'total bobot'],
  ];
  $('statsGrid').innerHTML = cells.map(([v, l]) =>
    `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  $('insightList').innerHTML = G.insights(graph).map(t => `<li>${esc(t)}</li>`).join('');
  $('degreeTable').innerHTML = '<table><tr><th>Simpul</th><th>Masuk</th><th>Keluar</th><th>Derajat</th></tr>' +
    stats.rows.map(r => `<tr><td>${esc(r.label)}</td><td>${r.in}</td><td>${r.out}</td><td>${r.degree}</td></tr>`).join('') + '</table>';
  const m = G.adjacencyMatrix(graph);
  $('matrixTable').innerHTML = '<table><tr><th></th>' + m.labels.map(l => `<th>${esc(l)}</th>`).join('') + '</tr>' +
    m.matrix.map((row, i) => `<tr><th>${esc(m.labels[i])}</th>` +
      row.map(v => `<td>${v === null ? '·' : esc(v)}</td>`).join('') + '</tr>').join('') + '</table>';
}

function renderNodeSelects() {
  for (const selId of ['startSelect', 'targetSelect']) {
    const sel = $(selId), prev = sel.value;
    sel.innerHTML = graph.nodes.map(n => `<option value="${esc(n.id)}">${esc(n.label)}</option>`).join('');
    if (graph.nodes.some(n => n.id === prev)) sel.value = prev;
  }
  if (graph.nodes.length > 1 && $('startSelect').value === $('targetSelect').value)
    $('targetSelect').selectedIndex = graph.nodes.length - 1;
}

function renderSelection() {
  const panel = $('selectionPanel');
  if (!selected) { panel.hidden = true; panel.innerHTML = ''; return; }
  panel.hidden = false;
  if (selected.type === 'node') {
    const n = nodeById(selected.id);
    if (!n) { selected = null; panel.hidden = true; return; }
    panel.innerHTML = `<strong>Simpul ${esc(n.id)}</strong>
      <label>Label <input id="selLabel" type="text" value="${esc(n.label)}"></label>
      <button type="button" id="selApply">Terapkan</button>
      <button type="button" id="selDelete">Hapus simpul (+sisinya)</button>`;
    $('selApply').onclick = () => { n.label = $('selLabel').value.trim() || n.id; afterEdit(); };
    $('selDelete').onclick = () => deleteNode(n.id);
  } else {
    const e = graph.edges.find(x => x.id === selected.id);
    if (!e) { selected = null; panel.hidden = true; return; }
    panel.innerHTML = `<strong>Sisi ${esc(G.labelOf(graph, e.from))} ${graph.directed ? '→' : '—'} ${esc(G.labelOf(graph, e.to))}</strong>
      <label>Bobot / kapasitas <input id="selWeight" type="number" step="any" value="${esc(e.weight)}"></label>
      <button type="button" id="selApply">Terapkan</button>
      <button type="button" id="selDelete">Hapus sisi</button>`;
    $('selApply').onclick = () => {
      const w = parseFloat($('selWeight').value);
      if (Number.isFinite(w)) { e.weight = w; afterEdit(); }
    };
    $('selDelete').onclick = () => deleteEdge(e.id);
  }
}

function afterEdit() { persist(); render(); }
function deleteNode(id) {
  graph.nodes = graph.nodes.filter(n => n.id !== id);
  graph.edges = graph.edges.filter(e => e.from !== id && e.to !== id);
  selected = null; pendingEdgeFrom = null; clearHighlight(); afterEdit();
}
function deleteEdge(id) {
  graph.edges = graph.edges.filter(e => e.id !== id);
  selected = null; clearHighlight(); afterEdit();
}

/* ---------- Interaksi kanvas ---------- */
const HINTS = {
  geser: 'Seret simpul untuk memindah; klik simpul/sisi untuk mengedit.',
  simpul: 'Klik area kosong untuk menambah simpul.',
  sisi: 'Klik simpul pertama, lalu simpul kedua. Bobot awal 1 — klik sisinya untuk mengubah.',
  hapus: 'Klik simpul atau sisi untuk menghapusnya.',
};
function setMode(m) {
  mode = m; pendingEdgeFrom = null;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  $('modeHint').textContent = HINTS[m];
  render();
}
document.querySelectorAll('.mode-btn').forEach(b => b.onclick = () => setMode(b.dataset.mode));

$('canvas').addEventListener('pointerdown', evt => {
  const nodeEl = evt.target.closest('[data-node]');
  const edgeEl = evt.target.closest('[data-edge]');
  const p = svgPoint(evt);
  if (mode === 'simpul' && !nodeEl) {
    const id = nextNodeId();
    graph.nodes.push({ id, label: id, x: Math.max(30, Math.min(770, p.x)), y: Math.max(30, Math.min(530, p.y)) });
    selected = { type: 'node', id }; clearHighlight(); afterEdit();
    return;
  }
  if (nodeEl) {
    const id = nodeEl.dataset.node;
    if (mode === 'hapus') { deleteNode(id); return; }
    if (mode === 'sisi') {
      if (!pendingEdgeFrom) { pendingEdgeFrom = id; render(); return; }
      if (pendingEdgeFrom === id) { pendingEdgeFrom = null; render(); return; }
      if (edgeBetween(pendingEdgeFrom, id)) {
        $('modeHint').textContent = 'Sisi itu sudah ada — klik sisinya di mode geser untuk mengubah bobot.';
      } else {
        const e = { id: nextEdgeId(), from: pendingEdgeFrom, to: id, weight: 1 };
        graph.edges.push(e); selected = { type: 'edge', id: e.id }; clearHighlight();
      }
      pendingEdgeFrom = null; afterEdit();
      return;
    }
    selected = { type: 'node', id };
    const n = nodeById(id);
    drag = { id, dx: p.x - n.x, dy: p.y - n.y, moved: false };
    $('canvas').setPointerCapture(evt.pointerId);
    render();
    return;
  }
  if (edgeEl) {
    if (mode === 'hapus') { deleteEdge(edgeEl.dataset.edge); return; }
    selected = { type: 'edge', id: edgeEl.dataset.edge }; render();
    return;
  }
  selected = null; render();
});
$('canvas').addEventListener('pointermove', evt => {
  if (!drag) return;
  const p = svgPoint(evt), n = nodeById(drag.id);
  n.x = Math.max(28, Math.min(772, p.x - drag.dx));
  n.y = Math.max(28, Math.min(532, p.y - drag.dy));
  drag.moved = true; render();
});
$('canvas').addEventListener('pointerup', () => { if (drag && drag.moved) persist(); drag = null; });

$('directedToggle').onchange = evt => {
  graph.directed = evt.target.checked;
  // saat jadi tak-berarah, sisi timbal-balik bisa duplikat: buang yang belakangan
  const seen = new Set();
  graph.edges = graph.edges.filter(e => {
    const key = graph.directed ? e.from + '>' + e.to : [e.from, e.to].sort().join('|');
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  clearHighlight(); afterEdit();
};
$('layoutCircleBtn').onclick = () => {
  graph.nodes.forEach((n, i) => {
    const a = 2 * Math.PI * i / Math.max(1, graph.nodes.length) - Math.PI / 2;
    n.x = Math.round(400 + 300 * Math.cos(a)); n.y = Math.round(280 + 205 * Math.sin(a));
  });
  afterEdit();
};
$('clearHighlightBtn').onclick = () => { clearHighlight(); render(); };

/* ---------- Preset & koleksi ---------- */
$('presetSelect').innerHTML = G.PRESETS.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
$('loadPresetBtn').onclick = () => {
  const preset = G.PRESETS.find(p => p.id === $('presetSelect').value);
  if (!preset) return;
  graph = preset.graph(); selected = null; clearHighlight(); afterEdit();
  $('edgeList').value = G.toEdgeList(graph);
  showResult('Preset dimuat', `<p>${esc(preset.name)}. Pilih algoritma lalu tekan <b>Jalankan</b>.</p>`);
};

function loadCollection() {
  try { return JSON.parse(localStorage.getItem(LS_COLLECTION)) || []; } catch { return []; }
}
function saveCollection(list) { localStorage.setItem(LS_COLLECTION, JSON.stringify(list)); }
function renderSaved() {
  const q = $('searchSaved').value.trim().toLowerCase();
  const list = loadCollection().filter(item => item.name.toLowerCase().includes(q));
  $('savedList').innerHTML = list.length ? '' : '<li class="muted">Belum ada graf tersimpan yang cocok.</li>';
  list.forEach(item => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="name">${esc(item.name)}
      <span class="meta">${item.graph.nodes.length} simpul · ${item.graph.edges.length} sisi · ${esc(item.savedAt)}</span></span>`;
    const load = document.createElement('button'); load.textContent = 'Muat';
    load.onclick = () => {
      graph = G.normalizeGraph(G.clone(item.graph));
      selected = null; clearHighlight(); afterEdit();
      $('edgeList').value = G.toEdgeList(graph);
    };
    const dup = document.createElement('button'); dup.textContent = 'Duplikat';
    dup.onclick = () => {
      const all = loadCollection();
      all.unshift({ name: item.name + ' (salinan)', savedAt: new Date().toLocaleString('id-ID'), graph: G.clone(item.graph) });
      saveCollection(all); renderSaved();
    };
    const del = document.createElement('button'); del.textContent = 'Hapus';
    del.onclick = () => { saveCollection(loadCollection().filter(x => x !== item && x.name !== item.name || x.savedAt !== item.savedAt)); renderSaved(); };
    li.append(load, dup, del);
    $('savedList').appendChild(li);
  });
}
$('saveBtn').onclick = () => {
  const name = $('saveName').value.trim() || 'Graf ' + new Date().toLocaleString('id-ID');
  const list = loadCollection();
  list.unshift({ name, savedAt: new Date().toLocaleString('id-ID'), graph: G.clone(graph) });
  saveCollection(list); $('saveName').value = ''; renderSaved();
  $('ioMsg').textContent = 'Tersimpan: ' + name;
};
$('searchSaved').oninput = renderSaved;

function download(filename, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
$('exportJsonBtn').onclick = () => download('grafku.json', JSON.stringify(graph, null, 2), 'application/json');
$('exportCsvBtn').onclick = () => {
  const rows = ['dari,ke,bobot', ...graph.edges.map(e =>
    [G.labelOf(graph, e.from), G.labelOf(graph, e.to), e.weight]
      .map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))];
  download('grafku-sisi.csv', rows.join('\n'), 'text/csv');
};
$('importFile').onchange = async evt => {
  const file = evt.target.files[0];
  if (!file) return;
  try {
    const parsed = G.normalizeGraph(JSON.parse(await file.text()));
    const errors = G.validateGraph(parsed);
    if (errors.length) throw new Error(errors.join(' '));
    graph = parsed; selected = null; clearHighlight(); afterEdit();
    $('edgeList').value = G.toEdgeList(graph);
    $('ioMsg').textContent = 'Impor berhasil: ' + file.name;
  } catch (err) {
    $('ioMsg').textContent = 'Impor gagal: ' + err.message;
  }
  evt.target.value = '';
};

/* ---------- Daftar sisi teks ---------- */
$('refreshEdgeListBtn').onclick = () => { $('edgeList').value = G.toEdgeList(graph); };
$('applyEdgeListBtn').onclick = () => {
  const { graph: parsed, errors } = G.parseEdgeList($('edgeList').value, graph.directed);
  if (errors.length) { $('edgeListMsg').textContent = errors.join(' '); return; }
  if (!parsed.nodes.length) { $('edgeListMsg').textContent = 'Tidak ada sisi yang terbaca.'; return; }
  graph = parsed; selected = null; clearHighlight(); afterEdit();
  $('edgeListMsg').textContent = `Diterapkan: ${parsed.nodes.length} simpul, ${parsed.edges.length} sisi.`;
};

/* ---------- Algoritma ---------- */
function showResult(title, bodyHtml, steps) {
  $('resultBox').innerHTML = `<h3>${esc(title)}</h3>${bodyHtml}` +
    (steps && steps.length ? '<ol>' + steps.map(s => `<li>${esc(s)}</li>`).join('') + '</ol>' : '');
}
function showError(msg) { showResult('Tidak bisa dijalankan', `<p class="error">${esc(msg)}</p>`); }
const lbl = id => esc(G.labelOf(graph, id));
const pathHtml = path => '<span class="big">' + path.map(lbl).join(' → ') + '</span>';

$('runBtn').onclick = () => {
  const algo = $('algoSelect').value;
  const start = $('startSelect').value, target = $('targetSelect').value;
  if (!graph.nodes.length) { showError('Graf masih kosong.'); return; }
  clearHighlight();
  try {
    if (algo === 'dijkstra' || algo === 'bellman') {
      const r = algo === 'dijkstra' ? G.dijkstra(graph, start, target) : G.bellmanFord(graph, start, target);
      if (!r.ok) return showError(r.error);
      if (r.negativeCycle) {
        highlightPath(r.negativeCycle);
        return showResult('Siklus negatif terdeteksi',
          `<p class="error">Ada siklus berbobot total negatif: ${r.negativeCycle.map(lbl).join(' → ')}. Jalur terpendek tidak terdefinisi (bisa makin murah tanpa batas).</p>`, r.steps);
      }
      highlightPath(r.path || []);
      const table = graph.nodes.map(n =>
        `<tr><td>${lbl(n.id)}</td><td>${r.dist[n.id] === Infinity ? '∞ (tak terjangkau)' : esc(r.dist[n.id])}</td></tr>`).join('');
      showResult(algo === 'dijkstra' ? 'Dijkstra' : 'Bellman–Ford',
        (r.path && r.path.length
          ? `<p>${pathHtml(r.path)}<br>Total biaya <b>${esc(r.pathCost)}</b></p>`
          : `<p class="error">${lbl(target)} tidak terjangkau dari ${lbl(start)}.</p>`) +
        `<div class="table-wrap"><table><tr><th>Simpul</th><th>Jarak dari ${lbl(start)}</th></tr>${table}</table></div>`, r.steps);
    } else if (algo === 'bfs' || algo === 'dfs') {
      const r = algo === 'bfs' ? G.bfs(graph, start) : G.dfs(graph, start);
      if (!r.ok) return showError(r.error);
      highlightNodes = new Set(r.order);
      showResult(algo.toUpperCase() + ' dari ' + G.labelOf(graph, start),
        `<p>Urutan kunjungan (${r.order.length} simpul):<br>${pathHtml(r.order)}</p>` +
        (r.unreachable.length ? `<p class="error">Tak terjangkau: ${r.unreachable.map(lbl).join(', ')}</p>` : ''), r.steps);
    } else if (algo === 'kruskal' || algo === 'prim') {
      const r = algo === 'kruskal' ? G.kruskal(graph) : G.prim(graph, start);
      if (!r.ok) return showError(r.error);
      highlightEdges = new Set(r.edges.map(e => e.edgeId || e.id));
      highlightNodes = new Set(r.edges.flatMap(e => [e.from, e.to]));
      const note = algo === 'kruskal' && !r.spanning
        ? `<p class="error">Graf terputus (${r.componentCount} komponen) — ini hutan rentang minimum, bukan satu pohon.</p>`
        : algo === 'prim' && r.reached.length < graph.nodes.length
          ? `<p class="error">Prim hanya menjangkau ${r.reached.length} dari ${graph.nodes.length} simpul (graf terputus).</p>` : '';
      showResult('MST — ' + (algo === 'kruskal' ? 'Kruskal' : 'Prim'),
        `<p>Total bobot pohon rentang minimum: <span class="big">${esc(r.total)}</span> (${r.edges.length} sisi)</p>${note}`, r.steps);
    } else if (algo === 'floyd') {
      const r = G.floydWarshall(graph);
      const path = r.path(start, target);
      highlightPath(path);
      const head = '<tr><th></th>' + r.ids.map(id => `<th>${lbl(id)}</th>`).join('') + '</tr>';
      const rows = r.dist.map((row, i) => `<tr><th>${lbl(r.ids[i])}</th>` +
        row.map(v => `<td>${v === Infinity ? '∞' : esc(v)}</td>`).join('') + '</tr>').join('');
      showResult('Floyd–Warshall',
        (r.negativeCycle.length ? `<p class="error">Siklus negatif melibatkan: ${r.negativeCycle.map(lbl).join(', ')}</p>` : '') +
        `<p>${lbl(start)} → ${lbl(target)}: ${path.length ? pathHtml(path) : 'tak terjangkau'}.
         Diameter graf <b>${esc(r.diameter)}</b>, pasangan terjangkau ${r.reachablePairs}.</p>
         <div class="table-wrap"><table>${head}${rows}</table></div>`, r.steps);
    } else if (algo === 'topo') {
      const r = G.topoSort(graph);
      if (!r.ok) return showError(r.error);
      highlightNodes = new Set(r.order);
      showResult('Urutan topologis',
        r.isDag ? `<p>${pathHtml(r.order)}</p><p class="muted">Kerjakan dari kiri ke kanan: semua prasyarat selalu sudah selesai.</p>`
          : `<p class="error">Bukan DAG — siklus melibatkan: ${r.cyclic.map(lbl).join(', ')}. Urutan parsial: ${r.order.map(lbl).join(' → ') || '(kosong)'}</p>`, r.steps);
    } else if (algo === 'scc') {
      const r = G.scc(graph);
      r.components.forEach((comp, i) => comp.forEach(id => { nodeColors[id] = PALETTE[i % PALETTE.length]; }));
      showResult('Komponen kuat (SCC)',
        `<p>Ada <b>${r.components.length}</b> SCC (warna sama = satu komponen):</p><ul>` +
        r.components.map(c => `<li>${c.map(lbl).join(', ')}</li>`).join('') + '</ul>', r.steps);
    } else if (algo === 'maxflow') {
      const r = G.maxFlow(graph, start, target);
      if (!r.ok) return showError(r.error);
      cutEdges = new Set(r.cutEdges.map(e => e.id));
      highlightEdges = new Set(r.edgeFlows.filter(e => e.flow > 0).map(e => e.edgeId));
      highlightNodes = new Set([start, target]);
      const flows = r.edgeFlows.filter(e => e.flow !== 0)
        .map(e => `<li>${lbl(e.from)} → ${lbl(e.to)}: ${esc(e.flow)} / ${esc(e.capacity)}</li>`).join('');
      showResult('Aliran maksimum',
        `<p>Dari ${lbl(start)} ke ${lbl(target)}: <span class="big">${esc(r.flow)}</span> satuan.
         Sisi merah putus-putus adalah potongan minimum (kapasitas ${esc(r.cutCapacity)}).</p>
         <ul>${flows || '<li>Tidak ada aliran.</li>'}</ul>`, r.steps);
    } else if (algo === 'bipartite') {
      const r = G.bipartite(graph);
      Object.entries(r.color).forEach(([id, c]) => { nodeColors[id] = PALETTE[c]; });
      if (r.conflict) highlightNodes = new Set(r.conflict);
      showResult('Cek bipartit',
        r.isBipartite
          ? `<p><b>Bipartit.</b> Kelompok 1: ${r.groups[0].map(lbl).join(', ')}<br>Kelompok 2: ${r.groups[1].map(lbl).join(', ')}</p>`
          : `<p class="error"><b>Bukan bipartit</b> — ada siklus ganjil (konflik ${r.conflict.map(lbl).join(' — ')}).</p>`, r.steps);
    } else if (algo === 'articulation') {
      const r = G.articulationAndBridges(graph);
      highlightNodes = new Set(r.articulations);
      cutEdges = new Set(r.bridges.map(e => e.id));
      showResult('Artikulasi & jembatan',
        `<p>Titik artikulasi: <b>${r.articulations.length ? r.articulations.map(lbl).join(', ') : 'tidak ada'}</b><br>
         Sisi jembatan (merah): <b>${r.bridges.length ? r.bridges.map(e => lbl(e.from) + ' — ' + lbl(e.to)).join('; ') : 'tidak ada'}</b></p>
         <p class="muted">Ini titik/sisi paling rawan: satu kegagalan saja memutus jaringan.</p>`, r.steps);
    } else if (algo === 'eulerian') {
      const r = G.eulerian(graph);
      highlightPath(r.trail);
      showResult('Lintasan Euler',
        r.kind === 'none'
          ? `<p class="error">Tidak ada lintasan Euler. Simpul berderajat ganjil: ${r.oddVertices.map(lbl).join(', ') || '(graf terputus)'}.</p>`
          : `<p>${r.kind === 'circuit' ? 'Sirkuit' : 'Lintasan'} Euler (${r.trail.length - 1} sisi):<br>${pathHtml(r.trail)}</p>`, r.steps);
    } else if (algo === 'coloring') {
      const r = G.greedyColoring(graph);
      Object.entries(r.color).forEach(([id, c]) => { nodeColors[id] = PALETTE[c % PALETTE.length]; });
      showResult('Pewarnaan graf',
        `<p>Butuh <span class="big">${r.colorCount} warna</span> (mis. ${r.colorCount} slot waktu ujian agar mata kuliah yang bentrok tidak sejadwal).</p>
         <ul>${graph.nodes.map(n => `<li>${lbl(n.id)}: warna ${r.color[n.id] + 1}</li>`).join('')}</ul>`, r.steps);
    } else if (algo === 'betweenness') {
      const r = G.betweenness(graph);
      if (r.rows.length) highlightNodes = new Set([r.rows[0].id]);
      showResult('Betweenness centrality',
        '<div class="table-wrap"><table><tr><th>Simpul</th><th>Skor</th></tr>' +
        r.rows.map(row => `<tr><td>${esc(row.label)}</td><td>${esc(row.score)}</td></tr>`).join('') +
        '</table></div><p class="muted">Skor tertinggi = perantara tersibuk; kalau simpul itu mati, banyak jalur terpendek harus memutar.</p>', r.steps);
    }
  } catch (err) {
    showError('Terjadi kesalahan: ' + err.message);
  }
  render();
};

/* ---------- Inisialisasi ---------- */
$('edgeList').value = G.toEdgeList(graph);
setMode('geser');
renderSaved();
render();
