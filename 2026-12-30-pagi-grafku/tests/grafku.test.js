'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/graf.js');

const preset = id => G.PRESETS.find(p => p.id === id).graph();
function mk(directed, nodes, edges) {
  return G.normalizeGraph({
    directed,
    nodes: nodes.map(id => ({ id, label: id })),
    edges: edges.map(([from, to, weight], i) => ({ id: 'e' + (i + 1), from, to, weight })),
  });
}

test('semua preset valid', () => {
  for (const p of G.PRESETS) assert.deepEqual(G.validateGraph(p.graph()), [], p.id);
});

test('validasi menangkap duplikat, loop, dan simpul tak dikenal', () => {
  const bad = mk(false, ['A', 'B'], [['A', 'B', 1], ['B', 'A', 2], ['A', 'A', 1], ['A', 'Z', 1]]);
  const errors = G.validateGraph(bad).join(' ');
  assert.match(errors, /duplikat/);
  assert.match(errors, /Loop/);
  assert.match(errors, /tak dikenal/);
});

test('Dijkstra preset kota: jalur & biaya konsisten dengan Floyd', () => {
  const kota = preset('kota');
  const d = G.dijkstra(kota, 'BL', 'WK');
  assert.equal(d.ok, true);
  assert.equal(d.path[0], 'BL');
  assert.equal(d.path[d.path.length - 1], 'WK');
  // biaya jalur = jumlah bobot sisi di jalur
  let sum = 0;
  for (let i = 0; i + 1 < d.path.length; i++) {
    const e = kota.edges.find(x =>
      (x.from === d.path[i] && x.to === d.path[i + 1]) || (x.to === d.path[i] && x.from === d.path[i + 1]));
    assert.ok(e, 'sisi jalur harus ada');
    sum += e.weight;
  }
  assert.equal(sum, d.pathCost);
  const f = G.floydWarshall(kota);
  assert.equal(f.dist[f.ids.indexOf('BL')][f.ids.indexOf('WK')], d.pathCost);
});

test('Dijkstra menolak bobot negatif dan menandai tak terjangkau', () => {
  assert.equal(G.dijkstra(preset('negatif'), 'S', 'T').ok, false);
  const g = mk(false, ['A', 'B', 'C'], [['A', 'B', 3]]);
  const r = G.dijkstra(g, 'A', 'C');
  assert.deepEqual(r.path, []);
  assert.deepEqual(r.unreachable, ['C']);
});

test('Bellman–Ford preset diskon menemukan jalur termurah 1', () => {
  const r = G.bellmanFord(preset('negatif'), 'S', 'T');
  assert.equal(r.negativeCycle, null);
  assert.equal(r.pathCost, 1);
  assert.deepEqual(r.path, ['S', 'A', 'B', 'C', 'T']);
});

test('Bellman–Ford mendeteksi siklus negatif', () => {
  const g = mk(true, ['S', 'A', 'B'], [['S', 'A', 1], ['A', 'B', -3], ['B', 'A', 1]]);
  const r = G.bellmanFord(g, 'S', 'B');
  assert.ok(r.negativeCycle && r.negativeCycle.length >= 3);
});

test('Floyd–Warshall: diameter & path konsisten', () => {
  const g = mk(false, ['A', 'B', 'C', 'D'], [['A', 'B', 1], ['B', 'C', 2], ['C', 'D', 3], ['A', 'D', 10]]);
  const f = G.floydWarshall(g);
  assert.equal(f.diameter, 6);
  assert.deepEqual(f.path('A', 'D'), ['A', 'B', 'C', 'D']);
  assert.equal(f.reachablePairs, 12);
});

test('Kruskal dan Prim sepakat soal total MST (semua preset tak berarah)', () => {
  for (const id of ['kota', 'sosial', 'jadwal']) {
    const g = preset(id);
    assert.equal(G.kruskal(g).total, G.prim(g).total, id);
    assert.equal(G.kruskal(g).edges.length, g.nodes.length - 1, id);
  }
});

test('Kruskal pada graf terputus menghasilkan hutan', () => {
  const g = mk(false, ['A', 'B', 'C', 'D'], [['A', 'B', 1], ['C', 'D', 2]]);
  const r = G.kruskal(g);
  assert.equal(r.spanning, false);
  assert.equal(r.componentCount, 2);
  assert.equal(r.total, 3);
});

test('topologis: urutan menghormati semua prasyarat; siklus terdeteksi', () => {
  const g = preset('dependensi');
  const r = G.topoSort(g);
  assert.equal(r.isDag, true);
  const pos = new Map(r.order.map((id, i) => [id, i]));
  for (const e of g.edges) assert.ok(pos.get(e.from) < pos.get(e.to), e.from + ' sebelum ' + e.to);
  const cyclic = mk(true, ['A', 'B', 'C'], [['A', 'B', 1], ['B', 'C', 1], ['C', 'A', 1]]);
  const r2 = G.topoSort(cyclic);
  assert.equal(r2.isDag, false);
  assert.deepEqual(r2.cyclic.sort(), ['A', 'B', 'C']);
  assert.equal(G.topoSort(preset('kota')).ok, false);
});

test('SCC Kosaraju memisahkan komponen kuat', () => {
  const g = mk(true, ['A', 'B', 'C', 'D', 'E'],
    [['A', 'B', 1], ['B', 'A', 1], ['B', 'C', 1], ['C', 'D', 1], ['D', 'C', 1], ['D', 'E', 1]]);
  const comps = G.scc(g).components.map(c => c.join('')).sort();
  assert.deepEqual(comps, ['AB', 'CD', 'E']);
});

test('aliran maksimum preset pipa = 23 = kapasitas min-cut', () => {
  const r = G.maxFlow(preset('pipa'), 'S', 'T');
  assert.equal(r.flow, 23);
  assert.equal(r.cutCapacity, 23);
  // kekekalan aliran di simpul tengah
  for (const mid of ['V1', 'V2', 'V3', 'V4']) {
    const masuk = r.edgeFlows.filter(e => e.to === mid).reduce((s, e) => s + e.flow, 0);
    const keluar = r.edgeFlows.filter(e => e.from === mid).reduce((s, e) => s + e.flow, 0);
    assert.equal(masuk, keluar, mid);
  }
  for (const e of r.edgeFlows) assert.ok(e.flow <= e.capacity);
});

test('aliran maksimum menolak graf tak berarah & sumber=tujuan', () => {
  assert.equal(G.maxFlow(preset('kota'), 'BL', 'MET').ok, false);
  assert.equal(G.maxFlow(preset('pipa'), 'S', 'S').ok, false);
});

test('bipartit: pohon ya, segitiga tidak', () => {
  assert.equal(G.bipartite(mk(false, ['A', 'B', 'C'], [['A', 'B', 1], ['B', 'C', 1]])).isBipartite, true);
  const tri = G.bipartite(mk(false, ['A', 'B', 'C'], [['A', 'B', 1], ['B', 'C', 1], ['A', 'C', 1]]));
  assert.equal(tri.isBipartite, false);
  assert.ok(tri.conflict);
});

test('artikulasi & jembatan cocok dengan brute-force cabut-satu', () => {
  for (const id of ['kota', 'sosial', 'jadwal']) {
    const g = preset(id);
    const r = G.articulationAndBridges(g);
    const base = G.components(g).length;
    // brute-force artikulasi
    const bruteArt = g.nodes.map(n => n.id).filter(vid => {
      const sub = { directed: false,
        nodes: g.nodes.filter(n => n.id !== vid),
        edges: g.edges.filter(e => e.from !== vid && e.to !== vid) };
      return G.components(sub).length > base;
    }).sort();
    assert.deepEqual([...r.articulations].sort(), bruteArt, id + ' artikulasi');
    const bruteBridge = g.edges.filter(e => {
      const sub = { directed: false, nodes: g.nodes, edges: g.edges.filter(x => x.id !== e.id) };
      return G.components(sub).length > base;
    }).map(e => e.id).sort();
    assert.deepEqual(r.bridges.map(e => e.id).sort(), bruteBridge, id + ' jembatan');
  }
});

test('Euler: sirkuit, lintasan, dan mustahil', () => {
  const square = mk(false, ['A', 'B', 'C', 'D'], [['A', 'B', 1], ['B', 'C', 1], ['C', 'D', 1], ['D', 'A', 1]]);
  const r1 = G.eulerian(square);
  assert.equal(r1.kind, 'circuit');
  assert.equal(r1.trail.length, 5);
  assert.equal(r1.trail[0], r1.trail[4]);
  const path = mk(false, ['A', 'B', 'C'], [['A', 'B', 1], ['B', 'C', 1]]);
  const r2 = G.eulerian(path);
  assert.equal(r2.kind, 'trail');
  assert.deepEqual(r2.trail, ['A', 'B', 'C']);
  const star = mk(false, ['A', 'B', 'C', 'D'], [['A', 'B', 1], ['A', 'C', 1], ['A', 'D', 1]]);
  assert.equal(G.eulerian(star).kind, 'none');
});

test('pewarnaan Welsh–Powell selalu sah (tetangga beda warna)', () => {
  for (const p of G.PRESETS) {
    const g = p.graph();
    const r = G.greedyColoring(g);
    for (const e of g.edges) assert.notEqual(r.color[e.from], r.color[e.to], p.id);
    assert.ok(r.colorCount >= 1);
  }
  // klik K4 butuh tepat 4 warna
  const k4 = mk(false, ['A', 'B', 'C', 'D'],
    [['A', 'B', 1], ['A', 'C', 1], ['A', 'D', 1], ['B', 'C', 1], ['B', 'D', 1], ['C', 'D', 1]]);
  assert.equal(G.greedyColoring(k4).colorCount, 4);
});

test('betweenness: pusat bintang tertinggi, daun nol', () => {
  const star = mk(false, ['P', 'A', 'B', 'C', 'D'],
    [['P', 'A', 1], ['P', 'B', 1], ['P', 'C', 1], ['P', 'D', 1]]);
  const rows = G.betweenness(star).rows;
  assert.equal(rows[0].id, 'P');
  assert.equal(rows[0].score, 6); // C(4,2) pasangan daun
  assert.ok(rows.slice(1).every(r => r.score === 0));
});

test('BFS/DFS mengunjungi semua simpul terjangkau', () => {
  const g = preset('sosial');
  assert.equal(G.bfs(g, 'A').order.length, 8);
  assert.equal(G.dfs(g, 'A').order.length, 8);
  assert.equal(G.bfs(g, 'A').dist.H, 4);
});

test('parser daftar sisi: format campuran, desimal koma, error berbaris', () => {
  const { graph, errors } = G.parseEdgeList('A B 5\nB -> C : 2,5\n# komentar\nC D\n', true);
  assert.deepEqual(errors, []);
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.edges[1].weight, 2.5);
  assert.equal(graph.edges[2].weight, 1);
  const bad = G.parseEdgeList('A A 3', false);
  assert.ok(bad.errors.length >= 1);
});

test('roundtrip daftar sisi mempertahankan sisi & bobot', () => {
  const g = preset('pipa');
  const { graph, errors } = G.parseEdgeList(G.toEdgeList(g), true);
  assert.deepEqual(errors, []);
  assert.equal(graph.edges.length, g.edges.length);
  assert.equal(graph.edges.reduce((s, e) => s + e.weight, 0),
    g.edges.reduce((s, e) => s + e.weight, 0));
});

test('statistik & insight masuk akal', () => {
  const kota = preset('kota');
  const s = G.degreeStats(kota);
  assert.equal(s.nodeCount, 8);
  assert.equal(s.rows[0].label, 'Metro');
  assert.ok(G.insights(kota).some(t => /terhubung/.test(t)));
  assert.ok(G.insights(preset('dependensi')).some(t => /DAG/.test(t)));
  const m = G.adjacencyMatrix(kota);
  assert.equal(m.matrix[m.ids.indexOf('BL')][m.ids.indexOf('MET')], 52);
  assert.equal(m.matrix[m.ids.indexOf('MET')][m.ids.indexOf('BL')], 52);
});

test('komponen: graf terputus terhitung benar', () => {
  const g = mk(false, ['A', 'B', 'C', 'D', 'E'], [['A', 'B', 1], ['C', 'D', 1]]);
  const comps = G.components(g).map(c => c.join('')).sort();
  assert.deepEqual(comps, ['AB', 'CD', 'E']);
});
