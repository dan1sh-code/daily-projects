// srs.js — mesin spaced repetition SM-2 (SuperMemo-2) murni, tanpa DOM.
// Diuji di tests/srs.test.js. Semua tanggal memakai string "YYYY-MM-DD"
// (hari lokal) supaya penjadwalan tidak bergeser karena zona waktu.

export const MIN_EF = 1.3;
export const INITIAL_EF = 2.5;
export const DAY_MS = 86_400_000;

function fail(message) { throw new Error(message); }

/** Date -> "YYYY-MM-DD" menurut waktu lokal. */
export function toDayKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) fail('Tanggal tidak valid.');
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function todayKey(now = new Date()) { return toDayKey(now); }

/** "YYYY-MM-DD" -> Date tengah malam lokal. Menolak tanggal mustahil (2026-02-30). */
export function parseDayKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) fail(`Kunci hari "${key}" tidak valid.`);
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    fail(`Tanggal "${key}" tidak ada di kalender.`);
  }
  return date;
}

export function addDays(key, days) {
  if (!Number.isInteger(days)) fail('Jumlah hari harus bilangan bulat.');
  const date = parseDayKey(key);
  date.setDate(date.getDate() + days);
  return toDayKey(date);
}

/** Selisih hari b - a (positif bila b sesudah a). */
export function diffDays(a, b) {
  return Math.round((parseDayKey(b) - parseDayKey(a)) / DAY_MS);
}

/** Keadaan SRS awal untuk kartu baru: belum pernah direview, jatuh tempo hari ini. */
export function newSrsState(today = todayKey()) {
  parseDayKey(today);
  return { repetitions: 0, interval: 0, ef: INITIAL_EF, due: today, lapses: 0, reviews: 0, lastGrade: null };
}

export function validateSrsState(s) {
  if (!s || typeof s !== 'object') fail('Keadaan SRS harus berupa objek.');
  for (const k of ['repetitions', 'interval', 'lapses', 'reviews']) {
    if (!Number.isInteger(s[k]) || s[k] < 0) fail(`SRS.${k} harus bilangan bulat >= 0.`);
  }
  if (typeof s.ef !== 'number' || !Number.isFinite(s.ef) || s.ef < MIN_EF) fail(`SRS.ef harus >= ${MIN_EF}.`);
  parseDayKey(s.due);
  if (s.lastGrade !== null && (!Number.isInteger(s.lastGrade) || s.lastGrade < 0 || s.lastGrade > 5)) {
    fail('SRS.lastGrade harus null atau 0-5.');
  }
  return s;
}

/**
 * Terapkan satu review SM-2 dan kembalikan keadaan BARU (input tidak diubah).
 * grade 0-5: <3 = lupa (repetisi reset, interval 1 hari, lapses+1 bila kartu
 * pernah berhasil), >=3 = ingat (interval 1 -> 6 -> round(interval*EF)).
 * EF selalu disesuaikan: EF' = EF + (0.1 - (5-q)*(0.08 + (5-q)*0.02)), min 1.3.
 */
export function review(state, grade, today = todayKey()) {
  validateSrsState(state);
  parseDayKey(today);
  if (!Number.isInteger(grade) || grade < 0 || grade > 5) fail('Nilai review harus bilangan bulat 0-5.');

  const ef = Math.max(MIN_EF, state.ef + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  let { repetitions, interval, lapses } = state;

  if (grade < 3) {
    if (repetitions > 0) lapses += 1;
    repetitions = 0;
    interval = 1;
  } else {
    repetitions += 1;
    if (repetitions === 1) interval = 1;
    else if (repetitions === 2) interval = 6;
    else interval = Math.max(1, Math.round(state.interval * ef));
  }

  return {
    repetitions, interval, lapses,
    ef: Math.round(ef * 1000) / 1000,
    due: addDays(today, interval),
    reviews: state.reviews + 1,
    lastGrade: grade,
  };
}

/** Pratinjau interval berikutnya untuk tiap nilai 0-5 (label tombol nilai). */
export function previewIntervals(state, today = todayKey()) {
  const out = {};
  for (let g = 0; g <= 5; g++) out[g] = review(state, g, today).interval;
  return out;
}

/** Status kartu: 'new' | 'due' | 'learning' | 'mastered' (interval >= 21 hari). */
export function cardStatus(card, today = todayKey()) {
  validateSrsState(card.srs);
  if (card.srs.reviews === 0) return 'new';
  if (card.srs.interval >= 21 && card.srs.due > today) return 'mastered';
  if (card.srs.due <= today) return 'due';
  return 'learning';
}

export function isDue(card, today = todayKey()) {
  return card.srs.reviews > 0 && card.srs.due <= today;
}

/**
 * Antrean belajar hari ini: kartu jatuh tempo (paling telat duluan, lalu EF
 * terendah) diikuti kartu baru sampai batas harian. Kartu baru yang sudah
 * diperkenalkan hari ini (introducedOn == today) mengurangi jatah.
 */
export function buildQueue(cards, today = todayKey(), newLimit = 10) {
  if (!Number.isInteger(newLimit) || newLimit < 0) fail('Batas kartu baru harus bilangan bulat >= 0.');
  const due = cards.filter((c) => isDue(c, today))
    .sort((a, b) => a.srs.due.localeCompare(b.srs.due) || a.srs.ef - b.srs.ef || a.front.localeCompare(b.front));
  const introducedToday = cards.filter((c) => c.introducedOn === today).length;
  const fresh = cards.filter((c) => c.srs.reviews === 0)
    .sort((a, b) => a.front.localeCompare(b.front))
    .slice(0, Math.max(0, newLimit - introducedToday));
  return [...due, ...fresh];
}

/** Ramalan jumlah kartu jatuh tempo per hari untuk `days` hari ke depan.
 *  Kartu yang sudah telat dihitung masuk hari pertama (hari ini). */
export function forecast(cards, today = todayKey(), days = 14) {
  if (!Number.isInteger(days) || days < 1 || days > 366) fail('Rentang ramalan harus 1-366 hari.');
  const buckets = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i), count: 0 }));
  for (const card of cards) {
    if (card.srs.reviews === 0) continue;
    const offset = Math.max(0, diffDays(today, card.srs.due));
    if (offset < days) buckets[offset].count += 1;
  }
  return buckets;
}

/** Ringkasan deck: total, baru, jatuh tempo, belajar, dikuasai, retensi, EF rata-rata. */
export function deckStats(cards, today = todayKey()) {
  const stats = { total: cards.length, new: 0, due: 0, learning: 0, mastered: 0, reviews: 0, lapses: 0, avgEf: 0, retention: null };
  let efSum = 0, graded = 0, passed = 0;
  for (const card of cards) {
    stats[cardStatus(card, today)] += 1;
    stats.reviews += card.srs.reviews;
    stats.lapses += card.srs.lapses;
    efSum += card.srs.ef;
    if (card.srs.lastGrade !== null) { graded += 1; if (card.srs.lastGrade >= 3) passed += 1; }
  }
  stats.avgEf = cards.length ? Math.round((efSum / cards.length) * 100) / 100 : 0;
  stats.retention = graded ? Math.round((passed / graded) * 100) : null;
  return stats;
}

/** Penguasaan per kategori: persen kartu mastered+learning dari total kategori. */
export function categoryStats(cards, today = todayKey()) {
  const map = new Map();
  for (const card of cards) {
    const cat = card.category || 'Umum';
    if (!map.has(cat)) map.set(cat, { category: cat, total: 0, mastered: 0, due: 0, fresh: 0 });
    const row = map.get(cat);
    row.total += 1;
    const st = cardStatus(card, today);
    if (st === 'mastered') row.mastered += 1;
    if (st === 'due') row.due += 1;
    if (st === 'new') row.fresh += 1;
  }
  return [...map.values()]
    .map((r) => ({ ...r, masteryPct: r.total ? Math.round((r.mastered / r.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
}

/** Kartu tersulit: lapses terbanyak, lalu EF terendah. Hanya yang pernah direview. */
export function hardestCards(cards, limit = 5) {
  return cards.filter((c) => c.srs.reviews > 0)
    .sort((a, b) => b.srs.lapses - a.srs.lapses || a.srs.ef - b.srs.ef || a.front.localeCompare(b.front))
    .slice(0, limit);
}

/**
 * Streak belajar dari daftar hari aktif ("YYYY-MM-DD"): hari beruntun yang
 * berakhir hari ini, atau kemarin (streak belum putus sebelum hari berakhir).
 */
export function studyStreak(activeDays, today = todayKey()) {
  const set = new Set(activeDays);
  let cursor = set.has(today) ? today : addDays(today, -1);
  if (!set.has(cursor)) return 0;
  let streak = 0;
  while (set.has(cursor)) { streak += 1; cursor = addDays(cursor, -1); }
  return streak;
}
