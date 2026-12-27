import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove, capturedSummary, findMoveByUCI, gameStatus, generateLegalMoves,
  initialState, insufficientMaterial, moveToSAN, parseFEN, perft, START_FEN, toFEN,
} from '../js/engine.js';

function play(state, ...ucis) {
  let current = state;
  const sans = [];
  for (const uci of ucis) {
    const move = findMoveByUCI(current, uci);
    assert.ok(move, `langkah ${uci} harus legal di ${toFEN(current)}`);
    sans.push(moveToSAN(current, move));
    current = applyMove(current, move);
  }
  return { state: current, sans };
}

test('FEN posisi awal round-trip', () => {
  assert.equal(toFEN(initialState()), START_FEN);
  assert.equal(toFEN(parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 5 12')),
    'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 5 12');
});

test('FEN tidak valid ditolak dengan pesan jelas', () => {
  assert.throws(() => parseFEN('8/8/8 w - -'), /8 baris/);
  assert.throws(() => parseFEN('8/8/8/8/8/8/8/8 w - -'), /raja/);
  assert.throws(() => parseFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x - -'), /giliran/);
});

test('perft posisi awal: 20 / 400 / 8902', () => {
  const s = initialState();
  assert.equal(perft(s, 1), 20);
  assert.equal(perft(s, 2), 400);
  assert.equal(perft(s, 3), 8902);
});

test('perft Kiwipete: 48 / 2039 / 97862', () => {
  const s = parseFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(perft(s, 1), 48);
  assert.equal(perft(s, 2), 2039);
  assert.equal(perft(s, 3), 97862);
});

test('perft posisi en-passant/pin referensi (position 3): 14 / 191 / 2812', () => {
  const s = parseFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(perft(s, 1), 14);
  assert.equal(perft(s, 2), 191);
  assert.equal(perft(s, 3), 2812);
});

test('perft posisi promosi/rokade referensi (position 4): 6 / 264 / 9467', () => {
  const s = parseFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
  assert.equal(perft(s, 1), 6);
  assert.equal(perft(s, 2), 264);
  assert.equal(perft(s, 3), 9467);
});

test('SAN dasar: e4, Nf3, tangkapan pion, skak', () => {
  const { sans } = play(initialState(), 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6');
  assert.deepEqual(sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  const capture = play(initialState(), 'e2e4', 'd7d5', 'e4d5');
  assert.equal(capture.sans[2], 'exd5');
});

test('SAN disambiguasi kuda (file dan rank)', () => {
  // Dua kuda bisa ke d2? Kuda b1 dan f3 sama-sama menyerang d2.
  const s = parseFEN('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
  assert.equal(moveToSAN(s, findMoveByUCI(s, 'b1d2')), 'Nbd2');
  assert.equal(moveToSAN(s, findMoveByUCI(s, 'f3d2')), 'Nfd2');
  // Kuda sefile: c3 dan c5 sama-sama ke e4 -> disambiguasi rank.
  const s2 = parseFEN('4k3/8/8/2N5/8/2N5/8/4K3 w - - 0 1');
  assert.equal(moveToSAN(s2, findMoveByUCI(s2, 'c3e4')), 'N3e4');
  assert.equal(moveToSAN(s2, findMoveByUCI(s2, 'c5e4')), 'N5e4');
});

test('rokade legal, SAN O-O / O-O-O, hak rokade hilang setelahnya', () => {
  const s = parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const kingSide = findMoveByUCI(s, 'e1g1');
  assert.equal(moveToSAN(s, kingSide), 'O-O');
  const after = applyMove(s, kingSide);
  assert.equal(after.board[62], 'K');
  assert.equal(after.board[61], 'R');
  assert.equal(after.castling, 'kq');
  const queenSide = findMoveByUCI(s, 'e1c1');
  assert.equal(moveToSAN(s, queenSide), 'O-O-O');
});

test('rokade dilarang saat skak, lewat petak diserang, atau ada bidak di antara', () => {
  // Benteng hitam f8 menyerang f1 (petak lewat) -> O-O ilegal, O-O-O legal.
  const s = parseFEN('5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.equal(findMoveByUCI(s, 'e1g1'), null);
  assert.ok(findMoveByUCI(s, 'e1c1'));
  // Raja sedang skak dari benteng e8.
  const s2 = parseFEN('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.equal(findMoveByUCI(s2, 'e1g1'), null);
  assert.equal(findMoveByUCI(s2, 'e1c1'), null);
});

test('hak rokade hilang bila benteng asal ditangkap', () => {
  const s = parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const after = play(s, 'a1a8').state; // Rxa8+ mengambil benteng a8
  assert.equal(after.castling, 'Kk');
});

test('en passant legal dan pion korban terhapus', () => {
  const { state, sans } = play(initialState(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6');
  assert.equal(sans[4], 'exd6');
  assert.equal(toFEN(state).split(' ')[0], 'rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR');
});

test('en passant ilegal bila membuka pin garis benteng ke raja', () => {
  // Raja putih a5, pion b5, pion hitam c5 baru double-push, benteng h5:
  // bxc6 e.p. membuka baris 5 untuk benteng -> ilegal.
  const s = parseFEN('8/8/8/KPp4r/8/8/8/4k3 w - c6 0 1');
  assert.equal(findMoveByUCI(s, 'b5c6'), null);
  assert.ok(findMoveByUCI(s, 'b5b6'));
});

test('promosi: empat pilihan, SAN =Q dengan skak/mate', () => {
  const s = parseFEN('8/P7/8/8/8/8/k6K/8 w - - 0 1');
  const promos = generateLegalMoves(s).filter((m) => m.promotion);
  assert.equal(promos.length, 4);
  assert.equal(moveToSAN(s, findMoveByUCI(s, 'a7a8q')), 'a8=Q+');
  const mate = parseFEN('7k/5P2/6K1/8/8/8/8/8 w - - 0 1');
  assert.equal(moveToSAN(mate, findMoveByUCI(mate, 'f7f8q')), 'f8=Q#');
});

test('skakmat: fool mate terdeteksi, hasil 0-1', () => {
  const { state, sans } = play(initialState(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.equal(sans[3], 'Qh4#');
  const status = gameStatus(state);
  assert.equal(status.over, true);
  assert.equal(status.reason, 'skakmat');
  assert.equal(status.result, '0-1');
});

test('stalemate terdeteksi sebagai remis', () => {
  const s = parseFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const status = gameStatus(s);
  assert.equal(status.over, true);
  assert.equal(status.reason, 'stalemate');
  assert.equal(status.result, '1/2-1/2');
});

test('aturan 50 langkah dan materi tidak cukup', () => {
  const fifty = parseFEN('4k3/8/8/8/8/8/8/4K2R w - - 100 60');
  assert.equal(gameStatus(fifty).reason, 'aturan-50');
  assert.equal(insufficientMaterial(parseFEN('4k3/8/8/8/8/8/8/4KB2 w - - 0 1').board), true);
  assert.equal(insufficientMaterial(parseFEN('4k3/8/8/8/8/8/8/4KN2 w - - 0 1').board), true);
  assert.equal(insufficientMaterial(parseFEN('4k3/8/8/8/8/8/8/4KP2 w - - 0 1').board), false);
  // K+B vs K+B gajah sewarna kotak (c1 dan f4 sama-sama gelap? c1 gelap, f4 gelap)
  assert.equal(insufficientMaterial(parseFEN('4k3/8/8/8/5b2/8/8/2B1K3 w - - 0 1').board), true);
  // Gajah beda warna kotak -> masih bisa mate
  assert.equal(insufficientMaterial(parseFEN('4k3/8/8/8/4b3/8/8/2B1K3 w - - 0 1').board), false);
});

test('bidak terpin tidak bisa meninggalkan garis pin', () => {
  // Kuda e2 terpin oleh benteng e8 terhadap raja e1.
  const s = parseFEN('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
  const knightMoves = generateLegalMoves(s).filter((m) => m.piece === 'N');
  assert.equal(knightMoves.length, 0);
});

test('ringkasan tangkapan dan selisih materi', () => {
  const { state } = play(initialState(), 'e2e4', 'd7d5', 'e4d5', 'd8d5');
  const summary = capturedSummary(state.board);
  assert.deepEqual(summary.capturedBy.w, ['p']);
  assert.deepEqual(summary.capturedBy.b, ['p']);
  assert.equal(summary.material, 0);
  const up = parseFEN('4k3/8/8/8/8/8/8/4KQ2 w - - 0 1');
  assert.equal(capturedSummary(up.board).material, 900);
});

test('applyMove tidak mengubah state asal', () => {
  const s = initialState();
  const before = toFEN(s);
  applyMove(s, findMoveByUCI(s, 'e2e4'));
  assert.equal(toFEN(s), before);
});
