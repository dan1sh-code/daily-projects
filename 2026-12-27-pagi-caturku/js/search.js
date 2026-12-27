// CaturKu — evaluasi posisi + pencarian negamax alpha-beta dengan
// quiescence search, pengurutan langkah MVV-LVA, dan solver mate paksa
// untuk mode puzzle. Semua skor centipawn dari sudut pandang yang jalan,
// kecuali evaluate() yang dari sudut pandang Putih.

import {
  applyMove, colorOf, gameStatus, generateLegalMoves, inCheck,
  moveToSAN, opponent, PIECE_VALUES, rowOf, fileOf,
} from './engine.js';

export const MATE_SCORE = 100000;
const MATE_THRESHOLD = MATE_SCORE - 1000;

// Piece-square tables (sudut pandang Putih, baris 0 = rank 8) — nilai klasik
// yang dipopulerkan Tomasz Michniewski (Simplified Evaluation Function).
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};
const KING_ENDGAME_PST = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, -10, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

/** Fase permainan 0 (akhir) .. 24 (pembukaan) dari materi non-pion. */
export function gamePhase(board) {
  const weights = { n: 1, b: 1, r: 2, q: 4 };
  let phase = 0;
  for (const piece of board) {
    if (piece) phase += weights[piece.toLowerCase()] || 0;
  }
  return Math.min(24, phase);
}

/** Skor centipawn dari sudut pandang Putih (+ = Putih unggul). */
export function evaluate(state) {
  const phase = gamePhase(state.board);
  let score = 0;
  for (let sq = 0; sq < 64; sq += 1) {
    const piece = state.board[sq];
    if (!piece) continue;
    const type = piece.toLowerCase();
    const color = colorOf(piece);
    // Cerminkan baris untuk Hitam.
    const pstSq = color === 'w' ? sq : (7 - rowOf(sq)) * 8 + fileOf(sq);
    let value = PIECE_VALUES[type] + PST[type][pstSq];
    if (type === 'k') {
      // Raja: interpolasi tabel pembukaan <-> akhir permainan menurut fase.
      const endgame = PIECE_VALUES.k + KING_ENDGAME_PST[pstSq];
      value = Math.round((value * phase + endgame * (24 - phase)) / 24);
    }
    score += color === 'w' ? value : -value;
  }
  return score;
}

/** Urutkan langkah: tangkapan bernilai tinggi oleh bidak murah duluan (MVV-LVA), promosi naik. */
export function orderMoves(moves) {
  const scored = moves.map((move) => {
    let score = 0;
    if (move.captured) {
      score += 10 * PIECE_VALUES[move.captured.toLowerCase()]
        - PIECE_VALUES[move.piece.toLowerCase()] / 10;
    }
    if (move.promotion) score += PIECE_VALUES[move.promotion.toLowerCase()];
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.move);
}

function quiescence(state, alpha, beta, ply, stats) {
  stats.nodes += 1;
  const standPat = (state.turn === 'w' ? 1 : -1) * evaluate(state);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  const captures = orderMoves(generateLegalMoves(state).filter((m) => m.captured || m.promotion));
  for (const move of captures) {
    const score = -quiescence(applyMove(state, move), -beta, -alpha, ply + 1, stats);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(state, depth, alpha, beta, ply, stats) {
  if (depth === 0) return quiescence(state, alpha, beta, ply, stats);
  stats.nodes += 1;
  const moves = orderMoves(generateLegalMoves(state));
  if (moves.length === 0) {
    // Skakmat: makin cepat mate, makin buruk bagi yang kena (skor -MATE+ply).
    return inCheck(state) ? -MATE_SCORE + ply : 0; // stalemate = 0
  }
  if (state.halfmove >= 100) return 0;
  let best = -Infinity;
  for (const move of moves) {
    const score = -negamax(applyMove(state, move), depth - 1, -beta, -alpha, ply + 1, stats);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break; // beta cutoff
  }
  return best;
}

/**
 * Cari langkah terbaik.
 * Opsi: depth (1..4 wajar di browser), randomness 0..1 (peluang memilih
 * langkah suboptimal di antara yang dekat terbaik — untuk level mudah).
 * Mengembalikan { move, san, score, nodes, depth, mateIn } atau null bila
 * permainan sudah selesai. score dari sudut pandang yang jalan.
 */
export function findBestMove(state, { depth = 3, randomness = 0, rng = Math.random } = {}) {
  const moves = orderMoves(generateLegalMoves(state));
  if (moves.length === 0) return null;
  const stats = { nodes: 0 };
  const scored = moves.map((move) => {
    const next = applyMove(state, move);
    const score = depth <= 1
      ? scoreForMover(state, next)
      : -negamax(next, depth - 1, -Infinity, Infinity, 1, stats);
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  let chosen = scored[0];
  if (randomness > 0 && scored.length > 1 && rng() < randomness) {
    const pool = scored.filter((s) => scored[0].score - s.score <= 150).slice(0, 5);
    chosen = pool[Math.floor(rng() * pool.length)];
  }
  return {
    move: chosen.move,
    san: moveToSAN(state, chosen.move, moves),
    score: chosen.score,
    nodes: stats.nodes,
    depth,
    mateIn: mateInFromScore(chosen.score),
    alternatives: scored.slice(0, 3).map((s) => ({
      san: moveToSAN(state, s.move, moves), score: s.score,
    })),
  };
}

function scoreForMover(state, next) {
  const status = gameStatus(next);
  if (status.over && status.reason === 'skakmat') return MATE_SCORE - 1;
  if (status.over) return 0;
  return (state.turn === 'w' ? 1 : -1) * evaluate(next);
}

/** Skor -> mate dalam N langkah penggerak (positif) / kena mate (negatif), atau null. */
export function mateInFromScore(score) {
  if (Math.abs(score) < MATE_THRESHOLD) return null;
  const plies = MATE_SCORE - Math.abs(score);
  const moves = Math.ceil(plies / 2);
  return score > 0 ? moves : -moves;
}

/** Teks skor untuk manusia: "+1.25", "-0.40", "Mate 2", "Kena mate 1". */
export function formatScore(score) {
  const mate = mateInFromScore(score);
  if (mate !== null) return mate > 0 ? `Mate ${mate}` : `Kena mate ${-mate}`;
  const pawns = score / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// Solver mate paksa (mode puzzle)
// ---------------------------------------------------------------------------

/**
 * Apakah `attacker` bisa memaksa skakmat dalam <= maxMoves langkahnya sendiri
 * dari posisi ini (giliran siapa pun)? Mengembalikan garis SAN terpendek
 * yang ditemukan, atau null. Pencarian eksak (bukan heuristik).
 */
export function findForcedMate(state, attacker, maxMoves) {
  if (maxMoves < 1) return null;
  const status = gameStatus(state);
  if (status.over) return null;
  if (state.turn === attacker) {
    // Coba mate langsung dulu, lalu langkah lain yang tetap memaksa mate.
    const moves = orderMoves(generateLegalMoves(state));
    for (const move of moves) {
      const next = applyMove(state, move);
      const san = moveToSAN(state, move, moves);
      const nextStatus = gameStatus(next);
      if (nextStatus.over && nextStatus.reason === 'skakmat') return [san];
      if (maxMoves > 1 && !nextStatus.over) {
        const rest = findForcedMate(next, attacker, maxMoves - 1);
        if (rest) return [san, ...rest];
      }
    }
    return null;
  }
  // Giliran bertahan: mate paksa hanya bila SEMUA balasan tetap kena mate.
  const defenses = generateLegalMoves(state);
  if (defenses.length === 0) return null;
  let example = null;
  for (const defense of defenses) {
    const next = applyMove(state, defense);
    if (gameStatus(next).over) return null; // bertahan berhasil remis/menang
    const rest = findForcedMate(next, attacker, maxMoves);
    if (!rest) return null; // ada balasan yang lolos
    if (!example) example = [moveToSAN(state, defense, defenses), ...rest];
  }
  return example;
}

export const isForcedMate = (state, attacker, maxMoves) =>
  findForcedMate(state, attacker, maxMoves) !== null;

/** Balasan bertahan "paling alot" untuk puzzle: yang menunda mate paling lama. */
export function bestDefense(state, attacker, maxMoves) {
  const defenses = generateLegalMoves(state);
  let best = null;
  for (const defense of defenses) {
    const next = applyMove(state, defense);
    const line = findForcedMate(next, attacker, maxMoves);
    const length = line ? line.length : Infinity;
    if (!best || length > best.length) best = { move: defense, length };
  }
  return best ? best.move : null;
}

export { opponent };
