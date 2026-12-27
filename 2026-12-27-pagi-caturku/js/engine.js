// CaturKu — mesin catur dari nol: representasi papan, generator langkah legal,
// FEN, SAN, status permainan, dan perft. Tanpa dependensi.
//
// Papan: array 64, indeks 0 = a8, 7 = h8, 56 = a1, 63 = h1 (urutan baca FEN).
// Bidak putih huruf besar (PNBRQK), hitam huruf kecil (pnbrqk), null = kosong.
// State immutable-ish: applyMove mengembalikan state baru, state lama utuh.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
export const PIECE_NAMES_ID = {
  p: 'Pion', n: 'Kuda', b: 'Gajah', r: 'Benteng', q: 'Menteri', k: 'Raja',
};

const KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

export const rowOf = (sq) => Math.floor(sq / 8); // 0 = rank 8
export const fileOf = (sq) => sq % 8; // 0 = file a
export const squareName = (sq) => 'abcdefgh'[fileOf(sq)] + (8 - rowOf(sq));
export function parseSquare(name) {
  if (!/^[a-h][1-8]$/.test(name)) throw new Error(`Kotak tidak valid: ${name}`);
  return (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
}
export const colorOf = (piece) => (piece === piece.toUpperCase() ? 'w' : 'b');
export const opponent = (color) => (color === 'w' ? 'b' : 'w');
const onBoard = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;
const idx = (r, f) => r * 8 + f;

export function parseFEN(fen) {
  const parts = String(fen).trim().split(/\s+/);
  if (parts.length < 2) throw new Error('FEN harus punya minimal papan dan giliran');
  const [placement, turn, castlingRaw = '-', epRaw = '-', halfRaw = '0', fullRaw = '1'] = parts;
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error('FEN: papan harus 8 baris');
  const board = new Array(64).fill(null);
  rows.forEach((rowText, r) => {
    let f = 0;
    for (const ch of rowText) {
      if (/\d/.test(ch)) {
        f += Number(ch);
      } else if ('pnbrqkPNBRQK'.includes(ch)) {
        if (f > 7) throw new Error('FEN: baris terlalu panjang');
        board[idx(r, f)] = ch;
        f += 1;
      } else {
        throw new Error(`FEN: karakter tidak dikenal "${ch}"`);
      }
    }
    if (f !== 8) throw new Error(`FEN: baris ${8 - r} tidak berjumlah 8 kotak`);
  });
  if (turn !== 'w' && turn !== 'b') throw new Error('FEN: giliran harus w atau b');
  const kings = board.filter((p) => p === 'K').length + board.filter((p) => p === 'k').length;
  if (board.filter((p) => p === 'K').length !== 1 || board.filter((p) => p === 'k').length !== 1 || kings !== 2) {
    throw new Error('FEN: harus ada tepat satu raja putih dan satu raja hitam');
  }
  const castling = castlingRaw === '-' ? '' : castlingRaw;
  if (!/^[KQkq]*$/.test(castling)) throw new Error('FEN: hak rokade tidak valid');
  const ep = epRaw === '-' ? null : parseSquare(epRaw);
  const halfmove = Number(halfRaw);
  const fullmove = Number(fullRaw);
  if (!Number.isInteger(halfmove) || halfmove < 0) throw new Error('FEN: halfmove tidak valid');
  if (!Number.isInteger(fullmove) || fullmove < 1) throw new Error('FEN: fullmove tidak valid');
  return { board, turn, castling, ep, halfmove, fullmove };
}

export function toFEN(state) {
  const rows = [];
  for (let r = 0; r < 8; r += 1) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f += 1) {
      const piece = state.board[idx(r, f)];
      if (!piece) empty += 1;
      else {
        if (empty) row += empty;
        empty = 0;
        row += piece;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return [
    rows.join('/'),
    state.turn,
    state.castling || '-',
    state.ep === null ? '-' : squareName(state.ep),
    state.halfmove,
    state.fullmove,
  ].join(' ');
}

export const initialState = () => parseFEN(START_FEN);

export function findKing(board, color) {
  return board.indexOf(color === 'w' ? 'K' : 'k');
}

/** Apakah kotak `sq` diserang bidak warna `by`? */
export function isSquareAttacked(board, sq, by) {
  const r = rowOf(sq);
  const f = fileOf(sq);
  // Pion: pion putih menyerang ke atas (baris mengecil), jadi penyerang putih
  // berada satu baris di bawah kotak target; sebaliknya untuk hitam.
  const pawnRow = by === 'w' ? r + 1 : r - 1;
  const pawn = by === 'w' ? 'P' : 'p';
  for (const df of [-1, 1]) {
    if (onBoard(pawnRow, f + df) && board[idx(pawnRow, f + df)] === pawn) return true;
  }
  const knight = by === 'w' ? 'N' : 'n';
  for (const [dr, df] of KNIGHT_DELTAS) {
    if (onBoard(r + dr, f + df) && board[idx(r + dr, f + df)] === knight) return true;
  }
  const king = by === 'w' ? 'K' : 'k';
  for (const [dr, df] of KING_DELTAS) {
    if (onBoard(r + dr, f + df) && board[idx(r + dr, f + df)] === king) return true;
  }
  const sliders = [
    [ROOK_DIRS, by === 'w' ? 'RQ' : 'rq'],
    [BISHOP_DIRS, by === 'w' ? 'BQ' : 'bq'],
  ];
  for (const [dirs, types] of sliders) {
    for (const [dr, df] of dirs) {
      let nr = r + dr;
      let nf = f + df;
      while (onBoard(nr, nf)) {
        const piece = board[idx(nr, nf)];
        if (piece) {
          if (types.includes(piece)) return true;
          break;
        }
        nr += dr;
        nf += df;
      }
    }
  }
  return false;
}

export const inCheck = (state, color = state.turn) =>
  isSquareAttacked(state.board, findKing(state.board, color), opponent(color));

function pseudoMovesFor(state, sq) {
  const { board } = state;
  const piece = board[sq];
  if (!piece) return [];
  const color = colorOf(piece);
  const type = piece.toLowerCase();
  const r = rowOf(sq);
  const f = fileOf(sq);
  const moves = [];
  const push = (to, extra = {}) => moves.push({
    from: sq, to, piece, captured: board[to] || null,
    promotion: null, castle: null, enPassant: false, doublePush: false, ...extra,
  });
  const targetOk = (to) => !board[to] || colorOf(board[to]) !== color;

  if (type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const promoRow = color === 'w' ? 0 : 7;
    const pushPawn = (to, extra = {}) => {
      if (rowOf(to) === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n']) {
          push(to, { ...extra, promotion: color === 'w' ? promo.toUpperCase() : promo });
        }
      } else push(to, extra);
    };
    const one = idx(r + dir, f);
    if (onBoard(r + dir, f) && !board[one]) {
      pushPawn(one);
      const two = idx(r + 2 * dir, f);
      if (r === startRow && !board[two]) push(two, { doublePush: true });
    }
    for (const df of [-1, 1]) {
      const nr = r + dir;
      const nf = f + df;
      if (!onBoard(nr, nf)) continue;
      const to = idx(nr, nf);
      if (board[to] && colorOf(board[to]) !== color) pushPawn(to);
      else if (state.ep === to) {
        // En passant: pion lawan yang baru double-push ada di samping.
        const victim = idx(r, nf);
        if (board[victim] === (color === 'w' ? 'p' : 'P')) {
          push(to, { enPassant: true, captured: board[victim] });
        }
      }
    }
    return moves;
  }

  if (type === 'n' || type === 'k') {
    const deltas = type === 'n' ? KNIGHT_DELTAS : KING_DELTAS;
    for (const [dr, df] of deltas) {
      if (!onBoard(r + dr, f + df)) continue;
      const to = idx(r + dr, f + df);
      if (targetOk(to)) push(to);
    }
    if (type === 'k') addCastlingMoves(state, sq, color, moves);
    return moves;
  }

  const dirs = type === 'r' ? ROOK_DIRS : type === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
  for (const [dr, df] of dirs) {
    let nr = r + dr;
    let nf = f + df;
    while (onBoard(nr, nf)) {
      const to = idx(nr, nf);
      if (!board[to]) push(to);
      else {
        if (colorOf(board[to]) !== color) push(to);
        break;
      }
      nr += dr;
      nf += df;
    }
  }
  return moves;
}

function addCastlingMoves(state, kingSq, color, moves) {
  const homeRow = color === 'w' ? 7 : 0;
  if (kingSq !== idx(homeRow, 4)) return;
  const enemy = opponent(color);
  if (isSquareAttacked(state.board, kingSq, enemy)) return; // tidak boleh rokade saat skak
  const sides = [
    { right: color === 'w' ? 'K' : 'k', rookFrom: idx(homeRow, 7), empty: [5, 6], safe: [5, 6], kingTo: idx(homeRow, 6) },
    { right: color === 'w' ? 'Q' : 'q', rookFrom: idx(homeRow, 0), empty: [3, 2, 1], safe: [3, 2], kingTo: idx(homeRow, 2) },
  ];
  for (const side of sides) {
    if (!state.castling.includes(side.right)) continue;
    if (state.board[side.rookFrom] !== (color === 'w' ? 'R' : 'r')) continue;
    if (side.empty.some((f) => state.board[idx(homeRow, f)])) continue;
    // Raja tidak boleh melewati / mendarat di kotak yang diserang.
    if (side.safe.some((f) => isSquareAttacked(state.board, idx(homeRow, f), enemy))) continue;
    moves.push({
      from: kingSq, to: side.kingTo, piece: state.board[kingSq], captured: null,
      promotion: null, castle: side.right, enPassant: false, doublePush: false,
    });
  }
}

/** Terapkan langkah, kembalikan state baru (state asal tidak diubah). */
export function applyMove(state, move) {
  const board = state.board.slice();
  const color = colorOf(move.piece);
  board[move.from] = null;
  if (move.enPassant) board[idx(rowOf(move.from), fileOf(move.to))] = null;
  board[move.to] = move.promotion || move.piece;
  if (move.castle) {
    const homeRow = color === 'w' ? 7 : 0;
    const kingSide = move.castle.toLowerCase() === 'k';
    const rookFrom = idx(homeRow, kingSide ? 7 : 0);
    const rookTo = idx(homeRow, kingSide ? 5 : 3);
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
  }
  // Hak rokade hilang bila raja/benteng bergerak atau benteng asal ditangkap.
  let castling = state.castling;
  const strip = (chars) => { castling = castling.split('').filter((c) => !chars.includes(c)).join(''); };
  if (move.piece === 'K') strip('KQ');
  if (move.piece === 'k') strip('kq');
  const rookHomes = { 63: 'K', 56: 'Q', 7: 'k', 0: 'q' };
  if (rookHomes[move.from]) strip(rookHomes[move.from]);
  if (rookHomes[move.to]) strip(rookHomes[move.to]);
  return {
    board,
    turn: opponent(state.turn),
    castling,
    ep: move.doublePush ? idx((rowOf(move.from) + rowOf(move.to)) / 2, fileOf(move.from)) : null,
    halfmove: move.piece.toLowerCase() === 'p' || move.captured ? 0 : state.halfmove + 1,
    fullmove: state.turn === 'b' ? state.fullmove + 1 : state.fullmove,
  };
}

/** Semua langkah legal untuk warna yang sedang jalan (atau `color` bila sama dengan giliran). */
export function generateLegalMoves(state) {
  const moves = [];
  for (let sq = 0; sq < 64; sq += 1) {
    const piece = state.board[sq];
    if (!piece || colorOf(piece) !== state.turn) continue;
    for (const move of pseudoMovesFor(state, sq)) {
      const next = applyMove(state, move);
      // Legal bila raja sendiri tidak tertinggal dalam skak
      // (menangani pin, termasuk pin en-passant yang membuka garis benteng/menteri).
      if (!isSquareAttacked(next.board, findKing(next.board, state.turn), opponent(state.turn))) {
        moves.push(move);
      }
    }
  }
  return moves;
}

export const legalMovesFrom = (state, sq) =>
  generateLegalMoves(state).filter((m) => m.from === sq);

export function insufficientMaterial(board) {
  const pieces = board.filter(Boolean).map((p) => p.toLowerCase()).filter((t) => t !== 'k');
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0] === 'b' || pieces[0] === 'n')) return true;
  // K+B vs K+B dengan gajah sewarna kotak = remis.
  if (pieces.length === 2 && pieces.every((t) => t === 'b')) {
    const bishops = board.map((p, sq) => (p && p.toLowerCase() === 'b' ? sq : -1)).filter((s) => s >= 0);
    const colors = bishops.map((sq) => (rowOf(sq) + fileOf(sq)) % 2);
    if (colors[0] === colors[1]) return true;
  }
  return false;
}

/**
 * Status: { over, result: '1-0'|'0-1'|'1/2-1/2'|null, reason, check, legalCount }
 * reason: 'skakmat' | 'stalemate' | 'aturan-50' | 'materi-tidak-cukup' | null
 */
export function gameStatus(state, legalMoves = generateLegalMoves(state)) {
  const check = inCheck(state);
  if (legalMoves.length === 0) {
    if (check) {
      return {
        over: true, check, legalCount: 0, reason: 'skakmat',
        result: state.turn === 'w' ? '0-1' : '1-0',
      };
    }
    return { over: true, check, legalCount: 0, reason: 'stalemate', result: '1/2-1/2' };
  }
  if (state.halfmove >= 100) {
    return { over: true, check, legalCount: legalMoves.length, reason: 'aturan-50', result: '1/2-1/2' };
  }
  if (insufficientMaterial(state.board)) {
    return { over: true, check, legalCount: legalMoves.length, reason: 'materi-tidak-cukup', result: '1/2-1/2' };
  }
  return { over: false, check, legalCount: legalMoves.length, reason: null, result: null };
}

/** Notasi SAN lengkap: disambiguasi, tangkapan, promosi, rokade, +/#. */
export function moveToSAN(state, move, legalMoves = generateLegalMoves(state)) {
  if (move.castle) {
    const base = move.castle.toLowerCase() === 'k' ? 'O-O' : 'O-O-O';
    return base + sanSuffix(state, move);
  }
  const type = move.piece.toLowerCase();
  let san = '';
  if (type === 'p') {
    if (move.captured) san += `${'abcdefgh'[fileOf(move.from)]}x`;
    san += squareName(move.to);
    if (move.promotion) san += `=${move.promotion.toUpperCase()}`;
  } else {
    san += type.toUpperCase();
    const rivals = legalMoves.filter(
      (m) => m.to === move.to && m.piece === move.piece && m.from !== move.from,
    );
    if (rivals.length > 0) {
      const sameFile = rivals.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRow = rivals.some((m) => rowOf(m.from) === rowOf(move.from));
      if (!sameFile) san += 'abcdefgh'[fileOf(move.from)];
      else if (!sameRow) san += String(8 - rowOf(move.from));
      else san += squareName(move.from);
    }
    if (move.captured) san += 'x';
    san += squareName(move.to);
  }
  return san + sanSuffix(state, move);
}

function sanSuffix(state, move) {
  const next = applyMove(state, move);
  if (!inCheck(next)) return '';
  return generateLegalMoves(next).length === 0 ? '#' : '+';
}

/** Cari langkah legal dari notasi UCI sederhana, mis. "e2e4", "e7e8q". */
export function findMoveByUCI(state, uci) {
  const text = String(uci).trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text)) return null;
  const from = parseSquare(text.slice(0, 2));
  const to = parseSquare(text.slice(2, 4));
  const promo = text[4] || null;
  return generateLegalMoves(state).find((m) => m.from === from && m.to === to
    && (promo ? m.promotion && m.promotion.toLowerCase() === promo : !m.promotion)) || null;
}

export const moveToUCI = (move) =>
  squareName(move.from) + squareName(move.to) + (move.promotion ? move.promotion.toLowerCase() : '');

/** Perft: hitung daun pohon langkah sedalam `depth` — uji kebenaran generator. */
export function perft(state, depth) {
  if (depth === 0) return 1;
  const moves = generateLegalMoves(state);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) nodes += perft(applyMove(state, move), depth - 1);
  return nodes;
}

/** Bidak yang sudah tertangkap tiap warna + selisih materi (centipawn, + = putih unggul). */
export function capturedSummary(board) {
  const startCounts = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const present = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const piece of board) {
    if (!piece || piece.toLowerCase() === 'k') continue;
    present[colorOf(piece)][piece.toLowerCase()] += 1;
  }
  const capturedBy = { w: [], b: [] }; // bidak lawan yang ditangkap warna tsb
  let material = 0;
  for (const type of Object.keys(startCounts)) {
    material += PIECE_VALUES[type] * (present.w[type] - present.b[type]);
    for (let i = 0; i < Math.max(0, startCounts[type] - present.b[type]); i += 1) capturedBy.w.push(type);
    for (let i = 0; i < Math.max(0, startCounts[type] - present.w[type]); i += 1) capturedBy.b.push(type);
  }
  const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
  capturedBy.w.sort((a, b) => order[a] - order[b]);
  capturedBy.b.sort((a, b) => order[a] - order[b]);
  return { capturedBy, material };
}
