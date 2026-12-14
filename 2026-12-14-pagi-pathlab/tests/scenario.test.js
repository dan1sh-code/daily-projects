import assert from "node:assert/strict";
import test from "node:test";

import { CELL, createGrid, neighbors, pathCost } from "../js/grid.js";
import { mulberry32, randomWalls } from "../js/maze.js";
import {
  decodeShareLink,
  deserializeScenario,
  encodeShareLink,
  serializeScenario,
} from "../js/scenario.js";

function sampleState() {
  const grid = createGrid(4, 6);
  grid.cells[1][2] = CELL.WALL;
  grid.cells[2][3] = CELL.TERRAIN;
  return {
    name: "Peta uji",
    grid,
    start: { r: 0, c: 0 },
    goal: { r: 3, c: 5 },
    algorithm: "dijkstra",
    heuristic: "euclidean",
    diagonal: true,
  };
}

test("serialize -> deserialize menghasilkan state yang sama", () => {
  const state = sampleState();
  const restored = deserializeScenario(serializeScenario(state));
  assert.equal(restored.name, "Peta uji");
  assert.deepEqual(restored.grid.cells, state.grid.cells);
  assert.deepEqual(restored.start, state.start);
  assert.deepEqual(restored.goal, state.goal);
  assert.equal(restored.algorithm, "dijkstra");
  assert.equal(restored.heuristic, "euclidean");
  assert.equal(restored.diagonal, true);
});

test("share link roundtrip dan aman untuk URL", () => {
  const state = sampleState();
  const encoded = encodeShareLink(state);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  const restored = decodeShareLink(encoded);
  assert.deepEqual(restored.grid.cells, state.grid.cells);
  assert.equal(restored.name, "Peta uji");
});

test("skenario rusak ditolak dengan pesan jelas", () => {
  const good = serializeScenario(sampleState());
  assert.throws(() => deserializeScenario(null), /bukan objek/i);
  assert.throws(() => deserializeScenario({ ...good, version: 99 }), /versi/i);
  assert.throws(() => deserializeScenario({ ...good, rows: 9999 }), /dimensi/i);
  assert.throws(
    () => deserializeScenario({ ...good, cells: ["00000", ...good.cells.slice(1)] }),
    /kolom/i,
  );
  assert.throws(
    () => deserializeScenario({ ...good, cells: ["000009", ...good.cells.slice(1)] }),
    /tidak dikenal/i,
  );
  assert.throws(() => deserializeScenario({ ...good, start: { r: -1, c: 0 } }), /di luar grid/i);
  assert.throws(() => decodeShareLink("!!!bukan-base64!!!"), /rusak/i);
});

test("neighbors menghormati dinding, tepi, dan biaya medan", () => {
  const grid = createGrid(3, 3);
  grid.cells[0][1] = CELL.WALL;
  grid.cells[1][0] = CELL.TERRAIN;
  const result = neighbors(grid, 0, 0);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0], { r: 1, c: 0, cost: 5, diagonal: false });
});

test("pathCost menghitung biaya medan dan diagonal", () => {
  const grid = createGrid(2, 3);
  grid.cells[0][1] = CELL.TERRAIN;
  assert.equal(pathCost(grid, [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }]), 6);
  const diagonal = pathCost(grid, [{ r: 1, c: 0 }, { r: 0, c: 1 }]);
  assert.ok(Math.abs(diagonal - 5 * Math.SQRT2) < 1e-9);
});

test("RNG ber-seed deterministik: seed sama, peta sama", () => {
  const a = randomWalls(createGrid(10, 10), 0.3, mulberry32(123));
  const b = randomWalls(createGrid(10, 10), 0.3, mulberry32(123));
  const c = randomWalls(createGrid(10, 10), 0.3, mulberry32(124));
  assert.deepEqual(a.cells, b.cells);
  assert.notDeepEqual(a.cells, c.cells);
});
