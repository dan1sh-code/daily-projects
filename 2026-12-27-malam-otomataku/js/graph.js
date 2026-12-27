// Render graf automata sebagai SVG: layout berlapis BFS, panah start,
// accept double-circle, self-loop, label transisi digabung dan dikompresi
// menjadi range (mis. a-c), serta sorotan state aktif untuk simulasi.

import { compressChars } from './regex.js';

let renderCounter = 0;

// Normalisasi NFA menjadi format graf {states, start, edges}.
// Transisi epsilon berlabel ε; transisi simbol digabung per pasangan state.
export function nfaToGraph(nfa) {
  const states = nfa.states.map((s) => ({
    id: s.id,
    label: `q${s.id}`,
    accept: s.id === nfa.accept,
  }));
  const merged = new Map();
  for (const state of nfa.states) {
    for (const t of state.transitions) {
      const key = `${state.id}->${t.to}`;
      if (!merged.has(key)) merged.set(key, { from: state.id, to: t.to, eps: false, chars: [] });
      const edge = merged.get(key);
      if (t.symbols === null) edge.eps = true;
      else edge.chars.push(...t.symbols);
    }
  }
  const edges = [...merged.values()].map((e) => ({
    from: e.from,
    to: e.to,
    label: [e.eps ? 'ε' : null, e.chars.length ? compressChars(e.chars) : null]
      .filter(Boolean)
      .join(', '),
  }));
  return { states, start: nfa.start, edges };
}

// Normalisasi DFA; transisi dengan target sama digabung labelnya.
export function dfaToGraph(dfa) {
  const states = dfa.states.map((s) => ({
    id: s.id,
    label: s.name ?? `q${s.id}`,
    accept: s.accept,
    isDead: Boolean(s.isDead),
  }));
  const merged = new Map();
  for (const state of dfa.states) {
    for (const [char, target] of Object.entries(state.transitions)) {
      const key = `${state.id}->${target}`;
      if (!merged.has(key)) merged.set(key, { from: state.id, to: target, chars: [] });
      merged.get(key).chars.push(char);
    }
  }
  const edges = [...merged.values()].map((e) => ({
    from: e.from,
    to: e.to,
    label: compressChars(e.chars),
  }));
  return { states, start: dfa.start, edges };
}

// Layout berlapis: lapisan = jarak BFS dari start; state tak terjangkau
// ditaruh di lapisan terakhir.
export function layoutGraph(graph) {
  const adjacency = new Map(graph.states.map((s) => [s.id, []]));
  for (const e of graph.edges) adjacency.get(e.from)?.push(e.to);
  const layer = new Map([[graph.start, 0]]);
  const queue = [graph.start];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const next of adjacency.get(id) ?? []) {
      if (!layer.has(next)) {
        layer.set(next, layer.get(id) + 1);
        queue.push(next);
      }
    }
  }
  const maxLayer = Math.max(0, ...layer.values());
  for (const s of graph.states) {
    if (!layer.has(s.id)) layer.set(s.id, maxLayer + 1);
  }
  const byLayer = new Map();
  for (const s of graph.states) {
    const l = layer.get(s.id);
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l).push(s.id);
  }
  const layers = [...byLayer.keys()].sort((a, b) => a - b);
  const maxPerLayer = Math.max(...[...byLayer.values()].map((v) => v.length));
  const dx = 185;
  const dy = 118;
  const width = Math.max(420, layers.length * dx + 90);
  const height = Math.max(300, maxPerLayer * dy + 90);
  const positions = new Map();
  layers.forEach((l, layerIndex) => {
    const ids = byLayer.get(l).sort((a, b) => a - b);
    ids.forEach((id, i) => {
      positions.set(id, {
        x: 95 + layerIndex * dx,
        y: height / 2 + (i - (ids.length - 1) / 2) * dy,
      });
    });
  });
  return { positions, width, height };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const R = 27; // jari-jari lingkaran state

function el(name, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== null) node.textContent = text;
  return node;
}

// Merender graf ke dalam container. options.activeStates: Set id state yang
// disorot (simulasi). Mengembalikan {svg, width, height}.
export function renderGraph(container, graph, options = {}) {
  const active = options.activeStates ?? new Set();
  const { positions, width, height } = layoutGraph(graph);
  const markerId = `arrow-${++renderCounter}`;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    class: 'automaton-svg',
    role: 'img',
    'aria-label': 'Graf automata',
  });
  svg.dataset.baseWidth = width;
  svg.dataset.baseHeight = height;

  const defs = el('defs');
  const marker = el('marker', {
    id: markerId,
    viewBox: '0 0 10 10',
    refX: 9,
    refY: 5,
    markerWidth: 7,
    markerHeight: 7,
    orient: 'auto-start-reverse',
  });
  marker.appendChild(el('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'arrow-head' }));
  defs.appendChild(marker);
  svg.appendChild(defs);

  const edgeKeys = new Set(graph.edges.map((e) => `${e.from}->${e.to}`));

  // Panah start dari kiri.
  const startPos = positions.get(graph.start);
  svg.appendChild(
    el('line', {
      x1: startPos.x - R - 42,
      y1: startPos.y,
      x2: startPos.x - R - 3,
      y2: startPos.y,
      class: 'edge-line start-arrow',
      'marker-end': `url(#${markerId})`,
    }),
  );
  svg.appendChild(
    el('text', { x: startPos.x - R - 44, y: startPos.y - 10, class: 'start-label' }, 'start'),
  );

  for (const edge of graph.edges) {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    let pathD;
    let labelX;
    let labelY;
    if (edge.from === edge.to) {
      // Self-loop di atas state.
      pathD = `M ${a.x - 13} ${a.y - R + 4} C ${a.x - 34} ${a.y - R - 46}, ${a.x + 34} ${a.y - R - 46}, ${a.x + 13} ${a.y - R + 4}`;
      labelX = a.x;
      labelY = a.y - R - 40;
    } else {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const hasReverse = edgeKeys.has(`${edge.to}->${edge.from}`);
      const bend = hasReverse ? 34 : Math.min(26, dist * 0.12) * (dy === 0 ? 0 : 1);
      const midX = (a.x + b.x) / 2 - uy * bend;
      const midY = (a.y + b.y) / 2 + ux * bend;
      const sx = a.x + ux * R;
      const sy = a.y + uy * R;
      const ex = b.x - ux * (R + 4);
      const ey = b.y - uy * (R + 4);
      pathD = `M ${sx} ${sy} Q ${midX} ${midY} ${ex} ${ey}`;
      labelX = (sx + 2 * midX + ex) / 4;
      labelY = (sy + 2 * midY + ey) / 4 - 6;
    }
    svg.appendChild(
      el('path', { d: pathD, class: 'edge-line', 'marker-end': `url(#${markerId})` }),
    );
    const label = el(
      'text',
      { x: labelX, y: labelY, class: 'edge-label', 'text-anchor': 'middle' },
      edge.label,
    );
    svg.appendChild(label);
  }

  for (const state of graph.states) {
    const pos = positions.get(state.id);
    const group = el('g', {
      class:
        'state-node' +
        (active.has(state.id) ? ' active' : '') +
        (state.isDead ? ' dead' : ''),
    });
    group.appendChild(el('circle', { cx: pos.x, cy: pos.y, r: R, class: 'state-circle' }));
    if (state.accept) {
      group.appendChild(
        el('circle', { cx: pos.x, cy: pos.y, r: R - 5, class: 'state-circle inner' }),
      );
    }
    group.appendChild(
      el(
        'text',
        { x: pos.x, y: pos.y + 5, class: 'state-label', 'text-anchor': 'middle' },
        state.label,
      ),
    );
    svg.appendChild(group);
  }

  container.replaceChildren(svg);
  return { svg, width, height };
}

// Zoom dengan mengubah viewBox mengelilingi titik tengah (factor < 1 memperbesar).
export function setGraphZoom(svg, zoom) {
  const w = Number(svg.dataset.baseWidth);
  const h = Number(svg.dataset.baseHeight);
  const vw = w / zoom;
  const vh = h / zoom;
  svg.setAttribute('viewBox', `${(w - vw) / 2} ${(h - vh) / 2} ${vw} ${vh}`);
}
