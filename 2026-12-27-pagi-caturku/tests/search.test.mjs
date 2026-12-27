import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove, findMoveByUCI, gameStatus, initialState, parseFEN, toFEN,
} from '../js/engine.js';
import {
  evaluate, findBestMove, findForcedMate, formatScore, gamePhase,
  isForcedMate, mateInFromScore, orderMoves,
} from '../js/search.js';
import { PUZZLES } from '../js/puzzles.js';

test('evaluasi posisi awal seimbang (0)', () => {
  assert.equal(evaluate(initialState()), 0);
});

test('evaluasi: unggul menteri bernilai besar, tanda mengikuti warna', () => {
  const whiteUp = parseFEN('4k3/8/8/8/8/8/8/4KQ2 w - - 0 1');
  const blackUp = parseFEN('4kq2/8/8/8/8/8/8/4K3 b - - 0 1');
  assert.ok(evaluate(whiteUp) > 800);
  assert.ok(evaluate(blackUp) < -800);
});

test('fase permainan: awal 24, akhir mendekati 0', () => {
  assert.equal(gamePhase(initialState().board), 24);
  assert.equal(gamePhase(parseFEN('4k3/8/8/8/8/8/8/4K3 w - - 0 1').board), 0);
});

test('pengurutan MVV-LVA: pion menangkap menteri di depan menteri menangkap pion', () => {
  const s = parseFEN('4k3/8/8/3q1p2/4P3/8/8/3QK3 w - - 0 1');
  const moves = orderMoves([
    findMoveByUCI(s, 'd1d5'), // Qxd5
    findMoveByUCI(s, 'e4d5'), // exd5
    findMoveByUCI(s, 'e4f5'), // exf5
  ]);
  assert.equal(moves[0].piece, 'P');
  assert.equal(moves[0].captured, 'q');
});

test('engine menemukan mate dalam 1', () => {
  const s = parseFEN('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1');
  const result = findBestMove(s, { depth: 2 });
  assert.equal(result.san, 'Re8#');
  assert.equal(result.mateIn, 1);
});

test('engine mengambil menteri gratis', () => {
  const s = parseFEN('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1');
  const result = findBestMove(s, { depth: 2 });
  assert.equal(result.san, 'exd5');
  assert.ok(result.score > 0);
});

test('quiescence: engine tidak tertipu tangkapan beracun di horizon', () => {
  // Qxh7?? Kxh7 — menteri hilang. Kedalaman 1 + quiescence harus menghindarinya.
  const s = parseFEN('6k1/7p/6p1/8/8/8/8/3Q2K1 w - - 0 1');
  const result = findBestMove(s, { depth: 2 });
  assert.notEqual(result.san, 'Qxh7+');
});

test('engine sebagai Hitam juga menemukan mate dalam 1', () => {
  const s = parseFEN('4r1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
  const result = findBestMove(s, { depth: 2 });
  assert.equal(result.san, 'Re1#');
  assert.equal(result.mateIn, 1);
});

test('findBestMove mengembalikan null bila permainan selesai', () => {
  const s = parseFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'); // stalemate
  assert.equal(findBestMove(s, { depth: 2 }), null);
});

test('format skor dan konversi mate', () => {
  assert.equal(formatScore(125), '+1.25');
  assert.equal(formatScore(-40), '-0.40');
  assert.equal(mateInFromScore(99999), 1);
  assert.equal(mateInFromScore(-99997), -2);
  assert.equal(mateInFromScore(300), null);
  assert.equal(formatScore(99997), 'Mate 2');
});

test('solver: mate paksa terdeteksi, posisi seimbang tidak', () => {
  const mate2 = parseFEN('5rk1/5ppp/8/2B3N1/3B4/8/4RPPP/4R1K1 w - - 0 1');
  assert.ok(isForcedMate(mate2, 'w', 2));
  assert.ok(!isForcedMate(mate2, 'w', 1));
  assert.equal(findForcedMate(initialState(), 'w', 2), null);
});

test('semua puzzle valid: mate paksa tepat dalam mateIn, tidak lebih cepat', () => {
  for (const puzzle of PUZZLES) {
    const state = parseFEN(puzzle.fen);
    assert.equal(state.turn, 'w', puzzle.id);
    const line = findForcedMate(state, 'w', puzzle.mateIn);
    assert.ok(line, `${puzzle.id} harus mate paksa dalam ${puzzle.mateIn}`);
    assert.ok(line[line.length - 1].endsWith('#'), `${puzzle.id} garis harus berakhir mate`);
    if (puzzle.mateIn > 1) {
      assert.equal(findForcedMate(state, 'w', puzzle.mateIn - 1), null,
        `${puzzle.id} tidak boleh bisa mate lebih cepat dari ${puzzle.mateIn}`);
    }
  }
});

test('engine vs engine kedalaman 2 menyelesaikan permainan tanpa langkah ilegal', () => {
  let state = initialState();
  for (let ply = 0; ply < 120; ply += 1) {
    const status = gameStatus(state);
    if (status.over) break;
    const result = findBestMove(state, { depth: 2, randomness: 0.15, rng: () => 0.5 });
    assert.ok(result, `engine harus punya langkah di ply ${ply}`);
    state = applyMove(state, result.move);
  }
  // Permainan harus tetap dalam keadaan konsisten (FEN bisa di-parse ulang).
  assert.ok(parseFEN(toFEN(state)));
});
