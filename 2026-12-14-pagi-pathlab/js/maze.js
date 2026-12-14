// Generator peta PathLab: labirin recursive-division, dinding acak,
// dan sebaran medan berat. Semua menerima RNG agar hasil bisa
// direproduksi dari seed (penting untuk test dan berbagi skenario).

import { CELL, cloneGrid, key, neighbors } from "./grid.js";

/** PRNG mulberry32: kecil, cepat, deterministik dari seed integer. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clearProtected(grid, protect) {
  for (const p of protect) {
    if (p && grid.cells[p.r] && grid.cells[p.r][p.c] !== undefined) {
      grid.cells[p.r][p.c] = CELL.EMPTY;
    }
  }
}

/** Taburkan dinding acak dengan kepadatan 0..1. */
export function randomWalls(grid, density = 0.28, rng = Math.random, protect = []) {
  const next = cloneGrid(grid);
  for (let r = 0; r < next.rows; r += 1) {
    for (let c = 0; c < next.cols; c += 1) {
      next.cells[r][c] = rng() < density ? CELL.WALL : CELL.EMPTY;
    }
  }
  clearProtected(next, protect);
  return next;
}

/** Taburkan medan berat di sel kosong (dinding tidak ditimpa). */
export function scatterTerrain(grid, density = 0.18, rng = Math.random, protect = []) {
  const next = cloneGrid(grid);
  for (let r = 0; r < next.rows; r += 1) {
    for (let c = 0; c < next.cols; c += 1) {
      if (next.cells[r][c] === CELL.EMPTY && rng() < density) {
        next.cells[r][c] = CELL.TERRAIN;
      }
    }
  }
  clearProtected(next, protect);
  return next;
}

/**
 * Labirin recursive division: belah ruangan dengan dinding bergerbang
 * satu celah, rekursi ke kedua sisi. Hasilnya selalu punya jalur
 * (setiap dinding punya celah), selama start/goal dibersihkan.
 */
export function recursiveDivision(grid, rng = Math.random, protect = []) {
  const next = cloneGrid(grid);
  for (let r = 0; r < next.rows; r += 1) {
    for (let c = 0; c < next.cols; c += 1) next.cells[r][c] = CELL.EMPTY;
  }

  const randInt = (min, max) => min + Math.floor(rng() * (max - min + 1));

  function divide(r1, c1, r2, c2) {
    const height = r2 - r1 + 1;
    const width = c2 - c1 + 1;
    if (height < 3 || width < 3) return;
    const horizontal = height > width || (height === width && rng() < 0.5);

    if (horizontal) {
      // Dinding mendatar di baris genap relatif, celah di satu kolom.
      const wallRow = r1 + 1 + 2 * randInt(0, Math.floor((height - 2) / 2));
      const gapCol = c1 + randInt(0, width - 1);
      for (let c = c1; c <= c2; c += 1) {
        if (c !== gapCol) next.cells[wallRow][c] = CELL.WALL;
      }
      divide(r1, c1, wallRow - 1, c2);
      divide(wallRow + 1, c1, r2, c2);
    } else {
      const wallCol = c1 + 1 + 2 * randInt(0, Math.floor((width - 2) / 2));
      const gapRow = r1 + randInt(0, height - 1);
      for (let r = r1; r <= r2; r += 1) {
        if (r !== gapRow) next.cells[r][wallCol] = CELL.WALL;
      }
      divide(r1, c1, r2, wallCol - 1);
      divide(r1, wallCol + 1, r2, c2);
    }
  }

  divide(0, 0, next.rows - 1, next.cols - 1);
  clearProtected(next, protect);

  // Celah dinding bisa tertutup dinding tegak lurus dari subdivisi
  // berikutnya, jadi verifikasi konektivitas awal->tujuan dan ukir
  // koridor penghubung bila terputus. Labirin yang dihasilkan dengan
  // ini dijamin selalu bisa diselesaikan.
  if (protect.length >= 2 && protect[0] && protect[1]) {
    const [start, goal] = protect;
    if (!reachable(next, start, goal)) carveCorridor(next, start, goal);
  }
  return next;
}

/** Flood fill sederhana: apakah goal tercapai dari start? */
function reachable(grid, start, goal) {
  const seen = new Set([key(start.r, start.c)]);
  const queue = [{ r: start.r, c: start.c }];
  while (queue.length > 0) {
    const current = queue.pop();
    if (current.r === goal.r && current.c === goal.c) return true;
    for (const next of neighbors(grid, current.r, current.c)) {
      const k = key(next.r, next.c);
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(next);
      }
    }
  }
  return false;
}

/** Ukir jalur Manhattan (mendatar lalu menurun) dari start ke goal. */
function carveCorridor(grid, start, goal) {
  let { r, c } = start;
  grid.cells[r][c] = CELL.EMPTY;
  while (c !== goal.c) {
    c += Math.sign(goal.c - c);
    grid.cells[r][c] = CELL.EMPTY;
  }
  while (r !== goal.r) {
    r += Math.sign(goal.r - r);
    grid.cells[r][c] = CELL.EMPTY;
  }
}
