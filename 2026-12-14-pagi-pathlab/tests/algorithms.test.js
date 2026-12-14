import assert from "node:assert/strict";
import test from "node:test";

import { CELL, createGrid } from "../js/grid.js";
import { MinHeap, compareAlgorithms, search } from "../js/algorithms.js";
import { mulberry32, randomWalls, recursiveDivision } from "../js/maze.js";

function gridFrom(rows) {
  const grid = createGrid(rows.length, rows[0].length);
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      grid.cells[r][c] = ch === "#" ? CELL.WALL : ch === "~" ? CELL.TERRAIN : CELL.EMPTY;
    });
  });
  return grid;
}

test("MinHeap mengeluarkan item dari prioritas terkecil, FIFO saat seri", () => {
  const heap = new MinHeap();
  heap.push("c", 3);
  heap.push("a", 1);
  heap.push("b1", 2);
  heap.push("b2", 2);
  assert.deepEqual([heap.pop(), heap.pop(), heap.pop(), heap.pop()], ["a", "b1", "b2", "c"]);
  assert.equal(heap.pop(), undefined);
});

test("grid kosong: A* menemukan jalur lurus dengan biaya = jarak Manhattan", () => {
  const grid = createGrid(5, 8);
  const result = search(grid, { r: 2, c: 1 }, { r: 2, c: 6 }, { algorithm: "astar" });
  assert.equal(result.found, true);
  assert.equal(result.cost, 5);
  assert.equal(result.path.length, 6);
  assert.deepEqual(result.path[0], { r: 2, c: 1 });
  assert.deepEqual(result.path.at(-1), { r: 2, c: 6 });
});

test("dinding penuh tanpa celah: tidak ada jalur", () => {
  const grid = gridFrom([
    "..#..",
    "..#..",
    "..#..",
  ]);
  for (const algorithm of ["astar", "dijkstra", "bfs", "greedy"]) {
    const result = search(grid, { r: 1, c: 0 }, { r: 1, c: 4 }, { algorithm });
    assert.equal(result.found, false, algorithm);
    assert.equal(result.cost, null, algorithm);
    assert.equal(result.path.length, 0, algorithm);
  }
});

test("A* menghindari medan berat bila jalan memutar lebih murah", () => {
  // Jalur lurus melewati 3 sel medan (biaya 5*3+1=16), memutar lewat
  // baris atas hanya 6 langkah biasa.
  const grid = gridFrom([
    ".....",
    ".~~~.",
    ".....",
  ]);
  const result = search(grid, { r: 1, c: 0 }, { r: 1, c: 4 }, { algorithm: "astar" });
  assert.equal(result.found, true);
  assert.equal(result.cost, 6);
  assert.ok(result.path.every((p) => grid.cells[p.r][p.c] !== CELL.TERRAIN));
});

test("BFS mengabaikan biaya medan: langkah tersedikit, bukan termurah", () => {
  const grid = gridFrom([
    ".....",
    ".~~~.",
    ".....",
  ]);
  const bfs = search(grid, { r: 1, c: 0 }, { r: 1, c: 4 }, { algorithm: "bfs" });
  assert.equal(bfs.path.length, 5); // lurus menembus rawa
  assert.equal(bfs.cost, 16);
});

test("A* dan Dijkstra selalu sama-sama optimal di peta acak", () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    const start = { r: 0, c: 0 };
    const goal = { r: 14, c: 19 };
    const grid = randomWalls(createGrid(15, 20), 0.25, mulberry32(seed), [start, goal]);
    const astar = search(grid, start, goal, { algorithm: "astar" });
    const dijkstra = search(grid, start, goal, { algorithm: "dijkstra" });
    assert.equal(astar.found, dijkstra.found, `seed ${seed}`);
    if (astar.found) {
      assert.ok(Math.abs(astar.cost - dijkstra.cost) < 1e-9, `seed ${seed}`);
      // Heuristik yang baik membuat A* mengekspansi tidak lebih banyak.
      assert.ok(astar.expanded <= dijkstra.expanded, `seed ${seed}`);
    }
  }
});

test("gerakan diagonal memakai biaya √2 dan tidak memotong sudut dinding", () => {
  const open = createGrid(3, 3);
  const diag = search(open, { r: 0, c: 0 }, { r: 2, c: 2 }, {
    algorithm: "astar",
    heuristic: "octile",
    diagonal: true,
  });
  assert.ok(Math.abs(diag.cost - 2 * Math.SQRT2) < 1e-9);

  const corner = gridFrom([
    ".#",
    "#.",
  ]);
  const blocked = search(corner, { r: 0, c: 0 }, { r: 1, c: 1 }, {
    algorithm: "astar",
    heuristic: "octile",
    diagonal: true,
  });
  assert.equal(blocked.found, false);
});

test("labirin recursive division selalu bisa diselesaikan", () => {
  for (let seed = 1; seed <= 15; seed += 1) {
    const start = { r: 11, c: 2 };
    const goal = { r: 11, c: 33 };
    const grid = recursiveDivision(createGrid(22, 36), mulberry32(seed * 7919), [start, goal]);
    const result = search(grid, start, goal, { algorithm: "astar" });
    assert.equal(result.found, true, `seed ${seed}`);
  }
});

test("compareAlgorithms mengembalikan 4 baris lengkap", () => {
  const grid = recursiveDivision(createGrid(15, 24), mulberry32(42), [
    { r: 7, c: 2 },
    { r: 7, c: 21 },
  ]);
  const rows = compareAlgorithms(grid, { r: 7, c: 2 }, { r: 7, c: 21 });
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.algorithm), ["astar", "dijkstra", "bfs", "greedy"]);
  for (const row of rows) {
    assert.equal(row.found, true, row.algorithm);
    assert.ok(row.expanded > 0 && row.cost > 0 && row.durationMs >= 0, row.algorithm);
  }
});

test("input tidak valid melempar error yang jelas", () => {
  const grid = gridFrom([".#.", "..."]);
  assert.throws(() => search(grid, { r: 0, c: 1 }, { r: 1, c: 2 }), /titik awal/i);
  assert.throws(() => search(grid, { r: 0, c: 0 }, { r: 0, c: 1 }), /tujuan/i);
  assert.throws(
    () => search(grid, { r: 0, c: 0 }, { r: 1, c: 2 }, { algorithm: "dfs" }),
    /tidak dikenal/i,
  );
});
