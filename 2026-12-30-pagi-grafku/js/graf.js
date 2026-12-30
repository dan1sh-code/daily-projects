'use strict';
/* GrafKu — inti teori graf & optimasi jaringan (tanpa dependensi).
   Model: { directed:boolean, nodes:[{id,label,x,y}], edges:[{id,from,to,weight}] }
   Semua algoritma murni (tidak mengubah graf) dan mengembalikan langkah
   penjelasan berbahasa Indonesia supaya bisa ditampilkan di UI. */

function clone(g) { return JSON.parse(JSON.stringify(g)); }

function validateGraph(g) {
  const errors = [];
  if (!g || typeof g !== 'object') return ['Graf harus berupa objek.'];
  if (!Array.isArray(g.nodes)) errors.push('nodes harus array.');
  if (!Array.isArray(g.edges)) errors.push('edges harus array.');
  if (errors.length) return errors;
  const ids = new Set();
  for (const n of g.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id.trim()) { errors.push('Ada simpul tanpa id.'); continue; }
    if (ids.has(n.id)) errors.push('Id simpul duplikat: ' + n.id);
    ids.add(n.id);
    if (n.x !== undefined && !Number.isFinite(n.x)) errors.push('x simpul ' + n.id + ' bukan angka.');
    if (n.y !== undefined && !Number.isFinite(n.y)) errors.push('y simpul ' + n.id + ' bukan angka.');
  }
  const seen = new Set();
  for (const e of g.edges) {
    if (!e || !ids.has(e.from) || !ids.has(e.to)) { errors.push('Sisi menunjuk simpul tak dikenal: ' + (e && e.from) + ' -> ' + (e && e.to)); continue; }
    if (e.from === e.to) errors.push('Loop pada simpul ' + e.from + ' tidak didukung.');
    if (!Number.isFinite(e.weight)) errors.push('Bobot sisi ' + e.from + '->' + e.to + ' bukan angka.');
    const key = g.directed ? e.from + '>' + e.to : [e.from, e.to].sort().join('|');
    if (seen.has(key)) errors.push('Sisi duplikat: ' + e.from + ' - ' + e.to);
    seen.add(key);
  }
  return errors;
}

function normalizeGraph(g) {
  const out = { directed: !!g.directed, nodes: [], edges: [] };
  (g.nodes || []).forEach((n, i) => out.nodes.push({
    id: String(n.id), label: String(n.label || n.id),
    x: Number.isFinite(n.x) ? n.x : 80 + (i % 6) * 120,
    y: Number.isFinite(n.y) ? n.y : 90 + Math.floor(i / 6) * 120,
  }));
  (g.edges || []).forEach((e, i) => out.edges.push({
    id: String(e.id || 'e' + (i + 1)), from: String(e.from), to: String(e.to),
    weight: Number.isFinite(e.weight) ? e.weight : 1,
  }));
  return out;
}

/* Daftar ketetanggaan. directed=false di sini berarti perlakukan tak-berarah
   (untuk komponen lemah, MST, artikulasi, dst. pada graf berarah). */
function adjacency(g, directed) {
  const dir = directed === undefined ? g.directed : directed;
  const adj = new Map(g.nodes.map(n => [n.id, []]));
  for (const e of g.edges) {
    if (!adj.has(e.from) || !adj.has(e.to)) continue;
    adj.get(e.from).push({ to: e.to, weight: e.weight, edgeId: e.id });
    if (!dir) adj.get(e.to).push({ to: e.from, weight: e.weight, edgeId: e.id });
  }
  for (const list of adj.values()) list.sort((a, b) => a.to < b.to ? -1 : a.to > b.to ? 1 : a.weight - b.weight);
  return adj;
}

function labelOf(g, id) { const n = g.nodes.find(n => n.id === id); return n ? n.label : id; }
function pathLabels(g, path) { return path.map(id => labelOf(g, id)).join(' → '); }

function degreeStats(g) {
  const indeg = new Map(g.nodes.map(n => [n.id, 0]));
  const outdeg = new Map(g.nodes.map(n => [n.id, 0]));
  for (const e of g.edges) {
    outdeg.set(e.from, (outdeg.get(e.from) || 0) + 1);
    indeg.set(e.to, (indeg.get(e.to) || 0) + 1);
    if (!g.directed) { outdeg.set(e.to, (outdeg.get(e.to) || 0) + 1); indeg.set(e.from, (indeg.get(e.from) || 0) + 1); }
  }
  const rows = g.nodes.map(n => ({
    id: n.id, label: n.label, in: indeg.get(n.id) || 0, out: outdeg.get(n.id) || 0,
    degree: g.directed ? (indeg.get(n.id) || 0) + (outdeg.get(n.id) || 0) : (outdeg.get(n.id) || 0),
  })).sort((a, b) => b.degree - a.degree);
  const n = g.nodes.length, m = g.edges.length;
  const maxEdges = g.directed ? n * (n - 1) : n * (n - 1) / 2;
  return {
    rows, nodeCount: n, edgeCount: m,
    density: maxEdges ? m / maxEdges : 0,
    avgDegree: n ? (2 * m) / n : 0,
    isolated: rows.filter(r => r.degree === 0).map(r => r.id),
    totalWeight: g.edges.reduce((s, e) => s + e.weight, 0),
  };
}

function components(g) {
  const adj = adjacency(g, false);
  const seen = new Set(), comps = [];
  for (const n of g.nodes) {
    if (seen.has(n.id)) continue;
    const comp = [], stack = [n.id]; seen.add(n.id);
    while (stack.length) {
      const u = stack.pop(); comp.push(u);
      for (const { to } of adj.get(u)) if (!seen.has(to)) { seen.add(to); stack.push(to); }
    }
    comps.push(comp.sort());
  }
  return comps.sort((a, b) => b.length - a.length);
}

function bfs(g, start) {
  const adj = adjacency(g);
  if (!adj.has(start)) return { ok: false, error: 'Simpul awal tidak ada.' };
  const dist = new Map([[start, 0]]), parent = new Map(), order = [], steps = [];
  const queue = [start];
  while (queue.length) {
    const u = queue.shift(); order.push(u);
    steps.push('Kunjungi ' + labelOf(g, u) + ' (jarak ' + dist.get(u) + ' langkah).');
    for (const { to } of adj.get(u)) {
      if (!dist.has(to)) { dist.set(to, dist.get(u) + 1); parent.set(to, u); queue.push(to); }
    }
  }
  return { ok: true, order, dist: Object.fromEntries(dist), parent: Object.fromEntries(parent), steps,
    unreachable: g.nodes.map(n => n.id).filter(id => !dist.has(id)) };
}

function dfs(g, start) {
  const adj = adjacency(g);
  if (!adj.has(start)) return { ok: false, error: 'Simpul awal tidak ada.' };
  const seen = new Set(), order = [], parent = {}, steps = [];
  (function visit(u, from) {
    seen.add(u); order.push(u); if (from) parent[u] = from;
    steps.push('Masuk ' + labelOf(g, u) + (from ? ' dari ' + labelOf(g, from) : '') + '.');
    for (const { to } of adj.get(u)) if (!seen.has(to)) visit(to, u);
  })(start, null);
  return { ok: true, order, parent, steps, unreachable: g.nodes.map(n => n.id).filter(id => !seen.has(id)) };
}

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item, prio) {
    this.a.push({ item, prio }); let i = this.a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (this.a[p].prio <= this.a[i].prio) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]]; i = p; }
  }
  pop() {
    const top = this.a[0], last = this.a.pop();
    if (this.a.length) {
      this.a[0] = last; let i = 0;
      for (;;) { let s = i; const l = 2 * i + 1, r = l + 1;
        if (l < this.a.length && this.a[l].prio < this.a[s].prio) s = l;
        if (r < this.a.length && this.a[r].prio < this.a[s].prio) s = r;
        if (s === i) break; [this.a[s], this.a[i]] = [this.a[i], this.a[s]]; i = s; }
    }
    return top;
  }
}

function reconstruct(parent, target) {
  const path = []; let cur = target;
  while (cur !== undefined && cur !== null) { path.unshift(cur); cur = parent[cur]; }
  return path;
}

function dijkstra(g, start, target) {
  if (g.edges.some(e => e.weight < 0))
    return { ok: false, error: 'Dijkstra tidak valid dengan bobot negatif — pakai Bellman–Ford.' };
  const adj = adjacency(g);
  if (!adj.has(start)) return { ok: false, error: 'Simpul awal tidak ada.' };
  const dist = {}, parent = {}, done = new Set(), steps = [];
  for (const n of g.nodes) dist[n.id] = Infinity;
  dist[start] = 0;
  const heap = new MinHeap(); heap.push(start, 0);
  while (heap.size) {
    const { item: u, prio: d } = heap.pop();
    if (done.has(u) || d > dist[u]) continue;
    done.add(u);
    steps.push('Finalisasi ' + labelOf(g, u) + ' dengan jarak terpendek ' + d + '.');
    for (const { to, weight } of adj.get(u)) {
      if (d + weight < dist[to]) {
        dist[to] = d + weight; parent[to] = u; heap.push(to, dist[to]);
        steps.push('  Relaksasi ' + labelOf(g, u) + ' → ' + labelOf(g, to) + ': jarak jadi ' + dist[to] + '.');
      }
    }
  }
  const out = { ok: true, dist, parent, steps,
    unreachable: g.nodes.map(n => n.id).filter(id => dist[id] === Infinity) };
  if (target) {
    out.path = dist[target] === Infinity ? [] : reconstruct(parent, target);
    out.pathCost = dist[target];
  }
  return out;
}

function bellmanFord(g, start, target) {
  const ids = g.nodes.map(n => n.id);
  if (!ids.includes(start)) return { ok: false, error: 'Simpul awal tidak ada.' };
  const arcs = [];
  for (const e of g.edges) { arcs.push(e); if (!g.directed) arcs.push({ from: e.to, to: e.from, weight: e.weight }); }
  const dist = {}, parent = {}, steps = [];
  for (const id of ids) dist[id] = Infinity;
  dist[start] = 0;
  for (let i = 0; i < ids.length - 1; i++) {
    let changed = false;
    for (const e of arcs) {
      if (dist[e.from] !== Infinity && dist[e.from] + e.weight < dist[e.to]) {
        dist[e.to] = dist[e.from] + e.weight; parent[e.to] = e.from; changed = true;
      }
    }
    steps.push('Putaran ' + (i + 1) + ': ' + (changed ? 'ada jarak yang membaik.' : 'tidak ada perubahan, berhenti.'));
    if (!changed) break;
  }
  // deteksi siklus negatif yang terjangkau dari start
  let cycleNode = null;
  for (const e of arcs) {
    if (dist[e.from] !== Infinity && dist[e.from] + e.weight < dist[e.to]) { cycleNode = e.to; parent[e.to] = e.from; break; }
  }
  let cycle = null;
  if (cycleNode) {
    let x = cycleNode;
    for (let i = 0; i < ids.length; i++) x = parent[x];
    cycle = [x]; let cur = parent[x];
    while (cur !== x && cur !== undefined) { cycle.push(cur); cur = parent[cur]; }
    cycle.push(x); cycle.reverse();
  }
  const out = { ok: true, dist, parent, steps, negativeCycle: cycle,
    unreachable: ids.filter(id => dist[id] === Infinity) };
  if (target && !cycle) {
    out.path = dist[target] === Infinity ? [] : reconstruct(parent, target);
    out.pathCost = dist[target];
  }
  return out;
}

function floydWarshall(g) {
  const ids = g.nodes.map(n => n.id);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? 0 : Infinity));
  const next = Array.from({ length: n }, () => Array(n).fill(null));
  for (const e of g.edges) {
    const i = idx.get(e.from), j = idx.get(e.to);
    if (e.weight < D[i][j]) { D[i][j] = e.weight; next[i][j] = j; }
    if (!g.directed && e.weight < D[j][i]) { D[j][i] = e.weight; next[j][i] = i; }
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    if (D[i][k] === Infinity) continue;
    for (let j = 0; j < n; j++) {
      if (D[i][k] + D[k][j] < D[i][j]) { D[i][j] = D[i][k] + D[k][j]; next[i][j] = next[i][k]; }
    }
  }
  const negativeCycle = ids.filter((id, i) => D[i][i] < 0);
  let diameter = 0, farPair = null, reachablePairs = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i !== j && D[i][j] !== Infinity) {
      reachablePairs++;
      if (D[i][j] > diameter) { diameter = D[i][j]; farPair = [ids[i], ids[j]]; }
    }
  }
  function path(a, b) {
    const i = idx.get(a), j = idx.get(b);
    if (i === undefined || j === undefined || next[i][j] === null) return a === b ? [a] : [];
    const p = [ids[i]]; let cur = i, guard = 0;
    while (cur !== j && guard++ <= n + 1) { cur = next[cur][j]; if (cur === null) return []; p.push(ids[cur]); }
    return p;
  }
  return { ok: true, ids, dist: D, negativeCycle, diameter, farPair, reachablePairs, path,
    steps: ['Matriks jarak semua pasangan dihitung dengan perantara k satu per satu (O(V³)).',
      farPair ? 'Pasangan terjauh: ' + pathLabels(g, [farPair[0], farPair[1]]) + ' sejauh ' + diameter + '.' : 'Tidak ada pasangan terhubung.'] };
}

class UnionFind {
  constructor(ids) { this.p = new Map(ids.map(id => [id, id])); this.r = new Map(ids.map(id => [id, 0])); }
  find(x) { while (this.p.get(x) !== x) { this.p.set(x, this.p.get(this.p.get(x))); x = this.p.get(x); } return x; }
  union(a, b) {
    let ra = this.find(a), rb = this.find(b);
    if (ra === rb) return false;
    if (this.r.get(ra) < this.r.get(rb)) [ra, rb] = [rb, ra];
    this.p.set(rb, ra);
    if (this.r.get(ra) === this.r.get(rb)) this.r.set(ra, this.r.get(ra) + 1);
    return true;
  }
}

function kruskal(g) {
  const uf = new UnionFind(g.nodes.map(n => n.id));
  const sorted = [...g.edges].sort((a, b) => a.weight - b.weight);
  const chosen = [], steps = [];
  for (const e of sorted) {
    if (uf.union(e.from, e.to)) {
      chosen.push(e);
      steps.push('Ambil ' + labelOf(g, e.from) + ' — ' + labelOf(g, e.to) + ' (' + e.weight + '): menghubungkan dua komponen.');
      if (chosen.length === g.nodes.length - 1) break;
    } else {
      steps.push('Lewati ' + labelOf(g, e.from) + ' — ' + labelOf(g, e.to) + ' (' + e.weight + '): akan membentuk siklus.');
    }
  }
  const comps = components(g);
  return { ok: true, edges: chosen, total: chosen.reduce((s, e) => s + e.weight, 0),
    spanning: comps.length === 1 && chosen.length === Math.max(0, g.nodes.length - 1),
    componentCount: comps.length, steps };
}

function prim(g, start) {
  const adj = adjacency(g, false);
  const startId = start && adj.has(start) ? start : (g.nodes[0] && g.nodes[0].id);
  if (!startId) return { ok: false, error: 'Graf kosong.' };
  const inTree = new Set([startId]), chosen = [], steps = ['Mulai dari ' + labelOf(g, startId) + '.'];
  const heap = new MinHeap();
  const pushEdges = u => { for (const { to, weight, edgeId } of adj.get(u)) if (!inTree.has(to)) heap.push({ from: u, to, weight, edgeId }, weight); };
  pushEdges(startId);
  while (heap.size && inTree.size < g.nodes.length) {
    const { item: e } = heap.pop();
    if (inTree.has(e.to)) continue;
    inTree.add(e.to); chosen.push(e);
    steps.push('Sisi termurah keluar pohon: ' + labelOf(g, e.from) + ' — ' + labelOf(g, e.to) + ' (' + e.weight + ').');
    pushEdges(e.to);
  }
  return { ok: true, edges: chosen, total: chosen.reduce((s, e) => s + e.weight, 0),
    reached: [...inTree], steps };
}

function topoSort(g) {
  if (!g.directed) return { ok: false, error: 'Urutan topologis hanya untuk graf berarah (DAG).' };
  const adj = adjacency(g, true);
  const indeg = new Map(g.nodes.map(n => [n.id, 0]));
  for (const e of g.edges) indeg.set(e.to, indeg.get(e.to) + 1);
  const queue = g.nodes.map(n => n.id).filter(id => indeg.get(id) === 0).sort();
  const order = [], steps = [];
  while (queue.length) {
    const u = queue.shift(); order.push(u);
    steps.push('Ambil ' + labelOf(g, u) + ' (tidak ada prasyarat tersisa).');
    for (const { to } of adj.get(u)) {
      indeg.set(to, indeg.get(to) - 1);
      if (indeg.get(to) === 0) { queue.push(to); queue.sort(); }
    }
  }
  const cyclic = g.nodes.map(n => n.id).filter(id => !order.includes(id));
  return { ok: true, order, cyclic, isDag: cyclic.length === 0, steps };
}

function scc(g) {
  // Kosaraju
  const adj = adjacency(g, true);
  const radj = new Map(g.nodes.map(n => [n.id, []]));
  for (const e of g.edges) if (radj.has(e.to)) radj.get(e.to).push(e.from);
  const seen = new Set(), finish = [];
  function visit(u) { seen.add(u); for (const { to } of adj.get(u)) if (!seen.has(to)) visit(to); finish.push(u); }
  for (const n of g.nodes) if (!seen.has(n.id)) visit(n.id);
  const assigned = new Set(), comps = [];
  for (let i = finish.length - 1; i >= 0; i--) {
    const start = finish[i];
    if (assigned.has(start)) continue;
    const comp = [], stack = [start]; assigned.add(start);
    while (stack.length) { const u = stack.pop(); comp.push(u);
      for (const v of radj.get(u)) if (!assigned.has(v)) { assigned.add(v); stack.push(v); } }
    comps.push(comp.sort());
  }
  return { ok: true, components: comps.sort((a, b) => b.length - a.length),
    steps: ['Kosaraju: DFS pertama mencatat urutan selesai, DFS kedua di graf terbalik memanen tiap SCC.'] };
}

function bipartite(g) {
  const adj = adjacency(g, false);
  const color = {}, steps = [];
  for (const n of g.nodes) {
    if (color[n.id] !== undefined) continue;
    color[n.id] = 0; const queue = [n.id];
    while (queue.length) {
      const u = queue.shift();
      for (const { to } of adj.get(u)) {
        if (color[to] === undefined) { color[to] = 1 - color[u]; queue.push(to); }
        else if (color[to] === color[u]) {
          steps.push('Konflik: ' + labelOf(g, u) + ' dan ' + labelOf(g, to) + ' sewarna — ada siklus ganjil.');
          return { ok: true, isBipartite: false, conflict: [u, to], color, steps };
        }
      }
    }
  }
  const groups = [[], []];
  for (const [id, c] of Object.entries(color)) groups[c].push(id);
  steps.push('Semua sisi menghubungkan dua kelompok berbeda: graf bipartit.');
  return { ok: true, isBipartite: true, groups, color, steps };
}

function articulationAndBridges(g) {
  const adj = adjacency(g, false);
  const disc = {}, low = {}, parent = {}, articulations = new Set(), bridges = [];
  let time = 0;
  function visit(u) {
    disc[u] = low[u] = ++time;
    let children = 0;
    for (const { to: v, edgeId } of adj.get(u)) {
      if (disc[v] === undefined) {
        children++; parent[v] = u; visit(v);
        low[u] = Math.min(low[u], low[v]);
        if (parent[u] === undefined && children > 1) articulations.add(u);
        if (parent[u] !== undefined && low[v] >= disc[u]) articulations.add(u);
        if (low[v] > disc[u]) bridges.push(edgeId);
      } else if (v !== parent[u]) {
        low[u] = Math.min(low[u], disc[v]);
      }
    }
  }
  for (const n of g.nodes) if (disc[n.id] === undefined) visit(n.id);
  const bridgeEdges = g.edges.filter(e => bridges.includes(e.id));
  return { ok: true, articulations: [...articulations], bridges: bridgeEdges,
    steps: ['Tarjan lowlink: simpul artikulasi = titik yang kalau dicabut memutus graf; jembatan = sisi yang kalau diputus memutus graf.'] };
}

function maxFlow(g, source, sink) {
  if (!g.directed) return { ok: false, error: 'Aliran maksimum butuh graf berarah (kapasitas = bobot sisi).' };
  if (source === sink) return { ok: false, error: 'Sumber dan tujuan harus berbeda.' };
  if (g.edges.some(e => e.weight < 0)) return { ok: false, error: 'Kapasitas tidak boleh negatif.' };
  const cap = new Map(); // "a>b" -> sisa kapasitas
  const key = (a, b) => a + '>' + b;
  for (const e of g.edges) cap.set(key(e.from, e.to), (cap.get(key(e.from, e.to)) || 0) + e.weight);
  const adjSet = new Map(g.nodes.map(n => [n.id, new Set()]));
  for (const e of g.edges) { adjSet.get(e.from).add(e.to); adjSet.get(e.to).add(e.from); }
  let flow = 0; const steps = [], augmentations = [];
  for (;;) {
    // BFS di graf residual (Edmonds–Karp)
    const parent = new Map([[source, null]]), queue = [source];
    while (queue.length && !parent.has(sink)) {
      const u = queue.shift();
      for (const v of [...adjSet.get(u)].sort()) {
        if (!parent.has(v) && (cap.get(key(u, v)) || 0) > 0) { parent.set(v, u); queue.push(v); }
      }
    }
    if (!parent.has(sink)) break;
    let bottle = Infinity, cur = sink; const path = [];
    while (cur !== null) { path.unshift(cur); const p = parent.get(cur);
      if (p !== null) bottle = Math.min(bottle, cap.get(key(p, cur)) || 0); cur = p; }
    cur = sink;
    while (parent.get(cur) !== null) { const p = parent.get(cur);
      cap.set(key(p, cur), (cap.get(key(p, cur)) || 0) - bottle);
      cap.set(key(cur, p), (cap.get(key(cur, p)) || 0) + bottle);
      cur = p; }
    flow += bottle; augmentations.push({ path, amount: bottle });
    steps.push('Jalur augmentasi ' + pathLabels(g, path) + ' menambah aliran ' + bottle + ' (total ' + flow + ').');
  }
  // sisi min-cut: dari himpunan terjangkau residual ke luarnya
  const reach = new Set([source]), stack = [source];
  while (stack.length) { const u = stack.pop();
    for (const v of adjSet.get(u)) if (!reach.has(v) && (cap.get(key(u, v)) || 0) > 0) { reach.add(v); stack.push(v); } }
  const cutEdges = g.edges.filter(e => reach.has(e.from) && !reach.has(e.to));
  const edgeFlows = g.edges.map(e => ({ edgeId: e.id, from: e.from, to: e.to, capacity: e.weight,
    flow: e.weight - (cap.get(key(e.from, e.to)) || 0) }));
  steps.push('Tidak ada jalur augmentasi lagi. Aliran maksimum = ' + flow +
    ' = kapasitas potongan minimum (teorema max-flow min-cut).');
  return { ok: true, flow, augmentations, cutEdges,
    cutCapacity: cutEdges.reduce((s, e) => s + e.weight, 0),
    sourceSide: [...reach], edgeFlows, steps };
}

function eulerian(g) {
  const adj = adjacency(g, false);
  const odd = g.nodes.map(n => n.id).filter(id => adj.get(id).length % 2 === 1);
  const comps = components(g).filter(c => c.some(id => adj.get(id).length > 0));
  let kind = 'none';
  if (comps.length <= 1 && odd.length === 0 && g.edges.length) kind = 'circuit';
  else if (comps.length <= 1 && odd.length === 2) kind = 'trail';
  let trail = [];
  if (kind !== 'none') {
    // Hierholzer
    const local = new Map(g.nodes.map(n => [n.id, adj.get(n.id).map(x => ({ ...x }))]));
    const used = new Set();
    const start = kind === 'trail' ? odd[0] : g.edges[0].from;
    const stack = [start], circuit = [];
    while (stack.length) {
      const u = stack[stack.length - 1];
      const nextEdge = local.get(u).find(x => !used.has(x.edgeId));
      if (!nextEdge) { circuit.push(stack.pop()); }
      else { used.add(nextEdge.edgeId); stack.push(nextEdge.to); }
    }
    trail = circuit.reverse();
  }
  return { ok: true, kind, oddVertices: odd, trail,
    steps: [kind === 'circuit' ? 'Semua simpul berderajat genap: ada sirkuit Euler (kembali ke awal, tiap sisi sekali).'
      : kind === 'trail' ? 'Tepat dua simpul berderajat ganjil: ada lintasan Euler dari satu ke yang lain.'
      : 'Simpul ganjil ada ' + odd.length + ' (atau graf terputus): tidak ada lintasan Euler.'] };
}

function greedyColoring(g) {
  const adj = adjacency(g, false);
  const order = [...g.nodes].sort((a, b) => adj.get(b.id).length - adj.get(a.id).length).map(n => n.id);
  const color = {};
  for (const id of order) {
    const used = new Set(adj.get(id).map(x => color[x.to]).filter(c => c !== undefined));
    let c = 0; while (used.has(c)) c++;
    color[id] = c;
  }
  const colorCount = Object.values(color).length ? Math.max(...Object.values(color)) + 1 : 0;
  return { ok: true, color, colorCount, order,
    steps: ['Welsh–Powell: warnai simpul berderajat terbesar dulu dengan warna terkecil yang belum dipakai tetangganya. Butuh ' + colorCount + ' warna.'] };
}

function betweenness(g) {
  // Brandes, tak-berbobot
  const adj = adjacency(g);
  const cb = {}; for (const n of g.nodes) cb[n.id] = 0;
  for (const s of g.nodes.map(n => n.id)) {
    const stack = [], pred = {}, sigma = {}, dist = {};
    for (const n of g.nodes) { pred[n.id] = []; sigma[n.id] = 0; dist[n.id] = -1; }
    sigma[s] = 1; dist[s] = 0;
    const queue = [s];
    while (queue.length) {
      const u = queue.shift(); stack.push(u);
      for (const { to: v } of adj.get(u)) {
        if (dist[v] < 0) { dist[v] = dist[u] + 1; queue.push(v); }
        if (dist[v] === dist[u] + 1) { sigma[v] += sigma[u]; pred[v].push(u); }
      }
    }
    const delta = {}; for (const n of g.nodes) delta[n.id] = 0;
    while (stack.length) {
      const w = stack.pop();
      for (const v of pred[w]) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
      if (w !== s) cb[w] += delta[w];
    }
  }
  if (!g.directed) for (const id of Object.keys(cb)) cb[id] /= 2;
  const rows = g.nodes.map(n => ({ id: n.id, label: n.label, score: Math.round(cb[n.id] * 100) / 100 }))
    .sort((a, b) => b.score - a.score);
  return { ok: true, rows,
    steps: ['Betweenness (Brandes): seberapa sering simpul jadi perantara jalur terpendek antar pasangan lain.'] };
}

function adjacencyMatrix(g) {
  const ids = g.nodes.map(n => n.id);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const M = ids.map(() => ids.map(() => null));
  for (const e of g.edges) {
    M[idx.get(e.from)][idx.get(e.to)] = e.weight;
    if (!g.directed) M[idx.get(e.to)][idx.get(e.from)] = e.weight;
  }
  return { ids, labels: g.nodes.map(n => n.label), matrix: M };
}

/* Format daftar sisi: satu sisi per baris, "A B 5" / "A -> B : 5" / "A,B,5".
   Simpul dibuat otomatis; posisi melingkar. */
function parseEdgeList(text, directed) {
  const nodes = new Map(), edges = [], errors = [];
  const ensure = id => { if (!nodes.has(id)) nodes.set(id, { id, label: id }); };
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const m = line.match(/^(.+?)\s*(?:->|→|,|\s)\s*(.+?)(?:\s*[:,\s]\s*(-?\d+(?:[.,]\d+)?))?$/);
    if (!m) { errors.push('Baris ' + (i + 1) + ' tidak terbaca: "' + line + '"'); return; }
    const from = m[1].trim(), to = m[2].trim();
    const weight = m[3] !== undefined ? parseFloat(m[3].replace(',', '.')) : 1;
    if (!from || !to || from === to) { errors.push('Baris ' + (i + 1) + ': simpul tidak valid.'); return; }
    ensure(from); ensure(to);
    edges.push({ id: 'e' + (edges.length + 1), from, to, weight });
  });
  const list = [...nodes.values()];
  list.forEach((n, i) => {
    const a = (2 * Math.PI * i) / Math.max(1, list.length) - Math.PI / 2;
    n.x = Math.round(400 + 280 * Math.cos(a)); n.y = Math.round(260 + 190 * Math.sin(a));
  });
  const graph = { directed: !!directed, nodes: list, edges };
  return { graph, errors: errors.concat(validateGraph(graph)) };
}

function toEdgeList(g) {
  return g.edges.map(e => labelOf(g, e.from) + (g.directed ? ' -> ' : ' ') + labelOf(g, e.to) + ' ' + e.weight).join('\n');
}

function insights(g) {
  const out = [], stats = degreeStats(g), comps = components(g);
  if (!g.nodes.length) return ['Graf kosong — tambah simpul untuk mulai.'];
  if (comps.length > 1) out.push('Graf terputus jadi ' + comps.length + ' komponen; komponen terbesar berisi ' + comps[0].length + ' dari ' + g.nodes.length + ' simpul.');
  else out.push('Graf terhubung (satu komponen) dengan ' + g.nodes.length + ' simpul dan ' + g.edges.length + ' sisi.');
  if (stats.isolated.length) out.push(stats.isolated.length + ' simpul terisolasi: ' + stats.isolated.map(id => labelOf(g, id)).join(', ') + '.');
  const hub = stats.rows[0];
  if (hub && hub.degree > 0) out.push('Simpul paling terhubung: ' + hub.label + ' (derajat ' + hub.degree + ').');
  if (!g.directed && g.edges.length === g.nodes.length - 1 && comps.length === 1)
    out.push('Sisi = simpul − 1 dan terhubung: graf ini pohon (tepat satu jalur antar simpul).');
  if (!g.directed) {
    const art = articulationAndBridges(g);
    if (art.articulations.length) out.push('Titik rawan putus (artikulasi): ' + art.articulations.map(id => labelOf(g, id)).join(', ') + '.');
    if (art.bridges.length) out.push(art.bridges.length + ' sisi jembatan — putus satu saja, graf terbelah.');
    const bip = bipartite(g);
    out.push(bip.isBipartite ? 'Graf bipartit: simpul bisa dibagi dua kelompok tanpa sisi sekelompok.'
      : 'Bukan bipartit: ada siklus ganjil (sisi konflik ' + bip.conflict.map(id => labelOf(g, id)).join(' — ') + ').');
  } else {
    const topo = topoSort(g);
    out.push(topo.isDag ? 'DAG: tidak ada siklus, urutan topologis tersedia.'
      : 'Ada siklus berarah melibatkan: ' + topo.cyclic.map(id => labelOf(g, id)).join(', ') + '.');
    const s = scc(g).components.filter(c => c.length > 1);
    if (s.length) out.push(s.length + ' komponen kuat (SCC) berisi >1 simpul — di dalamnya semua saling terjangkau.');
  }
  if (g.edges.some(e => e.weight < 0)) out.push('Ada bobot negatif: gunakan Bellman–Ford, bukan Dijkstra.');
  return out;
}

function makeGraph(directed, nodeDefs, edgeDefs) {
  return normalizeGraph({
    directed,
    nodes: nodeDefs.map(([id, x, y, label]) => ({ id, x, y, label: label || id })),
    edges: edgeDefs.map(([from, to, weight], i) => ({ id: 'e' + (i + 1), from, to, weight })),
  });
}

const PRESETS = [
  {
    id: 'kota', name: 'Jaringan kota Lampung (MST & Dijkstra)',
    graph: () => makeGraph(false,
      [['BL', 330, 380, 'Bandar Lampung'], ['MET', 470, 250, 'Metro'], ['PRI', 210, 300, 'Pringsewu'],
       ['KAL', 430, 470, 'Kalianda'], ['KOB', 300, 130, 'Kotabumi'], ['WK', 150, 90, 'Way Kanan'],
       ['TUL', 560, 330, 'Tulang Bawang'], ['LIW', 90, 230, 'Liwa']],
      [['BL', 'MET', 52], ['BL', 'PRI', 37], ['BL', 'KAL', 62], ['MET', 'KOB', 95], ['MET', 'TUL', 85],
       ['PRI', 'LIW', 110], ['KOB', 'WK', 80], ['KOB', 'LIW', 120], ['BL', 'KOB', 115], ['PRI', 'KOB', 105],
       ['MET', 'PRI', 75], ['KAL', 'MET', 105]]),
  },
  {
    id: 'dependensi', name: 'Dependensi tugas kuliah (topologis)',
    graph: () => makeGraph(true,
      [['ALPRO', 90, 120, 'Algoritma'], ['STRUK', 250, 90, 'Struktur Data'], ['BASDAT', 250, 230, 'Basis Data'],
       ['SISTEM', 420, 90, 'Sistem Operasi'], ['WEB', 420, 230, 'Pemrograman Web'], ['SKRIPSI', 600, 160, 'Skripsi'],
       ['MATDIS', 90, 300, 'Matematika Diskrit'], ['GRAF', 420, 360, 'Teori Graf']],
      [['ALPRO', 'STRUK', 1], ['ALPRO', 'BASDAT', 1], ['MATDIS', 'GRAF', 1], ['STRUK', 'SISTEM', 1],
       ['STRUK', 'GRAF', 1], ['BASDAT', 'WEB', 1], ['SISTEM', 'SKRIPSI', 1], ['WEB', 'SKRIPSI', 1], ['GRAF', 'SKRIPSI', 1]]),
  },
  {
    id: 'pipa', name: 'Jaringan pipa air (aliran maksimum)',
    graph: () => makeGraph(true,
      [['S', 80, 260, 'Sumber'], ['V1', 300, 130, 'Pompa 1'], ['V2', 300, 390, 'Pompa 2'],
       ['V3', 520, 130, 'Tangki 3'], ['V4', 520, 390, 'Tangki 4'], ['T', 700, 260, 'Kota']],
      [['S', 'V1', 16], ['S', 'V2', 13], ['V1', 'V3', 12], ['V2', 'V1', 4], ['V2', 'V4', 14],
       ['V3', 'V2', 9], ['V3', 'T', 20], ['V4', 'V3', 7], ['V4', 'T', 4]]),
  },
  {
    id: 'sosial', name: 'Jaringan pertemanan (artikulasi & betweenness)',
    graph: () => makeGraph(false,
      [['A', 130, 130, 'Andi'], ['B', 260, 90, 'Budi'], ['C', 250, 240, 'Citra'], ['D', 400, 170, 'Dodi'],
       ['E', 540, 100, 'Eka'], ['F', 560, 250, 'Fajar'], ['G', 680, 170, 'Gita'], ['H', 680, 330, 'Hadi']],
      [['A', 'B', 1], ['B', 'C', 1], ['A', 'C', 1], ['C', 'D', 1], ['D', 'E', 1], ['D', 'F', 1],
       ['E', 'F', 1], ['F', 'G', 1], ['G', 'H', 1], ['F', 'H', 1]]),
  },
  {
    id: 'negatif', name: 'Rute dengan diskon (Bellman–Ford)',
    graph: () => makeGraph(true,
      [['S', 90, 260, 'Start'], ['A', 280, 120, 'A'], ['B', 280, 400, 'B'], ['C', 480, 120, 'C'],
       ['D', 480, 400, 'D'], ['T', 670, 260, 'Tujuan']],
      [['S', 'A', 6], ['S', 'B', 7], ['A', 'C', 5], ['A', 'D', 8], ['A', 'B', -4], ['B', 'C', -3],
       ['B', 'D', 9], ['C', 'T', 2], ['D', 'T', 7], ['D', 'C', -2]]),
  },
  {
    id: 'jadwal', name: 'Jadwal ujian (pewarnaan graf)',
    graph: () => makeGraph(false,
      [['KALK', 150, 130, 'Kalkulus'], ['FIS', 330, 90, 'Fisika'], ['KIM', 500, 150, 'Kimia'],
       ['BIO', 620, 300, 'Biologi'], ['STAT', 430, 320, 'Statistika'], ['ALPRO', 240, 300, 'Algoritma'],
       ['ING', 120, 420, 'Inggris']],
      [['KALK', 'FIS', 1], ['KALK', 'STAT', 1], ['KALK', 'ALPRO', 1], ['FIS', 'KIM', 1], ['FIS', 'STAT', 1],
       ['KIM', 'BIO', 1], ['BIO', 'STAT', 1], ['STAT', 'ALPRO', 1], ['ALPRO', 'ING', 1], ['KALK', 'ING', 1]]),
  },
];

const api = { clone, validateGraph, normalizeGraph, adjacency, degreeStats, components, bfs, dfs,
  dijkstra, bellmanFord, floydWarshall, kruskal, prim, topoSort, scc, bipartite,
  articulationAndBridges, maxFlow, eulerian, greedyColoring, betweenness, adjacencyMatrix,
  parseEdgeList, toEdgeList, insights, labelOf, pathLabels, PRESETS, MinHeap, UnionFind };

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.GrafKu = api;
