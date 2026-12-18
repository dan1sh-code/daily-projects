const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const product = (over = {}) => C.normalizeProduct({
  sku: 'BRS-5KG', name: 'Beras 5kg', category: 'Sembako', unit: 'sak',
  sellPrice: 68000, reorderPoint: 10, leadTimeDays: 2,
  layers: [{ qty: 10, cost: 59000, date: '2026-12-01' }, { qty: 10, cost: 61000, date: '2026-12-10' }],
  ...over,
});

test('stok & valuasi diturunkan dari lapisan FIFO', () => {
  const p = product();
  assert.equal(C.stockOf(p), 20);
  assert.equal(C.valuationOf(p), 10 * 59000 + 10 * 61000);
  assert.equal(C.avgCostOf(p), 60000);
  assert.equal(C.retailValueOf(p), 20 * 68000);
});

test('barang keluar mengonsumsi lapisan tertua dulu (HPP FIFO)', () => {
  const { product: p, tx } = C.applyTransaction(product(), { type: 'out', qty: 12, date: '2026-12-15' });
  assert.equal(tx.cogs, 10 * 59000 + 2 * 61000);
  assert.equal(C.stockOf(p), 8);
  assert.deepEqual(p.layers, [{ qty: 8, cost: 61000, date: '2026-12-10' }]);
});

test('barang keluar melebihi stok ditolak', () => {
  assert.throws(() => C.applyTransaction(product(), { type: 'out', qty: 21 }), /Stok tidak cukup/);
  assert.throws(() => C.applyTransaction(product(), { type: 'out', qty: 0 }), /lebih dari 0/);
  assert.throws(() => C.applyTransaction(product(), { type: 'in', qty: -3 }), /lebih dari 0/);
});

test('barang masuk menambah lapisan berbiaya baru, produk asal tidak berubah', () => {
  const before = product();
  const { product: p, tx } = C.applyTransaction(before, { type: 'in', qty: 5, cost: 62000, date: '2026-12-16' });
  assert.equal(C.stockOf(p), 25);
  assert.equal(p.layers.length, 3);
  assert.equal(tx.cogs, 0);
  assert.equal(C.stockOf(before), 20);
});

test('opname: naik menambah lapisan, turun mengonsumsi FIFO', () => {
  const up = C.applyTransaction(product(), { type: 'adjust', qty: 24, cost: 60000 });
  assert.equal(C.stockOf(up.product), 24);
  assert.equal(up.tx.delta, 4);
  const down = C.applyTransaction(product(), { type: 'adjust', qty: 15 });
  assert.equal(C.stockOf(down.product), 15);
  assert.equal(down.tx.delta, -5);
  assert.equal(down.tx.cogs, 5 * 59000);
  assert.throws(() => C.applyTransaction(product(), { type: 'adjust', qty: -1 }), /negatif/);
});

test('validasi produk: nama/SKU wajib, SKU duplikat ditolak', () => {
  assert.ok(C.validateProduct(product({ name: '' })).length);
  assert.ok(C.validateProduct(product({ sku: '' })).length);
  const existing = [product({ id: 'lain' })];
  assert.ok(C.validateProduct(product({ id: 'baru' }), existing).some((e) => e.includes('duplikat') || e.includes('sudah dipakai')));
  const self = product();
  assert.deepEqual(C.validateProduct(self, [self]), []);
});

test('status stok: habis / menipis / aman dari titik pesan', () => {
  assert.equal(C.stockStatus(product({ layers: [] })), 'habis');
  assert.equal(C.stockStatus(product({ layers: [{ qty: 10, cost: 1 }] })), 'menipis');
  assert.equal(C.stockStatus(product()), 'aman');
});

test('rata-rata keluar harian & hari kecukupan stok', () => {
  const now = Date.parse('2026-12-18T00:00:00Z');
  const txs = [
    { productId: 'x', type: 'out', qty: 60, date: '2026-12-10' },
    { productId: 'x', type: 'out', qty: 999, date: '2026-10-01' }, // di luar jendela
    { productId: 'y', type: 'out', qty: 50, date: '2026-12-10' },
  ];
  assert.equal(C.avgDailyOut('x', txs, { windowDays: 30, now }), 2);
  const p = product({ id: 'x' }); // stok 20
  assert.equal(C.daysOfCover(p, txs, { windowDays: 30, now }), 10);
  assert.equal(C.daysOfCover(product({ id: 'z' }), txs, { now }), null);
});

test('rekomendasi reorder & EOQ masuk akal', () => {
  const now = Date.parse('2026-12-18T00:00:00Z');
  const p = product({ id: 'x', layers: [{ qty: 5, cost: 60000 }] });
  const txs = [{ productId: 'x', type: 'out', qty: 60, date: '2026-12-10' }]; // 2/hari
  const advice = C.reorderAdvice(p, txs, { now });
  assert.equal(advice.needsReorder, true);
  // kebutuhan = 2*(2+7)+10 = 28, stok 5 -> saran 23
  assert.equal(advice.suggestedQty, 23);
  assert.equal(advice.estCost, 23 * 60000);
  assert.ok(advice.eoq > 0);
  const plenty = C.reorderAdvice(product({ id: 'x' }), [], { now });
  assert.equal(plenty.suggestedQty, 0);
  assert.equal(plenty.eoq, null);
});

test('klasifikasi ABC mengikuti Pareto nilai pemakaian', () => {
  const mk = (id, price) => product({ id, sku: id, sellPrice: price });
  const products = [mk('a', 1000), mk('b', 1000), mk('c', 1000), mk('d', 1000)];
  const txs = [
    { productId: 'a', type: 'out', qty: 70 }, // 70%
    { productId: 'b', type: 'out', qty: 20 }, // kumulatif 90%
    { productId: 'c', type: 'out', qty: 7 },
    { productId: 'd', type: 'out', qty: 3 },
  ];
  const abc = C.classifyABC(products, txs);
  assert.equal(abc.get('a').class, 'A');
  assert.equal(abc.get('b').class, 'B');
  assert.equal(abc.get('c').class, 'C');
  assert.equal(abc.get('d').class, 'C');
  // tanpa penjualan sama sekali -> semua C
  assert.equal(C.classifyABC(products, []).get('a').class, 'C');
});

test('ringkasan: nilai, stok mati, laba kotor', () => {
  const now = Date.parse('2026-12-18T00:00:00Z');
  const fresh = product({ id: 'fresh' });
  const dead = product({ id: 'dead', sku: 'DEAD', layers: [{ qty: 4, cost: 10000 }] });
  const txs = [{ productId: 'fresh', type: 'out', qty: 2, cogs: 118000, date: '2026-12-17' }];
  const s = C.summarize([fresh, dead], txs, { now });
  assert.equal(s.productCount, 2);
  assert.equal(s.deadStockCount, 1);
  assert.equal(s.deadStockValue, 40000);
  assert.equal(s.grossProfitEst, 2 * 68000 - 118000);
  assert.equal(s.inventoryValue, C.valuationOf(fresh) + 40000);
});

test('nilai per kategori terurut menurun', () => {
  const rows = C.valueByCategory([
    product({ category: 'Sembako' }),
    product({ category: 'Minuman', sku: 'X', layers: [{ qty: 2, cost: 1000 }] }),
  ]);
  assert.equal(rows[0].category, 'Sembako');
  assert.equal(rows[1].value, 2000);
});

test('insight memperingatkan stok habis & margin tipis', () => {
  const empty = product({ id: 'e', name: 'Gula', layers: [] });
  const thin = product({ id: 't', name: 'Minyak', sellPrice: 60500 }); // margin <1%
  const insights = C.buildInsights([empty, thin], []);
  assert.ok(insights.some((i) => i.level === 'danger' && i.text.includes('Gula')));
  assert.ok(insights.some((i) => i.text.includes('Margin Minyak')));
  const ok = C.buildInsights([product()], [
    { productId: product().id, type: 'out', qty: 1, date: new Date().toISOString().slice(0, 10) },
  ]);
  assert.ok(ok.length >= 1);
});

test('query: cari, filter status/kategori, urut nilai', () => {
  const products = [
    product({ id: '1', name: 'Beras', sku: 'BRS' }),
    product({ id: '2', name: 'Kopi', sku: 'KPI', category: 'Minuman', layers: [] }),
  ];
  assert.equal(C.queryProducts(products, { search: 'kop' }).length, 1);
  assert.equal(C.queryProducts(products, { status: 'habis' })[0].product.id, '2');
  assert.equal(C.queryProducts(products, { category: 'Sembako' }).length, 1);
  assert.equal(C.queryProducts(products, { sort: 'valueDesc' })[0].product.id, '1');
  assert.equal(C.queryProducts(products, { search: 'tidak-ada' }).length, 0);
});

test('CSV ekspor-impor roundtrip, baris rusak & duplikat dilaporkan', () => {
  const csv = C.productsToCsv([product({ name: 'Beras, Premium' })]);
  const back = C.importProductsCsv(csv, []);
  assert.equal(back.errors.length, 0);
  assert.equal(back.products[0].name, 'Beras, Premium');
  assert.equal(C.stockOf(back.products[0]), 20);

  const messy = [
    'sku,name,category,unit,sellPrice,reorderPoint,leadTimeDays,stock,avgCost',
    'A-1,Produk A,Umum,pcs,1000,2,3,5,800',
    'A-1,Duplikat,Umum,pcs,1000,2,3,5,800',
    ',Tanpa SKU,Umum,pcs,1000,2,3,5,800',
    'B-2,Produk B,Umum,pcs,-500,-1,,3,-100',
  ].join('\n');
  const res = C.importProductsCsv(messy, []);
  assert.equal(res.products.length, 2);
  assert.equal(res.errors.length, 2);
  const b = res.products.find((p) => p.sku === 'B-2');
  assert.equal(b.sellPrice, 0); // negatif dijepit
  assert.equal(b.leadTimeDays, 3); // kosong -> default
  assert.deepEqual(C.importProductsCsv('foo,bar\n1,2', []).products, []);
});

test('sanitizeState membuang data rusak dari storage/impor', () => {
  const state = C.sanitizeState({
    products: [product({ id: 'ok' }), { name: '', sku: '' }, null, 'sampah'],
    transactions: [
      { productId: 'ok', type: 'out', qty: 2, cogs: 100, date: '2026-12-01' },
      { productId: 'hantu', type: 'out', qty: 2 },
      { productId: 'ok', type: 'terbang', qty: 2 },
    ],
  });
  assert.equal(state.products.length, 1);
  assert.equal(state.transactions.length, 1);
  assert.deepEqual(C.sanitizeState(null), { products: [], transactions: [] });
});

test('formatRupiah & data contoh konsisten', () => {
  assert.equal(C.formatRupiah(1500000), 'Rp1.500.000');
  assert.equal(C.formatRupiah(-2500), '-Rp2.500');
  const sample = C.sampleState(new Date('2026-12-18T00:00:00Z'));
  assert.equal(sample.products.length, 10);
  assert.ok(sample.transactions.length > 50);
  for (const p of sample.products) assert.ok(C.stockOf(p) >= 0);
  const s = C.summarize(sample.products, sample.transactions, { now: Date.parse('2026-12-18T00:00:00Z') });
  assert.ok(s.inventoryValue > 0);
  assert.ok(s.grossProfitEst > 0);
});
