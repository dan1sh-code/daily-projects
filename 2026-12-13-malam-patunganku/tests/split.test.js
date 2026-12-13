const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/split.js');

const people = [
  { id: 'a', name: 'Andi' }, { id: 'b', name: 'Budi' },
  { id: 'c', name: 'Citra' }, { id: 'd', name: 'Dewi' },
];
const ex = (over) => Object.assign(
  { id: 'x', title: 'Tes', amount: 100000, payerId: 'a', category: 'Makan', date: '2026-12-13',
    split: { mode: 'equal', shares: { a: 1, b: 1, c: 1, d: 1 } } }, over);

test('formatRupiah pakai pemisah ribuan titik', () => {
  assert.equal(C.formatRupiah(1250000), 'Rp1.250.000');
  assert.equal(C.formatRupiah(-50000), '-Rp50.000');
  assert.equal(C.formatRupiah(0), 'Rp0');
});

test('allocate rata: sisa pembulatan tidak hilang', () => {
  const r = C.allocate(100000, { a: 1, b: 1, c: 1 });
  assert.equal(r.a + r.b + r.c, 100000);
  assert.deepEqual(Object.values(r).sort((x, y) => y - x), [33334, 33333, 33333]);
});

test('allocate berbobot 2:1:1', () => {
  assert.deepEqual(C.allocate(240000, { a: 2, b: 1, c: 1 }), { a: 120000, b: 60000, c: 60000 });
});

test('allocate menolak bobot kosong', () => {
  assert.throws(() => C.allocate(1000, { a: 0 }), /Minimal satu peserta/);
});

test('splitShares exact harus sama dengan total', () => {
  const ok = ex({ split: { mode: 'exact', shares: { a: 60000, b: 40000 } } });
  assert.deepEqual(C.splitShares(ok), { a: 60000, b: 40000 });
  const bad = ex({ split: { mode: 'exact', shares: { a: 60000, b: 30000 } } });
  assert.throws(() => C.splitShares(bad), /harus sama dengan total/);
});

test('validateExpense menangkap input buruk', () => {
  const ids = people.map((p) => p.id);
  assert.deepEqual(C.validateExpense(ex({}), ids), []);
  assert.ok(C.validateExpense(ex({ title: ' ' }), ids).length > 0);
  assert.ok(C.validateExpense(ex({ amount: 0 }), ids).length > 0);
  assert.ok(C.validateExpense(ex({ payerId: 'zzz' }), ids).length > 0);
  assert.ok(C.validateExpense(ex({ split: { mode: 'equal', shares: {} } }), ids).length > 0);
});

test('computeBalances: nalangin vs jatah', () => {
  const bal = C.computeBalances(people, [ex({})]); // Andi bayar 100rb, rata 4 orang
  assert.equal(bal.a.paid, 100000); assert.equal(bal.a.owed, 25000); assert.equal(bal.a.net, 75000);
  assert.equal(bal.b.net, -25000);
  assert.equal(Object.values(bal).reduce((s, b) => s + b.net, 0), 0);
});

test('settleDebts: satu kreditur, tiga debitur', () => {
  const bal = C.computeBalances(people, [ex({})]);
  const t = C.settleDebts(bal);
  assert.equal(t.length, 3);
  assert.ok(t.every((x) => x.toId === 'a' && x.amount === 25000));
});

test('settleDebts menyederhanakan rantai utang melingkar', () => {
  // A nalangin buat B, B nalangin buat C, C nalangin buat A (jumlah sama) -> impas total
  const expenses = [
    ex({ id: '1', payerId: 'a', split: { mode: 'exact', shares: { b: 100000 } } }),
    ex({ id: '2', payerId: 'b', split: { mode: 'exact', shares: { c: 100000 } } }),
    ex({ id: '3', payerId: 'c', split: { mode: 'exact', shares: { a: 100000 } } }),
  ];
  const t = C.settleDebts(C.computeBalances(people, expenses));
  assert.deepEqual(t, []);
});

test('settleDebts: setelah semua transfer saldo nol (kasus acak deterministik)', () => {
  const expenses = [
    ex({ id: '1', amount: 1200000, payerId: 'a' }),
    ex({ id: '2', amount: 650000, payerId: 'b' }),
    ex({ id: '3', amount: 240000, payerId: 'c', split: { mode: 'weights', shares: { a: 1, b: 1, c: 2, d: 1 } } }),
    ex({ id: '4', amount: 180000, payerId: 'a', split: { mode: 'equal', shares: { a: 1, b: 1, d: 1 } } }),
    ex({ id: '5', amount: 99999, payerId: 'd' }),
  ];
  const bal = C.computeBalances(people, expenses);
  const t = C.settleDebts(bal);
  const net = Object.fromEntries(Object.values(bal).map((b) => [b.id, b.net]));
  for (const x of t) { net[x.fromId] += x.amount; net[x.toId] -= x.amount; }
  assert.deepEqual(net, { a: 0, b: 0, c: 0, d: 0 });
  assert.ok(t.length <= people.length - 1, 'transfer tidak lebih dari n-1');
});

test('summarizeCategories mengurutkan dari terbesar', () => {
  const cats = C.summarizeCategories([
    ex({ category: 'Makan', amount: 50000 }), ex({ category: 'Transport', amount: 90000 }),
    ex({ category: 'Makan', amount: 30000 }),
  ]);
  assert.deepEqual(cats[0], { category: 'Transport', total: 90000, count: 1 });
  assert.deepEqual(cats[1], { category: 'Makan', total: 80000, count: 2 });
});

test('filterExpenses: cari + kategori + pembayar', () => {
  const list = [ex({ id: '1', title: 'Hotel' }), ex({ id: '2', title: 'Bensin', payerId: 'b', category: 'Transport' })];
  assert.equal(C.filterExpenses(list, { query: 'hot' }).length, 1);
  assert.equal(C.filterExpenses(list, { category: 'Transport' })[0].id, '2');
  assert.equal(C.filterExpenses(list, { payerId: 'a' })[0].id, '1');
  assert.equal(C.filterExpenses(list, {}).length, 2);
});

test('expensesToCSV berisi header dan jatah peserta', () => {
  const csv = C.expensesToCSV([ex({ title: 'Makan, bareng' })], people);
  assert.ok(csv.startsWith('tanggal,judul,kategori,nominal,dibayar_oleh,peserta,mode_bagi'));
  assert.ok(csv.includes('"Makan, bareng"'));
  assert.ok(csv.includes('Andi:25000'));
});

test('settlementText siap tempel ke grup chat', () => {
  const text = C.settlementText('Trip', [{ fromId: 'b', toId: 'a', amount: 25000 }], people);
  assert.ok(text.includes('Budi → Andi: Rp25.000'));
  assert.ok(C.settlementText('Trip', [], people).includes('impas'));
});

test('insights menyebut kategori terbesar dan impas', () => {
  const bal = C.computeBalances(people, [ex({})]);
  const ins = C.insights(people, [ex({})], bal, C.settleDebts(bal));
  assert.ok(ins.some((s) => s.includes('Makan')));
  assert.deepEqual(C.insights(people, [], bal, []), []);
});

test('tautan berbagi: encode-decode roundtrip, termasuk nama unicode', () => {
  const group = {
    name: 'Trip Bali 🌴 — café',
    people: [{ id: 'a', name: 'Andi' }, { id: 'b', name: 'Budi Ñoño' }],
    expenses: [{ id: 'x', title: 'Hotel', amount: 500000, payerId: 'a',
      category: 'Penginapan', date: '2026-12-13',
      split: { mode: 'equal', shares: { a: 1, b: 1 } } }],
    doneSettlements: ['b>a>250000'],
  };
  const encoded = C.encodeShareLink(group);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/); // aman di URL, tanpa +/=
  const back = C.decodeShareLink(encoded);
  assert.equal(back.name, group.name);
  assert.deepEqual(back.people, group.people);
  assert.deepEqual(back.expenses, group.expenses);
  assert.deepEqual(back.doneSettlements, group.doneSettlements);
  // saldo dari grup hasil decode sama dengan aslinya
  assert.deepEqual(
    C.settleDebts(C.computeBalances(back.people, back.expenses)),
    [{ fromId: 'b', toId: 'a', amount: 250000 }]);
});

test('tautan berbagi: string rusak / bukan grup ditolak', () => {
  assert.throws(() => C.decodeShareLink(''), /kosong/);
  assert.throws(() => C.decodeShareLink('!!!bukan-base64!!!'), /rusak|bukan/);
  const notGroup = Buffer.from(JSON.stringify({ v: 2, people: [] })).toString('base64url');
  assert.throws(() => C.decodeShareLink(notGroup), /bukan grup/);
  const badExpense = Buffer.from(JSON.stringify({ v: 1, name: 'X',
    people: [{ id: 'a', name: 'Andi' }],
    expenses: [{ id: 'x', title: 'Hotel', amount: -5, payerId: 'a',
      split: { mode: 'equal', shares: { a: 1 } } }] })).toString('base64url');
  assert.throws(() => C.decodeShareLink(badExpense), /tidak valid/);
  assert.throws(() => C.encodeShareLink(null), /tidak valid/);
});
