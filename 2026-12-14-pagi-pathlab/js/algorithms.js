// Mesin pencarian jalur PathLab: BFS, Dijkstra, A*, dan Greedy Best-First.
// Keempatnya berbagi satu kerangka pencarian; yang membedakan hanya
// prioritas antrian (f = g, f = g+h, f = h, atau urutan masuk untuk BFS).

import { HEURISTICS, isWall, key, neighbors, parseKey, pathCost, pathLength } from "./grid.js";

export const ALGORITHMS = Object.freeze({
  astar: { label: "A*", usesHeuristic: true, optimal: true },
  dijkstra: { label: "Dijkstra", usesHeuristic: false, optimal: true },
  bfs: { label: "Breadth-First (BFS)", usesHeuristic: false, optimal: false },
  greedy: { label: "Greedy Best-First", usesHeuristic: true, optimal: false },
});

/** Binary min-heap sederhana dengan tie-breaker urutan masuk (FIFO). */
export class MinHeap {
  constructor() {
    this.items = [];
    this.counter = 0;
  }

  get size() {
    return this.items.length;
  }

  push(value, priority) {
    const item = { value, priority, order: this.counter };
    this.counter += 1;
    this.items.push(item);
    this.#bubbleUp(this.items.length - 1);
  }

  pop() {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this.#sinkDown(0);
    }
    return top.value;
  }

  #less(a, b) {
    if (a.priority !== b.priority) return a.priority < b.priority;
    return a.order < b.order;
  }

  #bubbleUp(i) {
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (!this.#less(this.items[i], this.items[parent])) break;
      [this.items[i], this.items[parent]] = [this.items[parent], this.items[i]];
      i = parent;
    }
  }

  #sinkDown(i) {
    const n = this.items.length;
    for (;;) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < n && this.#less(this.items[left], this.items[smallest])) smallest = left;
      if (right < n && this.#less(this.items[right], this.items[smallest])) smallest = right;
      if (smallest === i) break;
      [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
      i = smallest;
    }
  }
}

function reconstructPath(cameFrom, goalKey) {
  const path = [];
  let current = goalKey;
  while (current !== undefined) {
    path.push(parseKey(current));
    current = cameFrom.get(current);
  }
  return path.reverse();
}

/**
 * Jalankan satu algoritma pencarian.
 * Mengembalikan { found, path, visited, expanded, cost, length } —
 * `visited` adalah urutan sel yang diekspansi (untuk animasi),
 * `path` jalur start→goal (kosong bila tidak ketemu).
 */
export function search(grid, start, goal, options = {}) {
  const {
    algorithm = "astar",
    heuristic = "manhattan",
    diagonal = false,
  } = options;
  if (!ALGORITHMS[algorithm]) throw new Error(`Algoritma tidak dikenal: ${algorithm}`);
  const h = HEURISTICS[heuristic];
  if (!h) throw new Error(`Heuristik tidak dikenal: ${heuristic}`);
  if (isWall(grid, start.r, start.c)) throw new Error("Titik awal berada di dalam dinding");
  if (isWall(grid, goal.r, goal.c)) throw new Error("Titik tujuan berada di dalam dinding");

  const priorityOf = (g, node) => {
    switch (algorithm) {
      case "dijkstra":
        return g;
      case "greedy":
        return h(node, goal);
      case "bfs":
        return 0; // FIFO murni lewat tie-breaker heap
      case "astar":
      default:
        return g + h(node, goal);
    }
  };

  const startKey = key(start.r, start.c);
  const goalKey = key(goal.r, goal.c);
  const gScore = new Map([[startKey, 0]]);
  const cameFrom = new Map();
  const closed = new Set();
  const visited = [];
  const open = new MinHeap();
  open.push({ r: start.r, c: start.c }, priorityOf(0, start));

  let found = false;
  while (open.size > 0) {
    const current = open.pop();
    const currentKey = key(current.r, current.c);
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);
    visited.push({ r: current.r, c: current.c });

    if (currentKey === goalKey) {
      found = true;
      break;
    }

    const g = gScore.get(currentKey);
    for (const next of neighbors(grid, current.r, current.c, { diagonal })) {
      const nextKey = key(next.r, next.c);
      if (closed.has(nextKey)) continue;
      // BFS menghitung langkah, bukan biaya medan.
      const stepCost = algorithm === "bfs" ? 1 : next.cost;
      const tentative = g + stepCost;
      if (tentative < (gScore.get(nextKey) ?? Infinity)) {
        gScore.set(nextKey, tentative);
        cameFrom.set(nextKey, currentKey);
        open.push({ r: next.r, c: next.c }, priorityOf(tentative, next));
      }
    }
  }

  const path = found ? reconstructPath(cameFrom, goalKey) : [];
  return {
    algorithm,
    found,
    path,
    visited,
    expanded: visited.length,
    cost: found ? pathCost(grid, path) : null,
    length: found ? pathLength(path) : null,
  };
}

/** Jalankan keempat algoritma pada grid yang sama untuk dibandingkan. */
export function compareAlgorithms(grid, start, goal, options = {}) {
  return Object.keys(ALGORITHMS).map((algorithm) => {
    const started = performance.now();
    const result = search(grid, start, goal, { ...options, algorithm });
    return {
      algorithm,
      label: ALGORITHMS[algorithm].label,
      optimal: ALGORITHMS[algorithm].optimal,
      found: result.found,
      expanded: result.expanded,
      cost: result.cost,
      length: result.length,
      pathCells: result.path.length,
      durationMs: performance.now() - started,
    };
  });
}
