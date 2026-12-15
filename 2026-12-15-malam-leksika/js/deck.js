// deck.js — model deck kartu: validasi, CRUD, cari/filter/urut, impor-ekspor
// JSON & CSV, generator soal kuis, dan deck contoh. Murni tanpa DOM.
import { newSrsState, validateSrsState, cardStatus, todayKey } from './srs.js';

function fail(message) { throw new Error(message); }
let counter = 0;
export function makeId(now = Date.now()) {
  counter += 1;
  return `c${now.toString(36)}${counter.toString(36)}`;
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Normalisasi + validasi input kartu. Duplikat kata (case-insensitive) ditolak. */
export function validateCardInput(input, existing = [], ignoreId = null) {
  if (!input || typeof input !== 'object') fail('Data kartu tidak valid.');
  const front = clean(input.front, 80);
  const back = clean(input.back, 120);
  if (!front) fail('Kata (EN) wajib diisi.');
  if (!back) fail('Arti (ID) wajib diisi.');
  const dupe = existing.find((c) => c.id !== ignoreId && c.front.toLowerCase() === front.toLowerCase());
  if (dupe) fail(`Kata "${front}" sudah ada di deck.`);
  return {
    front, back,
    category: clean(input.category, 40) || 'Umum',
    example: clean(input.example, 200),
  };
}

export function createCard(input, existing = [], today = todayKey(), id = makeId()) {
  const fields = validateCardInput(input, existing);
  return { id, ...fields, srs: newSrsState(today), introducedOn: null, createdOn: today };
}

/** Edit isi kartu tanpa menyentuh jadwal SRS-nya. Mengembalikan deck baru. */
export function updateCard(cards, id, input) {
  const idx = cards.findIndex((c) => c.id === id);
  if (idx < 0) fail('Kartu tidak ditemukan.');
  const fields = validateCardInput(input, cards, id);
  const next = [...cards];
  next[idx] = { ...cards[idx], ...fields };
  return next;
}

export function removeCard(cards, id) {
  if (!cards.some((c) => c.id === id)) fail('Kartu tidak ditemukan.');
  return cards.filter((c) => c.id !== id);
}

export function listCategories(cards) {
  return [...new Set(cards.map((c) => c.category || 'Umum'))].sort((a, b) => a.localeCompare(b));
}

/** Cari (kata/arti/contoh/kategori) + filter kategori/status + urutan. */
export function queryCards(cards, { search = '', category = '', status = '', sort = 'front', today = todayKey() } = {}) {
  const q = search.trim().toLowerCase();
  let rows = cards.filter((c) => {
    if (category && (c.category || 'Umum') !== category) return false;
    if (status && cardStatus(c, today) !== status) return false;
    if (!q) return true;
    return [c.front, c.back, c.example, c.category].join(' ').toLowerCase().includes(q);
  });
  const by = {
    front: (a, b) => a.front.localeCompare(b.front),
    due: (a, b) => a.srs.due.localeCompare(b.srs.due) || a.front.localeCompare(b.front),
    ef: (a, b) => a.srs.ef - b.srs.ef || a.front.localeCompare(b.front),
    interval: (a, b) => b.srs.interval - a.srs.interval || a.front.localeCompare(b.front),
  };
  if (!by[sort]) fail(`Urutan "${sort}" tidak dikenal.`);
  return rows.sort(by[sort]);
}

// ---------- Ekspor / impor ----------
export function exportJSON(cards) {
  return JSON.stringify({ app: 'leksika', version: 1, exportedCards: cards.length, cards }, null, 2);
}

function reviveCard(raw, existing, today) {
  if (!raw || typeof raw !== 'object') fail('Entri kartu bukan objek.');
  const fields = validateCardInput(raw, existing);
  const card = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    ...fields,
    srs: raw.srs ? validateSrsState({ ...raw.srs }) : newSrsState(today),
    introducedOn: typeof raw.introducedOn === 'string' ? raw.introducedOn : null,
    createdOn: typeof raw.createdOn === 'string' ? raw.createdOn : today,
  };
  if (existing.some((c) => c.id === card.id)) card.id = makeId();
  return card;
}

/** Impor JSON hasil ekspor Leksika (atau array kartu polos). Menggabungkan ke
 *  deck lama; kartu duplikat/rusak dilewati dan dilaporkan, bukan menggagalkan semua. */
export function importJSON(text, existing = [], today = todayKey()) {
  let data;
  try { data = JSON.parse(text); } catch { fail('File bukan JSON yang valid.'); }
  const list = Array.isArray(data) ? data : data?.cards;
  if (!Array.isArray(list)) fail('JSON tidak berisi daftar kartu (field "cards").');
  const cards = [...existing];
  const report = { added: 0, skipped: [] };
  for (const raw of list) {
    try { cards.push(reviveCard(raw, cards, today)); report.added += 1; }
    catch (e) { report.skipped.push(`${raw?.front ?? '(tanpa kata)'}: ${e.message}`); }
  }
  return { cards, report };
}

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export function exportCSV(cards) {
  const head = 'front,back,category,example,interval,ef,due,repetitions,lapses';
  const lines = cards.map((c) => [c.front, c.back, c.category, c.example, c.srs.interval, c.srs.ef, c.srs.due, c.srs.repetitions, c.srs.lapses].map(csvCell).join(','));
  return [head, ...lines].join('\n') + '\n';
}

/** Parser CSV RFC-4180 sederhana: kutip, koma & baris baru di dalam kutip, CRLF. */
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** Impor CSV dengan header front,back[,category,example]. Kolom SRS diabaikan
 *  (kartu impor mulai sebagai kartu baru) supaya jadwal tidak rusak. */
export function importCSV(text, existing = [], today = todayKey()) {
  const rows = parseCSV(text);
  if (rows.length < 2) fail('CSV harus punya baris header dan minimal satu kartu.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const fi = head.indexOf('front'), bi = head.indexOf('back');
  if (fi < 0 || bi < 0) fail('Header CSV wajib berisi kolom front dan back.');
  const ci = head.indexOf('category'), ei = head.indexOf('example');
  const cards = [...existing];
  const report = { added: 0, skipped: [] };
  for (const r of rows.slice(1)) {
    try {
      cards.push(createCard({ front: r[fi], back: r[bi], category: ci >= 0 ? r[ci] : '', example: ei >= 0 ? r[ei] : '' }, cards, today));
      report.added += 1;
    } catch (e) { report.skipped.push(`${r[fi] ?? '(kosong)'}: ${e.message}`); }
  }
  return { cards, report };
}

// ---------- Kuis ----------
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Soal pilihan ganda: pengecoh diambil dari kategori yang sama dulu. */
export function makeMultipleChoice(cards, count = 10, rng = Math.random) {
  if (cards.length < 4) fail('Kuis pilihan ganda butuh minimal 4 kartu di deck.');
  return shuffle(cards, rng).slice(0, Math.min(count, cards.length)).map((card) => {
    const sameCat = cards.filter((c) => c.id !== card.id && c.category === card.category);
    const others = cards.filter((c) => c.id !== card.id && c.category !== card.category);
    const distractors = [...shuffle(sameCat, rng), ...shuffle(others, rng)].slice(0, 3);
    const options = shuffle([card, ...distractors], rng).map((c) => ({ id: c.id, text: c.back }));
    return { cardId: card.id, prompt: card.front, example: card.example, options, answerId: card.id };
  });
}

export function makeTypingQuiz(cards, count = 10, rng = Math.random) {
  if (!cards.length) fail('Deck kosong — tambah kartu dulu.');
  return shuffle(cards, rng).slice(0, Math.min(count, cards.length))
    .map((c) => ({ cardId: c.id, prompt: c.back, hint: c.category, answer: c.front }));
}

/** Jarak Levenshtein untuk menilai jawaban ketik yang "hampir benar" (typo 1 huruf). */
export function levenshtein(a, b) {
  const s = a.toLowerCase(), t = b.toLowerCase();
  const dp = Array.from({ length: s.length + 1 }, (_, i) => [i, ...Array(t.length).fill(0)]);
  for (let j = 1; j <= t.length; j++) dp[0][j] = j;
  for (let i = 1; i <= s.length; i++) {
    for (let j = 1; j <= t.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
  }
  return dp[s.length][t.length];
}

/** 'exact' | 'close' (typo 1 huruf, kata >= 5 huruf) | 'wrong'. */
export function checkTyping(answer, expected) {
  const a = answer.trim().toLowerCase(), e = expected.trim().toLowerCase();
  if (!a) return 'wrong';
  if (a === e) return 'exact';
  if (e.length >= 5 && levenshtein(a, e) === 1) return 'close';
  return 'wrong';
}

// ---------- Deck contoh ----------
const SAMPLE = [
  ['resilient', 'tangguh, ulet', 'Akademik', 'She is resilient under pressure.'],
  ['inevitable', 'tak terhindarkan', 'Akademik', 'Change is inevitable.'],
  ['comprehensive', 'menyeluruh, lengkap', 'Akademik', 'A comprehensive report takes time.'],
  ['significant', 'berarti, signifikan', 'Akademik', 'A significant increase in sales.'],
  ['approach', 'pendekatan; mendekati', 'Akademik', 'We need a new approach.'],
  ['approximately', 'kira-kira, sekitar', 'Akademik', 'Approximately fifty people came.'],
  ['consequence', 'akibat, konsekuensi', 'Akademik', 'Every action has a consequence.'],
  ['emphasize', 'menekankan', 'Akademik', 'He emphasized the deadline.'],
  ['deadline', 'tenggat waktu', 'Kerja', 'The deadline is Friday.'],
  ['schedule', 'jadwal; menjadwalkan', 'Kerja', 'Check the meeting schedule.'],
  ['reliable', 'dapat diandalkan', 'Kerja', 'She is a reliable teammate.'],
  ['efficient', 'efisien', 'Kerja', 'An efficient workflow saves hours.'],
  ['negotiate', 'bernegosiasi', 'Kerja', 'They negotiated a better price.'],
  ['feedback', 'umpan balik', 'Kerja', 'Thanks for the feedback.'],
  ['priority', 'prioritas', 'Kerja', 'Safety is our top priority.'],
  ['colleague', 'rekan kerja', 'Kerja', 'My colleague helped me debug.'],
  ['journey', 'perjalanan', 'Sehari-hari', 'The journey took six hours.'],
  ['borrow', 'meminjam', 'Sehari-hari', 'Can I borrow your charger?'],
  ['avoid', 'menghindari', 'Sehari-hari', 'Avoid eating too late.'],
  ['notice', 'memperhatikan; pemberitahuan', 'Sehari-hari', 'Did you notice the sign?'],
  ['plenty', 'banyak, berlimpah', 'Sehari-hari', 'We have plenty of time.'],
  ['rarely', 'jarang', 'Sehari-hari', 'He rarely complains.'],
  ['ordinary', 'biasa', 'Sehari-hari', 'An ordinary day at the office.'],
  ['improve', 'meningkatkan, memperbaiki', 'Sehari-hari', 'Practice to improve your English.'],
  ['deploy', 'menerapkan, men-deploy', 'Teknologi', 'Deploy the update tonight.'],
  ['database', 'basis data', 'Teknologi', 'The database stores user records.'],
  ['vulnerable', 'rentan', 'Teknologi', 'Outdated software is vulnerable.'],
  ['encrypt', 'mengenkripsi', 'Teknologi', 'Encrypt the backup file.'],
  ['latency', 'latensi, keterlambatan', 'Teknologi', 'Low latency matters in games.'],
  ['interface', 'antarmuka', 'Teknologi', 'A clean interface is easier to use.'],
  ['backup', 'cadangan', 'Teknologi', 'Keep a backup of your thesis.'],
  ['update', 'memperbarui; pembaruan', 'Teknologi', 'Update the app to the latest version.'],
];

export function sampleDeck(today = todayKey()) {
  return SAMPLE.map(([front, back, category, example], i) =>
    createCard({ front, back, category, example }, [], today, `sample-${i + 1}`));
}
