import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCard, updateCard, removeCard, queryCards, listCategories,
  exportJSON, importJSON, exportCSV, importCSV, parseCSV,
  makeMultipleChoice, makeTypingQuiz, checkTyping, levenshtein, sampleDeck,
} from '../js/deck.js';

const T = '2026-12-15';
// RNG deterministik (LCG) supaya test kuis stabil.
const rng = (seed = 42) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('createCard: normalisasi, kategori default, duplikat ditolak', () => {
  const c = createCard({ front: '  resilient ', back: 'tangguh' }, [], T);
  assert.equal(c.front, 'resilient');
  assert.equal(c.category, 'Umum');
  assert.equal(c.srs.reviews, 0);
  assert.throws(() => createCard({ front: 'RESILIENT', back: 'x' }, [c], T), /sudah ada/);
  assert.throws(() => createCard({ front: '', back: 'x' }, [], T));
  assert.throws(() => createCard({ front: 'x', back: ' ' }, [], T));
});

test('updateCard menjaga jadwal SRS; removeCard menghapus tepat satu', () => {
  const deck = sampleDeck(T);
  const target = { ...deck[0], srs: { ...deck[0].srs, reviews: 4, interval: 15 } };
  const edited = updateCard([target, ...deck.slice(1)], target.id, { front: target.front, back: 'arti baru', category: 'X', example: '' });
  assert.equal(edited[0].back, 'arti baru');
  assert.equal(edited[0].srs.interval, 15);
  assert.throws(() => updateCard(deck, deck[0].id, { front: deck[1].front, back: 'x' }), /sudah ada/);
  assert.equal(removeCard(deck, deck[0].id).length, deck.length - 1);
  assert.throws(() => removeCard(deck, 'tidak-ada'));
});

test('queryCards: cari, filter kategori/status, urutan', () => {
  const deck = sampleDeck(T);
  assert.ok(queryCards(deck, { search: 'tangguh', today: T }).some((c) => c.front === 'resilient'));
  assert.ok(queryCards(deck, { category: 'Teknologi', today: T }).every((c) => c.category === 'Teknologi'));
  assert.equal(queryCards(deck, { status: 'new', today: T }).length, deck.length);
  assert.equal(queryCards(deck, { status: 'due', today: T }).length, 0);
  const sorted = queryCards(deck, { sort: 'front', today: T }).map((c) => c.front);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => a.localeCompare(b)));
  assert.throws(() => queryCards(deck, { sort: 'acak' }));
  assert.deepEqual(listCategories(deck), ['Akademik', 'Kerja', 'Sehari-hari', 'Teknologi']);
});

test('JSON: ekspor-impor roundtrip mempertahankan SRS, duplikat dilewati', () => {
  const deck = sampleDeck(T).slice(0, 3);
  deck[0].srs = { ...deck[0].srs, reviews: 5, interval: 38, ef: 2.6, due: '2027-01-20' };
  const { cards, report } = importJSON(exportJSON(deck), [], T);
  assert.equal(report.added, 3);
  assert.equal(cards[0].srs.interval, 38);
  const again = importJSON(exportJSON(deck), cards, T);
  assert.equal(again.report.added, 0);
  assert.equal(again.report.skipped.length, 3);
  assert.throws(() => importJSON('bukan json', [], T));
  assert.throws(() => importJSON('{"foo":1}', [], T));
});

test('CSV: ekspor dengan koma/kutip, parse & impor kembali', () => {
  const tricky = createCard({ front: 'well-known', back: 'terkenal, masyhur', category: 'Umum', example: 'A "well-known" fact, indeed.' }, [], T);
  const csv = exportCSV([tricky]);
  assert.match(csv, /"terkenal, masyhur"/);
  const rows = parseCSV(csv);
  assert.equal(rows[1][1], 'terkenal, masyhur');
  assert.equal(rows[1][3], 'A "well-known" fact, indeed.');
  const { cards, report } = importCSV(csv, [], T);
  assert.equal(report.added, 1);
  assert.equal(cards[0].srs.reviews, 0); // impor CSV mulai sebagai kartu baru
});

test('impor CSV: header wajib front/back, baris rusak dilewati bukan menggagalkan', () => {
  assert.throws(() => importCSV('kata,arti\na,b\n', [], T), /front dan back/);
  const { report } = importCSV('front,back\nhello,halo\nhello,halo lagi\n,kosong\nworld,dunia\n', [], T);
  assert.equal(report.added, 2);
  assert.equal(report.skipped.length, 2);
});

test('parseCSV: CRLF, BOM, baris kosong', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n1,2\r\n\r\n3,4\n'), [['a', 'b'], ['1', '2'], ['3', '4']]);
});

test('kuis pilihan ganda: 4 opsi unik, jawaban benar ada, pengecoh se-kategori dulu', () => {
  const deck = sampleDeck(T);
  const qs = makeMultipleChoice(deck, 10, rng());
  assert.equal(qs.length, 10);
  for (const q of qs) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options.map((o) => o.id)).size, 4);
    assert.ok(q.options.some((o) => o.id === q.answerId));
  }
  assert.throws(() => makeMultipleChoice(deck.slice(0, 3), 5, rng()), /minimal 4/);
});

test('kuis ketik + penilaian typo', () => {
  const deck = sampleDeck(T);
  const qs = makeTypingQuiz(deck, 5, rng());
  assert.equal(qs.length, 5);
  assert.ok(qs.every((q) => q.prompt && q.answer));
  assert.equal(checkTyping('Resilient', 'resilient'), 'exact');
  assert.equal(checkTyping('resilint', 'resilient'), 'close'); // 1 huruf hilang
  assert.equal(checkTyping('banana', 'resilient'), 'wrong');
  assert.equal(checkTyping('', 'resilient'), 'wrong');
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(levenshtein('', 'abc'), 3);
});

test('deck contoh: 32 kartu, semua valid & unik', () => {
  const deck = sampleDeck(T);
  assert.equal(deck.length, 32);
  assert.equal(new Set(deck.map((c) => c.front.toLowerCase())).size, 32);
  assert.ok(deck.every((c) => c.back && c.example && c.category));
});
