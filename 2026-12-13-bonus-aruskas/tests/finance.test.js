'use strict';
/** Unit test logika inti ArusKas — jalankan: node --test */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../assets/finance.js');

const SAMPLE = [
  { date: '2026-12-01', description: 'Gaji Desember', category: 'Gaji', type: 'masuk', amount: 6000000 },
  { date: '2026-12-02', description: 'Kopi', category: 'Makanan', type: 'keluar', amount: 25000 },
  { date: '2026-12-02', description: 'Bensin', category: 'Transportasi', type: 'keluar', amount: 50000 },
  { date: '2026-12-05', description: 'Makan siang', category: 'Makanan', type: 'keluar', amount: 75000 },
  { date: '2026-11-10', description: 'Belanja bulanan', category: 'Belanja', type: 'keluar', amount: 400000 },
  { date: '2026-11-01', description: 'Gaji November', category: 'Gaji', type: 'masuk', amount: 6000000 }
];

test('formatRupiah memformat ribuan, nol, dan negatif', () => {
  assert.equal(F.formatRupiah(1250000), 'Rp1.250.000');
  assert.equal(F.formatRupiah(0), 'Rp0');
  assert.equal(F.formatRupiah(-50000), '-Rp50.000');
  assert.equal(F.formatRupiah(999), 'Rp999');
});

test('parseAmount menerima format Indonesia dan polos', () => {
  assert.equal(F.parseAmount('Rp1.250.000'), 1250000);
  assert.equal(F.parseAmount('75.000'), 75000);
  assert.equal(F.parseAmount('1250000'), 1250000);
  assert.ok(Number.isNaN(F.parseAmount('abc')));
  assert.ok(Number.isNaN(F.parseAmount('')));
});

test('validateTransaction menolak data tidak valid', () => {
  assert.deepEqual(
    F.validateTransaction({ date: '2026-12-01', description: 'Kopi', category: 'Makanan', type: 'keluar', amount: 20000 }),
    []
  );
  const bad = F.validateTransaction({ date: '2026-02-30', description: '', category: '', type: 'transfer', amount: -5 });
  assert.equal(bad.length, 5);
});

test('parseCSV membaca header Indonesia dan melaporkan baris gagal', () => {
  const csv = [
    'tanggal,keterangan,kategori,tipe,nominal',
    '2026-12-01,Gaji,Gaji,masuk,6000000',
    '2026-12-02,"Makan, siang",Makanan,keluar,Rp75.000',
    'bukan-tanggal,Rusak,Makanan,keluar,10000',
    '2026-12-03,Tanpa nominal,Makanan,keluar,'
  ].join('\n');
  const { transactions, errors } = F.parseCSV(csv);
  assert.equal(transactions.length, 2);
  assert.equal(transactions[1].description, 'Makan, siang');
  assert.equal(transactions[1].amount, 75000);
  assert.equal(errors.length, 2);
  assert.equal(errors[0].line, 4);
  assert.equal(errors[1].line, 5);
});

test('parseCSV menerima header Inggris dan alias tipe', () => {
  const csv = 'date,description,category,type,amount\n2026-12-01,Salary,Gaji,income,5000000\n2026-12-02,Coffee,Makanan,expense,30000';
  const { transactions, errors } = F.parseCSV(csv);
  assert.equal(errors.length, 0);
  assert.deepEqual(transactions.map(t => t.type), ['masuk', 'keluar']);
});

test('parseCSV file kosong menghasilkan error, bukan crash', () => {
  const { transactions, errors } = F.parseCSV('');
  assert.equal(transactions.length, 0);
  assert.equal(errors.length, 1);
});

test('toCSV lalu parseCSV adalah round-trip', () => {
  const csv = F.toCSV(SAMPLE);
  const { transactions, errors } = F.parseCSV(csv);
  assert.equal(errors.length, 0);
  assert.equal(transactions.length, SAMPLE.length);
  assert.equal(transactions[0].amount, 6000000);
  assert.equal(transactions[1].description, 'Kopi');
});

test('summarize menghitung total, saldo, dan rata-rata harian per bulan', () => {
  const s = F.summarize(SAMPLE, '2026-12');
  assert.equal(s.income, 6000000);
  assert.equal(s.expense, 150000);
  assert.equal(s.balance, 5850000);
  assert.equal(s.count, 4);
  assert.equal(s.avgDailyExpense, Math.round(150000 / 31));
  assert.ok(s.savingsRate > 0.97);
});

test('summarize bulan kosong tidak membagi dengan nol', () => {
  const s = F.summarize(SAMPLE, '2027-01');
  assert.deepEqual([s.income, s.expense, s.balance, s.count], [0, 0, 0, 0]);
  assert.equal(s.savingsRate, 0);
});

test('groupByCategory mengurutkan terbesar dan menghitung share', () => {
  const groups = F.groupByCategory(SAMPLE.filter(t => t.date.startsWith('2026-12')), 'keluar');
  assert.equal(groups[0].category, 'Makanan');
  assert.equal(groups[0].total, 100000);
  assert.equal(groups[0].count, 2);
  assert.ok(Math.abs(groups[0].share - 2 / 3) < 1e-9);
  assert.equal(groups[1].category, 'Transportasi');
});

test('dailySeries mencakup semua hari dan saldo kumulatif benar', () => {
  const series = F.dailySeries(SAMPLE, '2026-12');
  assert.equal(series.length, 31);
  assert.equal(series[0].income, 6000000);
  assert.equal(series[1].expense, 75000);
  assert.equal(series[3].net, 0);               // 4 Des: tidak ada transaksi
  assert.equal(series[30].cumulative, 5850000); // = saldo akhir bulan
});

test('budgetStatus menandai lewat anggaran dan mendekati batas', () => {
  const status = F.budgetStatus(SAMPLE, { Makanan: 80000, Transportasi: 60000, Hiburan: 100000 }, '2026-12');
  const makanan = status.find(s => s.category === 'Makanan');
  const transport = status.find(s => s.category === 'Transportasi');
  const hiburan = status.find(s => s.category === 'Hiburan');
  assert.equal(makanan.over, true);            // 100rb > 80rb
  assert.equal(makanan.remaining, -20000);
  assert.equal(transport.over, false);
  assert.equal(transport.nearLimit, true);     // 50rb/60rb = 83%
  assert.equal(hiburan.spent, 0);
  assert.equal(status[0].category, 'Makanan'); // ratio tertinggi di depan
});

test('insights: kategori terbesar, tren vs bulan lalu, hari terboros', () => {
  const ins = F.insights(SAMPLE, '2026-12');
  assert.equal(ins.topCategory, 'Makanan');
  assert.equal(ins.expense, 150000);
  assert.equal(ins.previousExpense, 400000);
  assert.equal(ins.trendDirection, 'turun');
  assert.ok(Math.abs(ins.trendPct - -0.625) < 1e-9);
  assert.deepEqual(ins.biggestDay, { date: '2026-12-02', amount: 75000 });
});

test('insights bulan pertama tanpa pembanding tidak error', () => {
  const ins = F.insights(SAMPLE, '2026-11');
  assert.equal(ins.trendPct, null);
  assert.equal(ins.trendDirection, 'baru');
  assert.equal(ins.topCategory, 'Belanja');
});

test('previousMonth dan daysInMonth menangani pergantian tahun', () => {
  assert.equal(F.previousMonth('2026-01'), '2025-12');
  assert.equal(F.previousMonth('2026-12'), '2026-11');
  assert.equal(F.daysInMonth('2026-02'), 28);
  assert.equal(F.daysInMonth('2024-02'), 29); // tahun kabisat
});

test('monthlySeries: 6 bulan urut lama->baru, bulan kosong tetap muncul', () => {
  const series = F.monthlySeries(SAMPLE, '2026-12', 6);
  assert.deepEqual(series.map((m) => m.month),
    ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(series[0].income, 0);
  assert.equal(series[0].count, 0);
  assert.equal(series[4].balance, 6000000 - 400000); // November
  assert.equal(series[5].income, 6000000);            // Desember
  assert.equal(series[5].expense, 150000);
  // lintas tahun
  assert.deepEqual(F.monthlySeries([], '2027-02', 3).map((m) => m.month),
    ['2026-12', '2027-01', '2027-02']);
});

test('savingsGoalProjection: berjalan, tercapai, macet, tanpa target', () => {
  const run = F.savingsGoalProjection(5000000, 20000000, 2500000, '2026-12');
  assert.equal(run.status, 'berjalan');
  assert.equal(run.remaining, 15000000);
  assert.equal(run.monthsLeft, 6);
  assert.equal(run.etaMonth, '2027-06');
  assert.equal(run.progress, 0.25);
  // pembulatan ke atas: sisa tidak habis dibagi surplus
  assert.equal(F.savingsGoalProjection(0, 10000000, 3000000, '2026-12').monthsLeft, 4);
  assert.equal(F.savingsGoalProjection(20000000, 20000000, 0, '2026-12').status, 'tercapai');
  assert.equal(F.savingsGoalProjection(0, 20000000, 0, '2026-12').status, 'macet');
  assert.equal(F.savingsGoalProjection(0, 20000000, -500000, '2026-12').status, 'macet');
  assert.equal(F.savingsGoalProjection(0, 0, 1000000, '2026-12').status, 'tanpa-target');
});

test('averageMonthlySurplus: hanya bulan berdata yang dirata-rata', () => {
  // Nov surplus 5,6jt; Des surplus 5,85jt; 4 bulan kosong tidak ikut
  assert.equal(F.averageMonthlySurplus(SAMPLE, '2026-12', 6),
    Math.round((5600000 + 5850000) / 2));
  assert.equal(F.averageMonthlySurplus([], '2026-12', 6), 0);
});
