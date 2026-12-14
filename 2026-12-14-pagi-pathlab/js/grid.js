// Model grid PathLab: tipe sel, tetangga, biaya medan, dan heuristik.
// Semua fungsi murni (pure) supaya mudah diuji tanpa DOM.

export const CELL = Object.freeze({
  EMPTY: 0,
  WALL: 1,
  TERRAIN: 2, // medan berat: bisa dilewati, tapi biayanya mahal
});

export const TERRAIN_COST = 5;
export const DIAGONAL_COST = Math.SQRT2;

export function createGrid(rows, cols, fill = CELL.EMPTY) {
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 2 || cols < 2) {
    throw new Error(`Ukuran grid tidak valid: ${rows}x${cols}`);
  }
  return {
    rows,
    cols,
    cells: Array.from({ length: rows }, () => Array(cols).fill(fill)),
  };
}

export function cloneGrid(grid) {
  return {
    rows: grid.rows,
    cols: grid.cols,
    cells: grid.cells.map((row) => [...row]),
  };
}

export function inBounds(grid, r, c) {
  return r >= 0 && r < grid.rows && c >= 0 && c < grid.cols;
}

export function isWall(grid, r, c) {
  return !inBounds(grid, r, c) || grid.cells[r][c] === CELL.WALL;
}

export function cellCost(grid, r, c) {
  return grid.cells[r][c] === CELL.TERRAIN ? TERRAIN_COST : 1;
}

export function key(r, c) {
  return `${r},${c}`;
}

export function parseKey(k) {
  const [r, c] = k.split(",").map(Number);
  return { r, c };
}

const ORTHOGONAL = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const DIAGONALS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/**
 * Tetangga sel yang bisa dimasuki beserta biaya langkahnya.
 * Gerakan diagonal tidak boleh "memotong sudut" melewati dinding:
 * kedua sel ortogonal di sudutnya harus bebas.
 */
export function neighbors(grid, r, c, { diagonal = false } = {}) {
  const result = [];
  for (const [dr, dc] of ORTHOGONAL) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(grid, nr, nc) && !isWall(grid, nr, nc)) {
      result.push({ r: nr, c: nc, cost: cellCost(grid, nr, nc), diagonal: false });
    }
  }
  if (diagonal) {
    for (const [dr, dc] of DIAGONALS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(grid, nr, nc) || isWall(grid, nr, nc)) continue;
      if (isWall(grid, r + dr, c) || isWall(grid, r, c + dc)) continue;
      result.push({
        r: nr,
        c: nc,
        cost: cellCost(grid, nr, nc) * DIAGONAL_COST,
        diagonal: true,
      });
    }
  }
  return result;
}

// Heuristik estimasi jarak dari a ke b. Semuanya admissible untuk
// gerakan 4 arah; octile/chebyshev cocok untuk gerakan 8 arah.
export const HEURISTICS = Object.freeze({
  manhattan: (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c),
  euclidean: (a, b) => Math.hypot(a.r - b.r, a.c - b.c),
  chebyshev: (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c)),
  octile: (a, b) => {
    const dr = Math.abs(a.r - b.r);
    const dc = Math.abs(a.c - b.c);
    return Math.max(dr, dc) + (DIAGONAL_COST - 1) * Math.min(dr, dc);
  },
});

export function countCells(grid, type) {
  let n = 0;
  for (const row of grid.cells) {
    for (const cell of row) if (cell === type) n += 1;
  }
  return n;
}

/** Panjang geometris sebuah jalur (jumlah langkah, diagonal = √2). */
export function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += Math.hypot(path[i].r - path[i - 1].r, path[i].c - path[i - 1].c);
  }
  return total;
}

/** Biaya total jalur menurut biaya medan grid. */
export function pathCost(grid, path) {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    const step = Math.hypot(path[i].r - path[i - 1].r, path[i].c - path[i - 1].c);
    total += cellCost(grid, path[i].r, path[i].c) * step;
  }
  return total;
}
