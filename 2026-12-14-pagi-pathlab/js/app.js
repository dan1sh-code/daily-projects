// PathLab — lapisan UI: canvas, alat gambar, animasi pencarian,
// perbandingan algoritma, skenario localStorage, ekspor/impor, share link.
// Logika inti ada di grid.js / algorithms.js / maze.js / scenario.js.

import { CELL, createGrid, key } from "./grid.js";
import { ALGORITHMS, compareAlgorithms, search } from "./algorithms.js";
import { mulberry32, randomWalls, recursiveDivision, scatterTerrain } from "./maze.js";
import {
  decodeShareLink,
  deserializeScenario,
  encodeShareLink,
  serializeScenario,
} from "./scenario.js";

const LS_SCENARIOS = "pathlab.scenarios.v1";
const LS_CURRENT = "pathlab.current.v1";

const $ = (id) => document.getElementById(id);
const canvas = $("board");
const ctx = canvas.getContext("2d");

const state = {
  name: "Peta saya",
  grid: createGrid(22, 36),
  start: { r: 11, c: 3 },
  goal: { r: 11, c: 32 },
  algorithm: "astar",
  heuristic: "manhattan",
  diagonal: false,
  tool: "wall",
  visitedShown: [], // sel yang sudah ditampilkan animasi
  pathShown: [],
  result: null,
  animating: false,
  paused: false,
};

const COLORS = {
  empty: "#111c33",
  gridLine: "#1e2c4d",
  wall: "#475569",
  terrain: "#92400e",
  terrainDot: "#f59e0b",
  start: "#22c55e",
  goal: "#ef4444",
  path: "#facc15",
};

function visitedColor(index, total) {
  // Gradasi biru tua -> cyan mengikuti urutan ekspansi.
  const t = total <= 1 ? 1 : index / (total - 1);
  const hue = 222 - t * 32;
  const light = 26 + t * 26;
  return `hsl(${hue} 85% ${light}%)`;
}

// ---------- Rendering ----------

function cellSize() {
  return canvas.width / state.grid.cols;
}

function resizeCanvas() {
  const wrapWidth = canvas.parentElement.clientWidth - 20;
  const size = Math.max(320, wrapWidth);
  canvas.width = size;
  canvas.height = Math.round((size * state.grid.rows) / state.grid.cols);
}

function draw() {
  const { grid, start, goal } = state;
  const s = cellSize();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const visitedIndex = new Map(state.visitedShown.map((p, i) => [key(p.r, p.c), i]));
  const pathSet = new Set(state.pathShown.map((p) => key(p.r, p.c)));

  for (let r = 0; r < grid.rows; r += 1) {
    for (let c = 0; c < grid.cols; c += 1) {
      const x = c * s;
      const y = r * s;
      const cell = grid.cells[r][c];
      if (cell === CELL.WALL) ctx.fillStyle = COLORS.wall;
      else if (cell === CELL.TERRAIN) ctx.fillStyle = COLORS.terrain;
      else if (pathSet.has(key(r, c))) ctx.fillStyle = COLORS.path;
      else if (visitedIndex.has(key(r, c))) {
        ctx.fillStyle = visitedColor(visitedIndex.get(key(r, c)), state.visitedShown.length);
      } else ctx.fillStyle = COLORS.empty;
      ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = COLORS.gridLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
      if (cell === CELL.TERRAIN && s > 12) {
        ctx.fillStyle = COLORS.terrainDot;
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2, Math.max(2, s / 7), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawMarker(start, COLORS.start, "S");
  drawMarker(goal, COLORS.goal, "🎯");
}

function drawMarker(point, color, label) {
  const s = cellSize();
  const x = point.c * s;
  const y = point.r * s;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = `bold ${Math.max(10, s * 0.45)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label === "S" ? "S" : "◎", x + s / 2, y + s / 2 + 1);
}

// ---------- Statistik & toast ----------

function setStats({ status, expanded, length, cost, time }) {
  if (status !== undefined) $("stat-status").textContent = status;
  if (expanded !== undefined) $("stat-expanded").textContent = expanded;
  if (length !== undefined) $("stat-length").textContent = length;
  if (cost !== undefined) $("stat-cost").textContent = cost;
  if (time !== undefined) $("stat-time").textContent = time;
}

function resetStats(status = "Siap") {
  setStats({ status, expanded: "—", length: "—", cost: "—", time: "—" });
}

let toastTimer = null;
function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.className = isError ? "toast error" : "toast";
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4200);
}

// ---------- Persistensi ----------

function currentScenario() {
  return serializeScenario(state);
}

function autosave() {
  try {
    localStorage.setItem(LS_CURRENT, JSON.stringify(currentScenario()));
  } catch {
    /* localStorage penuh/diblokir: abaikan, aplikasi tetap jalan */
  }
}

function loadScenarios() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LS_SCENARIOS) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function storeScenarios(list) {
  localStorage.setItem(LS_SCENARIOS, JSON.stringify(list));
}

function renderScenarioList() {
  const list = loadScenarios();
  const ul = $("scenario-list");
  ul.innerHTML = "";
  $("scenario-empty").hidden = list.length > 0;
  list.forEach((item, index) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = item.name ?? `Skenario ${index + 1}`;
    name.title = name.textContent;
    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.textContent = "Muat";
    loadBtn.addEventListener("click", () => {
      try {
        applyScenario(deserializeScenario(item));
        toast(`Skenario "${name.textContent}" dimuat.`);
      } catch (err) {
        toast(`Gagal memuat skenario: ${err.message}`, true);
      }
    });
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "Hapus";
    delBtn.addEventListener("click", () => {
      const next = loadScenarios();
      next.splice(index, 1);
      storeScenarios(next);
      renderScenarioList();
      toast(`Skenario "${name.textContent}" dihapus.`);
    });
    li.append(name, loadBtn, delBtn);
    ul.append(li);
  });
}

function applyScenario(scenario) {
  stopAnimation();
  state.name = scenario.name;
  state.grid = scenario.grid;
  state.start = scenario.start;
  state.goal = scenario.goal;
  state.algorithm = scenario.algorithm;
  state.heuristic = scenario.heuristic;
  state.diagonal = scenario.diagonal;
  state.visitedShown = [];
  state.pathShown = [];
  state.result = null;
  $("select-algorithm").value = state.algorithm;
  $("select-heuristic").value = state.heuristic;
  $("check-diagonal").checked = state.diagonal;
  const sizeValue = `${state.grid.cols}x${state.grid.rows}`;
  if ([...$("select-size").options].some((o) => o.value === sizeValue)) {
    $("select-size").value = sizeValue;
  }
  resizeCanvas();
  resetStats();
  draw();
  autosave();
}

// ---------- Animasi pencarian ----------

let animationFrame = null;

function stopAnimation() {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  state.animating = false;
  state.paused = false;
  $("btn-pause").disabled = true;
  $("btn-pause").textContent = "⏸ Jeda";
  $("btn-run").disabled = false;
}

function runSearch() {
  stopAnimation();
  state.algorithm = $("select-algorithm").value;
  state.heuristic = $("select-heuristic").value;
  state.diagonal = $("check-diagonal").checked;

  const started = performance.now();
  let result;
  try {
    result = search(state.grid, state.start, state.goal, {
      algorithm: state.algorithm,
      heuristic: state.heuristic,
      diagonal: state.diagonal,
    });
  } catch (err) {
    toast(err.message, true);
    return;
  }
  const duration = performance.now() - started;
  state.result = result;
  state.visitedShown = [];
  state.pathShown = [];
  state.animating = true;
  $("btn-run").disabled = true;
  $("btn-pause").disabled = false;
  setStats({
    status: `Menjelajah… (${ALGORITHMS[state.algorithm].label})`,
    expanded: "0",
    length: "—",
    cost: "—",
    time: `${duration.toFixed(2)} ms`,
  });

  let visitedCursor = 0;
  let pathCursor = 0;
  const step = () => {
    if (!state.animating) return;
    if (state.paused) {
      animationFrame = requestAnimationFrame(step);
      return;
    }
    const perFrame = Number($("range-speed").value);
    if (visitedCursor < result.visited.length) {
      visitedCursor = Math.min(result.visited.length, visitedCursor + perFrame);
      state.visitedShown = result.visited.slice(0, visitedCursor);
      setStats({ expanded: String(visitedCursor) });
    } else if (pathCursor < result.path.length) {
      pathCursor = Math.min(result.path.length, pathCursor + Math.max(1, Math.ceil(perFrame / 3)));
      state.pathShown = result.path.slice(0, pathCursor);
    } else {
      finishRun(result);
      return;
    }
    draw();
    animationFrame = requestAnimationFrame(step);
  };
  animationFrame = requestAnimationFrame(step);
}

function finishRun(result) {
  stopAnimation();
  draw();
  if (result.found) {
    setStats({
      status: "Jalur ketemu ✔",
      expanded: String(result.expanded),
      length: result.length.toFixed(2),
      cost: result.cost.toFixed(2),
    });
  } else {
    setStats({
      status: "Tidak ada jalur ✖",
      expanded: String(result.expanded),
      length: "—",
      cost: "—",
    });
    toast("Tidak ada jalur dari awal ke tujuan — coba buka celah di dindingnya.", true);
  }
}

function clearResult() {
  stopAnimation();
  state.visitedShown = [];
  state.pathShown = [];
  state.result = null;
  resetStats();
  draw();
}

// ---------- Perbandingan ----------

function runCompare() {
  state.heuristic = $("select-heuristic").value;
  state.diagonal = $("check-diagonal").checked;
  let rows;
  try {
    rows = compareAlgorithms(state.grid, state.start, state.goal, {
      heuristic: state.heuristic,
      diagonal: state.diagonal,
    });
  } catch (err) {
    toast(err.message, true);
    return;
  }
  const bestCost = Math.min(...rows.filter((r) => r.found).map((r) => r.cost), Infinity);
  const body = $("compare-body");
  body.innerHTML = "";
  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.found && Math.abs(row.cost - bestCost) < 1e-9) tr.className = "best";
    const cells = [
      row.label,
      row.found ? "✔ Ya" : "✖ Tidak",
      String(row.expanded),
      row.found ? row.cost.toFixed(2) : "—",
      row.found ? row.length.toFixed(2) : "—",
      `${row.durationMs.toFixed(2)} ms`,
      row.optimal ? "Ya (biaya)" : row.algorithm === "bfs" ? "Langkah saja" : "Tidak",
    ];
    for (const text of cells) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    body.append(tr);
  }
  $("compare-section").hidden = false;
  toast("Perbandingan selesai — baris hijau = biaya jalur termurah.");
}

// ---------- Menggambar di peta ----------

let painting = false;
let dragTarget = null; // "start" | "goal" | null

function eventCell(event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  const s = cellSize();
  const c = Math.floor(x / s);
  const r = Math.floor(y / s);
  if (r < 0 || r >= state.grid.rows || c < 0 || c >= state.grid.cols) return null;
  return { r, c };
}

function paintAt(cell) {
  if (!cell) return;
  const { r, c } = cell;
  const isStart = r === state.start.r && c === state.start.c;
  const isGoal = r === state.goal.r && c === state.goal.c;

  if (dragTarget === "start" || state.tool === "start") {
    if (!isGoal && state.grid.cells[r][c] !== CELL.WALL) state.start = { r, c };
  } else if (dragTarget === "goal" || state.tool === "goal") {
    if (!isStart && state.grid.cells[r][c] !== CELL.WALL) state.goal = { r, c };
  } else if (!isStart && !isGoal) {
    if (state.tool === "wall") state.grid.cells[r][c] = CELL.WALL;
    else if (state.tool === "terrain") state.grid.cells[r][c] = CELL.TERRAIN;
    else if (state.tool === "erase") state.grid.cells[r][c] = CELL.EMPTY;
  }
  clearResultSoft();
  draw();
  autosave();
}

function clearResultSoft() {
  // Mengubah peta membatalkan hasil lama, tapi jangan ganggu animasi stats.
  if (state.animating) stopAnimation();
  state.visitedShown = [];
  state.pathShown = [];
  state.result = null;
  resetStats();
}

canvas.addEventListener("pointerdown", (event) => {
  const cell = eventCell(event);
  if (!cell) return;
  painting = true;
  canvas.setPointerCapture(event.pointerId);
  if (cell.r === state.start.r && cell.c === state.start.c) dragTarget = "start";
  else if (cell.r === state.goal.r && cell.c === state.goal.c) dragTarget = "goal";
  else dragTarget = null;
  paintAt(cell);
});
canvas.addEventListener("pointermove", (event) => {
  if (painting) paintAt(eventCell(event));
});
canvas.addEventListener("pointerup", () => {
  painting = false;
  dragTarget = null;
});
canvas.addEventListener("pointercancel", () => {
  painting = false;
  dragTarget = null;
});

// ---------- Preset & generator peta ----------

function protectPoints() {
  return [state.start, state.goal];
}

function applyPreset(name) {
  const { rows, cols } = state.grid;
  const seed = Math.floor(Math.random() * 1e9);
  const rng = mulberry32(seed);
  if (name === "labirin") {
    state.grid = recursiveDivision(state.grid, rng, protectPoints());
  } else if (name === "rawa") {
    state.grid = scatterTerrain(randomWalls(state.grid, 0.08, rng, protectPoints()), 0.35, rng, protectPoints());
  } else if (name === "lorong") {
    state.grid = createGrid(rows, cols);
    for (let r = 2; r < rows - 2; r += 4) {
      const gap = 2 + Math.floor(rng() * (cols - 4));
      for (let c = 0; c < cols; c += 1) {
        if (c !== gap) state.grid.cells[r][c] = CELL.WALL;
      }
    }
    state.grid.cells[state.start.r][state.start.c] = CELL.EMPTY;
    state.grid.cells[state.goal.r][state.goal.c] = CELL.EMPTY;
  } else if (name === "kota") {
    state.grid = createGrid(rows, cols);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (r % 5 !== 4 && c % 6 !== 5 && rng() < 0.85) state.grid.cells[r][c] = CELL.WALL;
      }
    }
    state.grid.cells[state.start.r][state.start.c] = CELL.EMPTY;
    state.grid.cells[state.goal.r][state.goal.c] = CELL.EMPTY;
  }
  clearResult();
  draw();
  autosave();
}

// ---------- Wiring kontrol ----------

document.querySelectorAll(".tool").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.tool = btn.dataset.tool;
    document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b === btn));
  });
});

$("btn-run").addEventListener("click", runSearch);
$("btn-pause").addEventListener("click", () => {
  state.paused = !state.paused;
  $("btn-pause").textContent = state.paused ? "▶ Lanjut" : "⏸ Jeda";
});
$("btn-clear-result").addEventListener("click", clearResult);
$("btn-compare").addEventListener("click", runCompare);

$("range-speed").addEventListener("input", (event) => {
  const v = Number(event.target.value);
  $("speed-label").textContent = v <= 6 ? "lambat" : v <= 20 ? "sedang" : v <= 40 ? "cepat" : "kilat";
});

$("select-size").addEventListener("change", (event) => {
  const [cols, rows] = event.target.value.split("x").map(Number);
  state.grid = createGrid(rows, cols);
  state.start = { r: Math.floor(rows / 2), c: 3 };
  state.goal = { r: Math.floor(rows / 2), c: cols - 4 };
  clearResult();
  resizeCanvas();
  draw();
  autosave();
});

$("btn-maze").addEventListener("click", () => {
  state.grid = recursiveDivision(state.grid, Math.random, protectPoints());
  clearResult(); draw(); autosave();
});
$("btn-random-walls").addEventListener("click", () => {
  state.grid = randomWalls(state.grid, 0.28, Math.random, protectPoints());
  clearResult(); draw(); autosave();
});
$("btn-terrain").addEventListener("click", () => {
  state.grid = scatterTerrain(state.grid, 0.2, Math.random, protectPoints());
  clearResult(); draw(); autosave();
});
$("btn-clear-walls").addEventListener("click", () => {
  state.grid = createGrid(state.grid.rows, state.grid.cols);
  clearResult(); draw(); autosave();
});
$("select-preset").addEventListener("change", (event) => {
  if (event.target.value) applyPreset(event.target.value);
  event.target.value = "";
});

$("btn-save-scenario").addEventListener("click", () => {
  const input = $("input-scenario-name");
  const name = input.value.trim() || `Peta ${new Date().toLocaleString("id-ID")}`;
  state.name = name;
  const list = loadScenarios();
  const existing = list.findIndex((s) => s.name === name);
  const snapshot = currentScenario();
  if (existing >= 0) list[existing] = snapshot;
  else list.unshift(snapshot);
  try {
    storeScenarios(list);
  } catch {
    toast("Gagal menyimpan: localStorage penuh atau diblokir browser.", true);
    return;
  }
  input.value = "";
  renderScenarioList();
  toast(existing >= 0 ? `Skenario "${name}" diperbarui.` : `Skenario "${name}" disimpan.`);
});

$("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(currentScenario(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pathlab-${state.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("Skenario diekspor sebagai JSON.");
});

$("input-import").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    applyScenario(deserializeScenario(data));
    toast(`Skenario "${state.name}" berhasil diimpor.`);
  } catch (err) {
    toast(`Impor gagal: ${err.message}`, true);
  }
});

$("btn-share").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}?s=${encodeShareLink(state)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast("Tautan peta disalin — siapa pun yang membukanya melihat peta yang sama persis.");
  } catch {
    history.replaceState(null, "", url);
    toast("Tautan peta ada di address bar — salin dari sana ya.");
  }
});

window.addEventListener("resize", () => {
  resizeCanvas();
  draw();
});

// ---------- Inisialisasi: share link > autosave > peta contoh ----------

function init() {
  const params = new URLSearchParams(location.search);
  const shared = params.get("s");
  if (shared) {
    try {
      applyScenario(decodeShareLink(shared));
      renderScenarioList();
      toast(`Membuka peta dari tautan berbagi: "${state.name}".`);
      return;
    } catch (err) {
      toast(`Tautan berbagi tidak valid: ${err.message}`, true);
    }
  }
  try {
    const saved = localStorage.getItem(LS_CURRENT);
    if (saved) {
      applyScenario(deserializeScenario(JSON.parse(saved)));
      renderScenarioList();
      return;
    }
  } catch {
    /* autosave rusak: jatuh ke peta contoh */
  }
  // Peta contoh pertama kali: labirin ringan supaya langsung bisa dicoba.
  state.grid = recursiveDivision(state.grid, mulberry32(20261214), protectPoints());
  resizeCanvas();
  draw();
  renderScenarioList();
}

init();
