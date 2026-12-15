import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newSrsState, review, previewIntervals, cardStatus, buildQueue, forecast,
  deckStats, categoryStats, hardestCards, studyStreak, addDays, diffDays, parseDayKey,
} from '../js/srs.js';

const T = '2026-12-15';
const card = (front, srs, extra = {}) => ({ id: front, front, back: front, category: 'Umum', example: '', srs, introducedOn: null, ...extra });

test('tanggal: addDays/diffDays lintas bulan & tahun kabisat', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(diffDays('2026-12-15', '2026-12-22'), 7);
  assert.equal(diffDays('2026-12-22', '2026-12-15'), -7);
  assert.throws(() => parseDayKey('2026-02-30'));
  assert.throws(() => parseDayKey('15-12-2026'));
});

test('SM-2: interval 1 -> 6 -> interval*EF untuk nilai lulus', () => {
  let s = newSrsState(T);
  s = review(s, 4, T);
  assert.equal(s.interval, 1); assert.equal(s.due, '2026-12-16'); assert.equal(s.repetitions, 1);
  s = review(s, 4, '2026-12-16');
  assert.equal(s.interval, 6); assert.equal(s.due, '2026-12-22');
  s = review(s, 4, '2026-12-22');
  assert.equal(s.interval, 15); // round(6 * 2.5), EF tetap 2.5 pada nilai 4
  assert.equal(s.ef, 2.5);
});

test('SM-2: nilai 5 menaikkan EF, nilai rendah menurunkannya, lantai 1.3', () => {
  const s = newSrsState(T);
  assert.equal(review(s, 5, T).ef, 2.6);
  assert.equal(review(s, 3, T).ef, 2.36);
  assert.equal(review(s, 0, T).ef, 1.7);
  let low = { ...newSrsState(T), ef: 1.35 };
  assert.equal(review(low, 0, T).ef, 1.3);
});

test('SM-2: lupa (nilai <3) mereset repetisi, interval 1, lapses hanya bila pernah bisa', () => {
  let s = review(newSrsState(T), 5, T);
  s = review(s, 5, addDays(T, 1));
  const failed = review(s, 1, addDays(T, 7));
  assert.equal(failed.repetitions, 0);
  assert.equal(failed.interval, 1);
  assert.equal(failed.lapses, 1);
  assert.equal(review(newSrsState(T), 0, T).lapses, 0);
});

test('SM-2: input tidak diubah & nilai di luar 0-5 ditolak', () => {
  const s = newSrsState(T);
  review(s, 5, T);
  assert.equal(s.reviews, 0);
  assert.throws(() => review(s, 6, T));
  assert.throws(() => review(s, -1, T));
  assert.throws(() => review(s, 2.5, T));
});

test('previewIntervals cocok dengan review sungguhan', () => {
  const s = { ...newSrsState(T), repetitions: 3, interval: 15, reviews: 3 };
  const p = previewIntervals(s, T);
  for (let g = 0; g <= 5; g++) assert.equal(p[g], review(s, g, T).interval);
  assert.equal(p[0], 1);
  assert.ok(p[5] > p[3]);
});

test('cardStatus: new/due/learning/mastered', () => {
  assert.equal(cardStatus(card('a', newSrsState(T)), T), 'new');
  assert.equal(cardStatus(card('b', { ...newSrsState(T), reviews: 2, interval: 6, due: T }), T), 'due');
  assert.equal(cardStatus(card('c', { ...newSrsState(T), reviews: 2, interval: 6, due: addDays(T, 3) }), T), 'learning');
  assert.equal(cardStatus(card('d', { ...newSrsState(T), reviews: 6, interval: 40, due: addDays(T, 9) }), T), 'mastered');
  // mastered tapi sudah jatuh tempo -> due (harus direview)
  assert.equal(cardStatus(card('e', { ...newSrsState(T), reviews: 6, interval: 40, due: T }), T), 'due');
});

test('buildQueue: yang telat duluan, kartu baru dibatasi & dikurangi jatah hari ini', () => {
  const dueLate = card('late', { ...newSrsState(T), reviews: 2, interval: 6, due: '2026-12-10', ef: 2.0 });
  const dueToday = card('today', { ...newSrsState(T), reviews: 2, interval: 6, due: T, ef: 1.5 });
  const future = card('future', { ...newSrsState(T), reviews: 2, interval: 6, due: addDays(T, 2) });
  const fresh = ['n1', 'n2', 'n3'].map((f) => card(f, newSrsState(T)));
  const introduced = card('done-new', { ...newSrsState(T), reviews: 1, interval: 1, due: addDays(T, 1) }, { introducedOn: T });
  const q = buildQueue([dueToday, future, ...fresh, dueLate, introduced], T, 2);
  assert.deepEqual(q.map((c) => c.front), ['late', 'today', 'n1']); // batas 2 - 1 sudah dikenalkan = 1 baru
  assert.equal(buildQueue(fresh, T, 0).length, 0);
});

test('forecast: kartu telat masuk hari ini, di luar rentang diabaikan', () => {
  const cards = [
    card('a', { ...newSrsState(T), reviews: 1, due: '2026-12-01' }),
    card('b', { ...newSrsState(T), reviews: 1, due: T }),
    card('c', { ...newSrsState(T), reviews: 1, due: addDays(T, 3) }),
    card('d', { ...newSrsState(T), reviews: 1, due: addDays(T, 30) }),
    card('e', newSrsState(T)),
  ];
  const f = forecast(cards, T, 14);
  assert.equal(f.length, 14);
  assert.equal(f[0].count, 2);
  assert.equal(f[3].count, 1);
  assert.equal(f.reduce((n, b) => n + b.count, 0), 3);
});

test('deckStats & categoryStats & hardestCards', () => {
  const cards = [
    card('a', newSrsState(T)),
    card('b', { ...newSrsState(T), reviews: 3, interval: 6, due: T, lastGrade: 2, lapses: 2, ef: 1.8 }),
    card('c', { ...newSrsState(T), reviews: 6, interval: 40, due: addDays(T, 5), lastGrade: 5, ef: 2.7 }),
  ];
  cards[1].category = 'Kerja'; cards[2].category = 'Kerja';
  const s = deckStats(cards, T);
  assert.deepEqual([s.total, s.new, s.due, s.mastered, s.reviews], [3, 1, 1, 1, 9]);
  assert.equal(s.retention, 50);
  const cats = categoryStats(cards, T);
  assert.equal(cats[0].category, 'Kerja');
  assert.equal(cats[0].masteryPct, 50);
  assert.equal(hardestCards(cards)[0].front, 'b');
});

test('studyStreak: beruntun, belum belajar hari ini, dan putus', () => {
  assert.equal(studyStreak(['2026-12-13', '2026-12-14', T], T), 3);
  assert.equal(studyStreak(['2026-12-13', '2026-12-14'], T), 2);
  assert.equal(studyStreak(['2026-12-10', '2026-12-14'], T), 1);
  assert.equal(studyStreak([], T), 0);
  assert.equal(studyStreak(['2026-11-30', '2026-12-01'], '2026-12-01'), 2);
});
