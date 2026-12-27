// CaturKu — antarmuka: papan klik, mode lawan engine / dua pemain / puzzle,
// daftar langkah SAN, bilah evaluasi, FEN/PGN, statistik localStorage.

import {
  applyMove, capturedSummary, colorOf, findKing, gameStatus,
  generateLegalMoves, initialState, moveToSAN, parseFEN, squareName, toFEN,
} from './engine.js';
import {
  bestDefense, evaluate, findBestMove, findForcedMate, formatScore,
} from './search.js';
import { PUZZLES } from './puzzles.js';

const GLYPHS = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};
const DIFFICULTY = {
  mudah: { depth: 1, randomness: 0.55, label: 'Mudah (kedalaman 1)' },
  sedang: { depth: 2, randomness: 0.08, label: 'Sedang (kedalaman 2)' },
  sulit: { depth: 3, randomness: 0, label: 'Sulit (kedalaman 3)' },
};
const STATS_KEY = 'caturku-stats-v1';

const $ = (id) => document.getElementById(id);
const els = {
  board: $('board'), status: $('status'), moves: $('moves'), movesEmpty: $('moves-empty'),
  moveCount: $('move-count'), fen: $('fen'), fenError: $('fen-error'),
  evalFill: $('eval-fill'), evalLabel: $('eval-label'),
  topPlayer: $('top-player'), bottomPlayer: $('bottom-player'),
  stats: $('stats'), modeTabs: $('mode-tabs'),
  aiOptions: $('ai-options'), puzzleOptions: $('puzzle-options'),
  playerColor: $('player-color'), difficulty: $('difficulty'),
  engineInfo: $('engine-info'), puzzleSelect: $('puzzle-select'),
  puzzleHint: $('puzzle-hint'), promoModal: $('promo-modal'),
  promoChoices: $('promo-choices'),
};

let mode = 'ai'; // 'ai' | '2p' | 'puzzle'
let state = initialState();
let history = []; // { state, san, move } — state SEBELUM langkah
let selected = null;
let legalCache = generateLegalMoves(state);
let flipped = false;
let thinking = false;
let hintMove = null;
let puzzle = null; // { def, movesLeft, solved }
let stats = loadStats();

function loadStats() {
  try {
    return { menang: 0, kalah: 0, remis: 0, puzzle: 0, ...JSON.parse(localStorage.getItem(STATS_KEY) || '{}') };
  } catch {
    return { menang: 0, kalah: 0, remis: 0, puzzle: 0 };
  }
}
function saveStats() {
  try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* abaikan */ }
  renderStats();
}
function renderStats() {
  els.stats.innerHTML = [
    [stats.menang, 'Menang vs engine'],
    [stats.kalah, 'Kalah'],
    [stats.remis, 'Remis'],
    [`${stats.puzzle}/${PUZZLES.length}`, 'Puzzle selesai'],
  ].map(([v, label]) => `<div class="stat"><strong>${v}</strong><span>${label}</span></div>`).join('');
}

const playerColor = () => els.playerColor.value;
const isHumanTurn = () => {
  if (mode === '2p') return true;
  if (mode === 'puzzle') return puzzle && !puzzle.solved && state.turn === 'w';
  return state.turn === playerColor();
};

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  legalCache = generateLegalMoves(state);
  const status = gameStatus(state, legalCache);
  renderBoard(status);
  renderPlayers(status);
  renderMoves();
  renderEval(status);
  renderStatus(status);
  els.fen.value = toFEN(state);
  $('btn-undo').disabled = history.length === 0 || thinking;
}

function renderBoard(status) {
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const targets = selected === null ? [] : legalCache.filter((m) => m.from === selected);
  const last = history[history.length - 1]?.move;
  const checkKing = status.check ? findKing(state.board, state.turn) : -1;
  els.board.innerHTML = '';
  for (const r of rows) {
    for (const f of files) {
      const sq = r * 8 + f;
      const piece = state.board[sq];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `square ${(r + f) % 2 === 0 ? 'light' : 'dark'}`;
      btn.dataset.sq = sq;
      btn.setAttribute('role', 'gridcell');
      btn.setAttribute('aria-label', `${squareName(sq)}${piece ? ` ${piece}` : ''}`);
      if (sq === selected) btn.classList.add('selected');
      if (last && (sq === last.from || sq === last.to)) btn.classList.add('last-move');
      if (sq === checkKing) btn.classList.add('check');
      if (hintMove && sq === hintMove.from) btn.classList.add('hint-from');
      if (hintMove && sq === hintMove.to) btn.classList.add('hint-to');
      const target = targets.find((m) => m.to === sq);
      if (target) {
        const mark = document.createElement('span');
        mark.className = target.captured ? 'ring' : 'dot';
        btn.appendChild(mark);
      }
      if (piece) {
        const span = document.createElement('span');
        span.className = `piece ${colorOf(piece) === 'w' ? 'white' : 'black'}`;
        span.textContent = GLYPHS[piece];
        btn.appendChild(span);
      }
      if (f === files[0]) {
        const coord = document.createElement('span');
        coord.className = 'coord rank';
        coord.textContent = 8 - r;
        btn.appendChild(coord);
      }
      if (r === rows[7]) {
        const coord = document.createElement('span');
        coord.className = 'coord file';
        coord.textContent = 'abcdefgh'[f];
        btn.appendChild(coord);
      }
      btn.addEventListener('click', () => onSquareClick(sq));
      els.board.appendChild(btn);
    }
  }
}

function playerLabel(color) {
  const name = color === 'w' ? 'Putih' : 'Hitam';
  if (mode === 'ai') return color === playerColor() ? `${name} — Kamu` : `${name} — Engine`;
  if (mode === 'puzzle') return color === 'w' ? `${name} — Kamu` : `${name} — Pertahanan puzzle`;
  return name;
}

function renderPlayers(status) {
  const { capturedBy, material } = capturedSummary(state.board);
  const renderRow = (el, color) => {
    const captured = capturedBy[color]
      .map((t) => GLYPHS[color === 'w' ? t : t.toUpperCase()])
      .join('');
    const diff = color === 'w' ? material : -material;
    el.className = `player-row${!status.over && state.turn === color ? ' active' : ''}`;
    el.innerHTML = `<span class="turn-dot"></span><span>${playerLabel(color)}</span>`
      + `<span class="captured">${captured}</span>`
      + (diff > 0 ? `<span class="material">+${(diff / 100).toFixed(diff % 100 ? 1 : 0)}</span>` : '');
  };
  renderRow(els.topPlayer, flipped ? 'w' : 'b');
  renderRow(els.bottomPlayer, flipped ? 'b' : 'w');
}

function renderMoves() {
  const sans = history.map((h) => h.san);
  els.moveCount.textContent = sans.length ? `(${sans.length} langkah)` : '';
  els.movesEmpty.hidden = sans.length > 0;
  let html = '';
  for (let i = 0; i < sans.length; i += 2) {
    html += `<li class="num">${i / 2 + 1}.</li>`
      + `<li class="san${i === sans.length - 1 ? ' current' : ''}">${sans[i]}</li>`
      + (sans[i + 1]
        ? `<li class="san${i + 1 === sans.length - 1 ? ' current' : ''}">${sans[i + 1]}</li>`
        : '<li></li>');
  }
  els.moves.innerHTML = html;
  els.moves.scrollTop = els.moves.scrollHeight;
}

function renderEval(status) {
  let score = evaluate(state);
  if (status.over && status.reason === 'skakmat') score = state.turn === 'w' ? -100000 : 100000;
  if (status.over && status.result === '1/2-1/2') score = 0;
  // Skala sigmoid agar keunggulan besar tidak langsung mentok.
  const pct = 50 + 50 * (2 / (1 + Math.exp(-score / 350)) - 1);
  els.evalFill.style.height = `${Math.max(2, Math.min(98, pct))}%`;
  els.evalLabel.textContent = Math.abs(score) > 50000
    ? (score > 0 ? 'Mate Putih' : 'Mate Hitam')
    : formatScore(score);
}

function renderStatus(status) {
  els.status.className = 'status';
  if (mode === 'puzzle' && puzzle) {
    if (puzzle.solved) {
      els.status.textContent = `🎉 Puzzle "${puzzle.def.title}" selesai — skakmat!`;
      els.status.classList.add('win');
      return;
    }
    if (status.over) {
      els.status.textContent = 'Puzzle gagal — posisi berakhir tanpa mate. Ulangi puzzle untuk mencoba lagi.';
      els.status.classList.add('lose');
      return;
    }
    els.status.textContent = state.turn === 'w'
      ? `Puzzle: Putih jalan, mate dalam ${puzzle.movesLeft} langkah.`
      : 'Lawan membalas…';
    return;
  }
  if (status.over) {
    const reasons = {
      skakmat: 'skakmat', stalemate: 'stalemate', 'aturan-50': 'aturan 50 langkah',
      'materi-tidak-cukup': 'materi tidak cukup untuk mate',
    };
    if (status.result === '1/2-1/2') {
      els.status.textContent = `Remis — ${reasons[status.reason]}.`;
      els.status.classList.add('draw');
    } else {
      const winner = status.result === '1-0' ? 'Putih' : 'Hitam';
      els.status.textContent = `${winner} menang — ${reasons[status.reason]}!`;
      if (mode === 'ai') {
        els.status.classList.add(
          (status.result === '1-0') === (playerColor() === 'w') ? 'win' : 'lose',
        );
      } else els.status.classList.add('win');
    }
    return;
  }
  if (thinking) {
    els.status.textContent = 'Engine berpikir…';
    return;
  }
  const turnName = state.turn === 'w' ? 'Putih' : 'Hitam';
  els.status.textContent = `${turnName} jalan${status.check ? ' — skak!' : ''}.`
    + (mode === 'ai' && !isHumanTurn() ? '' : ' Klik bidak untuk memilih.');
}

// ---------------------------------------------------------------------------
// Alur permainan
// ---------------------------------------------------------------------------

function doMove(move) {
  const san = moveToSAN(state, move, legalCache.length ? legalCache : generateLegalMoves(state));
  history.push({ state, san, move });
  state = applyMove(state, move);
  selected = null;
  hintMove = null;
  render();
  return san;
}

function onSquareClick(sq) {
  if (thinking) return;
  const status = gameStatus(state, legalCache);
  if (status.over || !isHumanTurn()) return;
  if (selected !== null) {
    const candidates = legalCache.filter((m) => m.from === selected && m.to === sq);
    if (candidates.length > 1) { // promosi: tanya bidak
      askPromotion(candidates);
      return;
    }
    if (candidates.length === 1) {
      humanMove(candidates[0]);
      return;
    }
  }
  const piece = state.board[sq];
  selected = piece && colorOf(piece) === state.turn ? sq : null;
  render();
}

function askPromotion(candidates) {
  els.promoChoices.innerHTML = '';
  for (const move of candidates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = GLYPHS[move.promotion];
    btn.setAttribute('aria-label', `Promosi menjadi ${move.promotion}`);
    btn.addEventListener('click', () => {
      els.promoModal.hidden = true;
      humanMove(move);
    });
    els.promoChoices.appendChild(btn);
  }
  els.promoModal.hidden = false;
}

function humanMove(move) {
  if (mode === 'puzzle') {
    puzzleMove(move);
    return;
  }
  doMove(move);
  afterMove();
}

function afterMove() {
  const status = gameStatus(state);
  if (status.over) {
    if (mode === 'ai') {
      if (status.result === '1/2-1/2') stats.remis += 1;
      else if ((status.result === '1-0') === (playerColor() === 'w')) stats.menang += 1;
      else stats.kalah += 1;
      saveStats();
    }
    render();
    return;
  }
  if (mode === 'ai' && state.turn !== playerColor()) engineMove();
}

function engineMove() {
  thinking = true;
  render();
  // Beri kesempatan UI menggambar status "berpikir" sebelum pencarian sinkron.
  setTimeout(() => {
    const cfg = DIFFICULTY[els.difficulty.value];
    const started = performance.now();
    const result = findBestMove(state, cfg);
    const ms = Math.max(1, Math.round(performance.now() - started));
    thinking = false;
    if (!result) { render(); return; }
    els.engineInfo.textContent = `Engine ${cfg.label}: memilih ${result.san} `
      + `(skor ${formatScore(result.score)} untuk ${state.turn === 'w' ? 'Putih' : 'Hitam'}, `
      + `${result.nodes.toLocaleString('id-ID')} node dalam ${ms} ms).`;
    doMove(result.move);
    afterMove();
  }, 60);
}

// ---------------------------------------------------------------------------
// Puzzle
// ---------------------------------------------------------------------------

function startPuzzle(def) {
  puzzle = { def, movesLeft: def.mateIn, solved: false };
  state = parseFEN(def.fen);
  history = [];
  selected = null;
  hintMove = null;
  flipped = false;
  els.puzzleHint.textContent = `Mate dalam ${def.mateIn}. Petunjuk: ${def.hint}`;
  render();
}

function puzzleMove(move) {
  const next = applyMove(state, move);
  const status = gameStatus(next);
  const isMate = status.over && status.reason === 'skakmat';
  // Langkah diterima hanya bila mate paksa masih tercapai dalam sisa langkah.
  if (!isMate && (status.over || !findForcedMate(next, 'w', puzzle.movesLeft - 1))) {
    els.status.textContent = '❌ Langkah itu melepas mate paksa. Coba langkah lain.';
    els.status.className = 'status lose';
    selected = null;
    renderBoard(gameStatus(state, legalCache));
    return;
  }
  doMove(move);
  if (isMate) {
    puzzle.solved = true;
    if (!stats[`puzzle-${puzzle.def.id}`]) {
      stats[`puzzle-${puzzle.def.id}`] = true;
      stats.puzzle = PUZZLES.filter((p) => stats[`puzzle-${p.id}`]).length;
      saveStats();
    }
    render();
    return;
  }
  puzzle.movesLeft -= 1;
  thinking = true;
  render();
  setTimeout(() => {
    const defense = bestDefense(state, 'w', puzzle.movesLeft);
    thinking = false;
    if (defense) doMove(defense);
    render();
  }, 450);
}

// ---------------------------------------------------------------------------
// Kontrol
// ---------------------------------------------------------------------------

function newGame() {
  if (mode === 'puzzle') {
    startPuzzle(PUZZLES[Number(els.puzzleSelect.value) || 0]);
    return;
  }
  state = initialState();
  history = [];
  selected = null;
  hintMove = null;
  flipped = mode === 'ai' && playerColor() === 'b';
  els.engineInfo.textContent = 'Engine: negamax alpha-beta, pengurutan MVV-LVA, piece-square tables.';
  render();
  if (mode === 'ai' && state.turn !== playerColor()) engineMove();
}

els.modeTabs.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-mode]');
  if (!btn) return;
  mode = btn.dataset.mode;
  for (const b of els.modeTabs.querySelectorAll('button')) {
    b.classList.toggle('active', b === btn);
  }
  els.aiOptions.hidden = mode !== 'ai';
  els.puzzleOptions.hidden = mode !== 'puzzle';
  newGame();
});

$('btn-new').addEventListener('click', newGame);
$('btn-flip').addEventListener('click', () => { flipped = !flipped; render(); });
$('btn-undo').addEventListener('click', () => {
  if (thinking || history.length === 0) return;
  // Lawan engine: urungkan sepasang langkah agar kembali giliranmu.
  const steps = mode === 'ai' && history.length >= 2 ? 2 : 1;
  for (let i = 0; i < steps && history.length; i += 1) {
    state = history.pop().state;
  }
  if (mode === 'puzzle' && puzzle) {
    puzzle.solved = false;
    puzzle.movesLeft = puzzle.def.mateIn - history.filter((h) => h.state.turn === 'w').length;
  }
  selected = null;
  hintMove = null;
  render();
});
$('btn-hint').addEventListener('click', () => {
  if (thinking || gameStatus(state).over) return;
  const result = findBestMove(state, { depth: 3, randomness: 0 });
  if (!result) return;
  hintMove = result.move;
  els.status.textContent = `💡 Engine menyarankan ${result.san} (skor ${formatScore(result.score)}`
    + `${result.alternatives[1] ? `; alternatif ${result.alternatives.slice(1).map((a) => `${a.san} ${formatScore(a.score)}`).join(', ')}` : ''}).`;
  els.status.className = 'status';
  renderBoard(gameStatus(state, legalCache));
  renderPlayers(gameStatus(state, legalCache));
});
els.playerColor.addEventListener('change', newGame);
els.difficulty.addEventListener('change', () => {
  els.engineInfo.textContent = `Engine: ${DIFFICULTY[els.difficulty.value].label}, negamax alpha-beta + quiescence.`;
});
els.puzzleSelect.addEventListener('change', () => startPuzzle(PUZZLES[Number(els.puzzleSelect.value)]));
$('btn-puzzle-reset').addEventListener('click', () => startPuzzle(puzzle.def));
$('btn-puzzle-solution').addEventListener('click', () => {
  const line = findForcedMate(parseFEN(puzzle.def.fen), 'w', puzzle.def.mateIn);
  els.puzzleHint.textContent = `Solusi salah satu garis: ${line ? line.join(' ') : '—'}. `
    + 'Garis lain yang sama-sama memaksa mate juga diterima.';
});

$('btn-fen-load').addEventListener('click', () => {
  try {
    const loaded = parseFEN(els.fen.value);
    state = loaded;
    history = [];
    selected = null;
    hintMove = null;
    els.fenError.textContent = '';
    if (mode === 'puzzle') {
      mode = '2p';
      for (const b of els.modeTabs.querySelectorAll('button')) {
        b.classList.toggle('active', b.dataset.mode === '2p');
      }
      els.aiOptions.hidden = true;
      els.puzzleOptions.hidden = true;
    }
    render();
    if (mode === 'ai' && !gameStatus(state).over && state.turn !== playerColor()) engineMove();
  } catch (err) {
    els.fenError.textContent = `FEN tidak valid: ${err.message}`;
  }
});
$('btn-fen-copy').addEventListener('click', async () => {
  els.fen.value = toFEN(state);
  els.fen.select();
  try { await navigator.clipboard.writeText(els.fen.value); } catch { document.execCommand('copy'); }
});
$('btn-pgn-copy').addEventListener('click', async () => {
  const sans = history.map((h) => h.san);
  let pgn = '';
  for (let i = 0; i < sans.length; i += 2) {
    pgn += `${i / 2 + 1}. ${sans[i]}${sans[i + 1] ? ` ${sans[i + 1]}` : ''} `;
  }
  const status = gameStatus(state);
  pgn = (pgn.trim() || '*') + (status.over ? ` ${status.result}` : '');
  try { await navigator.clipboard.writeText(pgn); } catch { /* abaikan */ }
  els.status.textContent = `PGN disalin: ${pgn}`;
  els.status.className = 'status';
});

// Inisialisasi
els.puzzleSelect.innerHTML = PUZZLES
  .map((p, i) => `<option value="${i}">${p.title} — mate dalam ${p.mateIn}</option>`)
  .join('');
renderStats();
newGame();
