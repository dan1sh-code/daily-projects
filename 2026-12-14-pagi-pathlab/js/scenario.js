// Serialisasi skenario PathLab: simpan/muat (localStorage), ekspor-impor
// JSON, dan tautan berbagi (share link) yang memuat seluruh peta di URL.

import { CELL, createGrid } from "./grid.js";
import { ALGORITHMS } from "./algorithms.js";
import { HEURISTICS } from "./grid.js";

export const SCENARIO_VERSION = 1;
const MAX_DIMENSION = 200;

export function serializeScenario(state) {
  return {
    version: SCENARIO_VERSION,
    name: state.name ?? "Tanpa nama",
    rows: state.grid.rows,
    cols: state.grid.cols,
    // Baris dikodekan sebagai string digit supaya ringkas & mudah dibaca.
    cells: state.grid.cells.map((row) => row.join("")),
    start: { r: state.start.r, c: state.start.c },
    goal: { r: state.goal.r, c: state.goal.c },
    algorithm: state.algorithm ?? "astar",
    heuristic: state.heuristic ?? "manhattan",
    diagonal: Boolean(state.diagonal),
  };
}

function assertPoint(point, rows, cols, label) {
  if (
    !point ||
    !Number.isInteger(point.r) ||
    !Number.isInteger(point.c) ||
    point.r < 0 ||
    point.r >= rows ||
    point.c < 0 ||
    point.c >= cols
  ) {
    throw new Error(`${label} di luar grid atau tidak valid`);
  }
}

/** Validasi + ubah objek skenario menjadi state siap pakai. Melempar Error berbahasa jelas bila rusak. */
export function deserializeScenario(data) {
  if (!data || typeof data !== "object") throw new Error("Skenario bukan objek JSON");
  if (data.version !== SCENARIO_VERSION) {
    throw new Error(`Versi skenario tidak didukung: ${data.version}`);
  }
  const { rows, cols } = data;
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(cols) ||
    rows < 2 ||
    cols < 2 ||
    rows > MAX_DIMENSION ||
    cols > MAX_DIMENSION
  ) {
    throw new Error(`Dimensi grid tidak valid: ${rows}x${cols}`);
  }
  if (!Array.isArray(data.cells) || data.cells.length !== rows) {
    throw new Error("Data sel tidak cocok dengan jumlah baris");
  }
  const grid = createGrid(rows, cols);
  for (let r = 0; r < rows; r += 1) {
    const row = data.cells[r];
    if (typeof row !== "string" || row.length !== cols) {
      throw new Error(`Baris ${r} tidak cocok dengan jumlah kolom`);
    }
    for (let c = 0; c < cols; c += 1) {
      const value = Number(row[c]);
      if (![CELL.EMPTY, CELL.WALL, CELL.TERRAIN].includes(value)) {
        throw new Error(`Nilai sel tidak dikenal di (${r},${c}): ${row[c]}`);
      }
      grid.cells[r][c] = value;
    }
  }
  assertPoint(data.start, rows, cols, "Titik awal");
  assertPoint(data.goal, rows, cols, "Titik tujuan");
  if (grid.cells[data.start.r][data.start.c] === CELL.WALL) {
    throw new Error("Titik awal berada di dalam dinding");
  }
  if (grid.cells[data.goal.r][data.goal.c] === CELL.WALL) {
    throw new Error("Titik tujuan berada di dalam dinding");
  }
  const algorithm = ALGORITHMS[data.algorithm] ? data.algorithm : "astar";
  const heuristic = HEURISTICS[data.heuristic] ? data.heuristic : "manhattan";
  return {
    name: typeof data.name === "string" && data.name.trim() ? data.name : "Tanpa nama",
    grid,
    start: { r: data.start.r, c: data.start.c },
    goal: { r: data.goal.r, c: data.goal.c },
    algorithm,
    heuristic,
    diagonal: Boolean(data.diagonal),
  };
}

// --- Share link: JSON -> base64url (aman di query string) ---

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(encoded) {
  const padded = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeShareLink(state) {
  return toBase64Url(JSON.stringify(serializeScenario(state)));
}

export function decodeShareLink(encoded) {
  let json;
  try {
    json = fromBase64Url(encoded);
  } catch {
    throw new Error("Tautan berbagi rusak (bukan base64 yang valid)");
  }
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Tautan berbagi rusak (JSON tidak valid)");
  }
  return deserializeScenario(data);
}
