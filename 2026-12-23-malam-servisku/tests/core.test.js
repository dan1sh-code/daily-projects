'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const TODAY = '2026-12-23';
const fuel = (date, odometer, liters, pricePerLiter = 10000, fullTank = true) =>
  ({ id: date + odometer, date, odometer, liters, pricePerLiter, fullTank, station: '', note: '' });

test('parseDate menolak tanggal mustahil, addMonths menjepit akhir bulan', () => {
  assert.equal(C.parseDate('2026-02-30'), null);
  assert.equal(C.parseDate('23-12-2026'), null);
  assert.equal(C.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(C.addMonths('2024-01-31', 1), '2024-02-29'); // leap year
  assert.equal(C.daysBetween('2026-12-01', '2026-12-23'), 22);
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
});

test('formatRupiah & formatKm memakai pemisah ribuan Indonesia', () => {
  assert.equal(C.formatRupiah(1315000), 'Rp1.315.000');
  assert.equal(C.formatRupiah(85000), 'Rp85.000');
  assert.equal(C.formatKm(50731), '50.731 km');
});

test('full-to-full: interval hanya diapit dua pengisian penuh', () => {
  const logs = [
    fuel('2026-01-01', 10000, 5),
    fuel('2026-01-10', 10360, 9),          // 360 km / 9 L = 40 km/L
    fuel('2026-01-20', 10720, 9),
  ];
  const iv = C.fuelIntervals(logs);
  assert.equal(iv.length, 2);
  assert.equal(iv[0].kmPerLiter, 40);
  assert.equal(iv[0].litersPer100Km, 2.5);
  assert.equal(iv[0].costPerKm, 250);
});

test('pengisian sebagian diakumulasi ke interval berikutnya', () => {
  const logs = [
    fuel('2026-01-01', 10000, 5, 10000, true),
    fuel('2026-01-05', 10160, 2, 10000, false),  // partial
    fuel('2026-01-10', 10400, 8, 10000, true),   // closes: 400 km / (2+8) L = 40
  ];
  const iv = C.fuelIntervals(logs);
  assert.equal(iv.length, 1);
  assert.equal(iv[0].liters, 10);
  assert.equal(iv[0].kmPerLiter, 40);
  assert.equal(iv[0].fills, 2);
});

test('pengisian sebelum penuh pertama tidak membentuk interval', () => {
  const logs = [fuel('2026-01-01', 10000, 3, 10000, false), fuel('2026-01-05', 10100, 4)];
  assert.equal(C.fuelIntervals(logs).length, 0);
  assert.equal(C.fuelStats(logs).avgKmPerLiter, null);
});

test('rata-rata km/L tertimbang jarak, bukan rata-rata rasio', () => {
  const logs = [
    fuel('2026-01-01', 0, 5),
    fuel('2026-01-02', 100, 5),    // 20 km/L over 100 km
    fuel('2026-01-12', 1000, 18),  // 50 km/L over 900 km
  ];
  const s = C.fuelStats(logs);
  assert.equal(s.avgKmPerLiter, 43.48); // 1000/23, bukan (20+50)/2=35
  assert.equal(s.bestKmPerLiter, 50);
  assert.equal(s.worstKmPerLiter, 20);
});

test('anomali konsumsi terdeteksi terhadap median', () => {
  const s = C.seedState(TODAY);
  const f = C.fuelStats(s.fuelLogs);
  assert.equal(f.anomalies.length, 1);
  assert.ok(f.anomalies[0].deviationPct < -15);
  assert.ok(f.avgKmPerLiter > 38 && f.avgKmPerLiter < 41);
});

test('usageRate: regresi odometer terhadap waktu', () => {
  const readings = [
    { date: '2026-01-01', odometer: 10000 },
    { date: '2026-01-31', odometer: 11020 }, // 1020 km / 30 hari = 34
    { date: '2026-03-02', odometer: 12040 },
  ];
  const u = C.usageRate(readings);
  assert.equal(u.kmPerDay, 34);
  assert.equal(u.r2, 1);
  assert.equal(u.kmPerMonth, 1035);
});

test('usageRate membuang odometer yang mundur jauh (salah ketik)', () => {
  const u = C.usageRate([
    { date: '2026-01-01', odometer: 10000 },
    { date: '2026-01-15', odometer: 5000 },   // typo: mundur 5000
    { date: '2026-01-31', odometer: 11020 },
  ]);
  assert.equal(u.dropped, 1);
  assert.equal(u.kmPerDay, 34);
});

test('usageRate data kurang mengembalikan null, bukan NaN', () => {
  assert.equal(C.usageRate([]).kmPerDay, null);
  assert.equal(C.usageRate([{ date: TODAY, odometer: 1 }]).kmPerDay, null);
  assert.equal(C.predictDateForOdometer(100, 200, null, TODAY), null);
});

test('jatuh tempo: pemicu jarak menang bila lebih dulu', () => {
  const item = { id: 'x', name: 'Oli', category: 'Mesin', intervalKm: 3000, intervalMonths: 12, lastDate: '2026-11-01', lastOdometer: 47000, estCost: 85000 };
  const st = C.maintenanceStatus(item, { currentOdometer: 49500, today: TODAY, kmPerDay: 50 });
  assert.equal(st.dueOdometer, 50000);
  assert.equal(st.kmLeft, 500);
  assert.equal(st.dueDateByKm, '2027-01-02'); // 500 km / 50 = 10 hari
  assert.equal(st.basis, 'jarak');
  assert.equal(st.status, 'segera');
});

test('jatuh tempo: pemicu waktu menang untuk kendaraan jarang dipakai', () => {
  const item = { id: 'x', name: 'Aki', category: 'Kelistrikan', intervalKm: 20000, intervalMonths: 24, lastDate: '2025-01-15', lastOdometer: 30000, estCost: 280000 };
  const st = C.maintenanceStatus(item, { currentOdometer: 34000, today: TODAY, kmPerDay: 10 });
  assert.equal(st.dueDateByTime, '2027-01-15');
  assert.equal(st.basis, 'waktu');
  assert.equal(st.daysLeft, 23);
  assert.equal(st.status, 'segera');
});

test('status lewat bila salah satu pemicu terlewati', () => {
  const byKm = { id: 'a', name: 'Busi', intervalKm: 10000, intervalMonths: 0, lastDate: '2026-01-01', lastOdometer: 40000, estCost: 1 };
  assert.equal(C.maintenanceStatus(byKm, { currentOdometer: 50500, today: TODAY, kmPerDay: 34 }).status, 'lewat');
  const byTime = { id: 'b', name: 'Pajak', intervalKm: 0, intervalMonths: 12, lastDate: '2025-12-01', lastOdometer: 40000, estCost: 1 };
  const st = C.maintenanceStatus(byTime, { currentOdometer: 45000, today: TODAY, kmPerDay: 34 });
  assert.equal(st.status, 'lewat');
  assert.equal(st.daysLeft, -22);
  assert.equal(st.dueOdometer, null);
});

test('tanpa laju pemakaian, item km-saja tidak mengarang tanggal', () => {
  const item = { id: 'x', name: 'Oli', intervalKm: 3000, intervalMonths: 0, lastDate: '2026-12-01', lastOdometer: 49000, estCost: 1 };
  const st = C.maintenanceStatus(item, { currentOdometer: 50000, today: TODAY, kmPerDay: null });
  assert.equal(st.dueDate, null);
  assert.equal(st.kmLeft, 2000);
  assert.equal(st.status, 'aman'); // 1000/3000 km = 33% interval terpakai
});

test('papan perawatan terurut lewat > segera > pantau > aman', () => {
  const s = C.seedState(TODAY);
  const u = C.usageRate(C.collectReadings(s));
  const board = C.maintenanceBoard(s.items, { currentOdometer: s.vehicle.currentOdometer, today: TODAY, kmPerDay: u.kmPerDay });
  assert.equal(board.rows[0].status, 'lewat');
  assert.equal(board.overdue, 1);
  assert.ok(board.soon >= 2);
  const order = { lewat: 0, segera: 1, pantau: 2, aman: 3 };
  for (let i = 1; i < board.rows.length; i++) assert.ok(order[board.rows[i].status] >= order[board.rows[i - 1].status]);
});

test('ramalan mensimulasikan siklus berulang dalam horizon', () => {
  const items = [{ id: 'oli', name: 'Oli', intervalKm: 3000, intervalMonths: 0, lastDate: TODAY, lastOdometer: 50000, estCost: 100000 }];
  const fc = C.forecastMaintenance(items, { currentOdometer: 50000, today: TODAY, kmPerDay: 50 }, 180);
  // tiap 3000 km @50 km/hari = 60 hari -> jatuh tempo hari ke 60, 120, 180
  assert.equal(fc.events.length, 3);
  assert.equal(fc.totalCost, 300000);
  assert.deepEqual(fc.events.map(e => e.date), ['2027-02-21', '2027-04-22', '2027-06-21']);
});

test('ramalan: yang lewat jadwal dihitung sekali hari ini, bukan menumpuk', () => {
  const items = [{ id: 'busi', name: 'Busi', intervalKm: 10000, intervalMonths: 12, lastDate: '2025-01-01', lastOdometer: 30000, estCost: 45000 }];
  const fc = C.forecastMaintenance(items, { currentOdometer: 45000, today: TODAY, kmPerDay: 34 }, 90);
  assert.equal(fc.events[0].date, TODAY);
  assert.equal(fc.events[0].overdue, true);
  assert.equal(fc.events.filter(e => e.date === TODAY).length, 1);
});

test('biaya: total, per km, per bulan, per kategori', () => {
  const logs = [fuel('2026-01-05', 10000, 10, 10000), fuel('2026-02-05', 10400, 10, 11000)];
  const services = [{ id: 's', date: '2026-01-20', odometer: 10200, title: 'Oli', category: 'Mesin', cost: 90000, note: '' }];
  const c = C.costStats(logs, services, 1000);
  assert.equal(c.fuelCost, 210000);
  assert.equal(c.serviceCost, 90000);
  assert.equal(c.totalCost, 300000);
  assert.equal(c.costPerKm, 300);
  assert.equal(c.byMonth.length, 2);
  assert.equal(c.byMonth[0].total, 190000);
  assert.equal(c.byCategory[0].category, 'Mesin');
});

test('completeMaintenance memulai siklus baru + membuat riwayat', () => {
  const item = { id: 'oli', name: 'Ganti oli mesin', category: 'Mesin', intervalKm: 3000, intervalMonths: 4, lastDate: '2026-09-01', lastOdometer: 47000, estCost: 85000 };
  const { item: updated, record } = C.completeMaintenance(item, TODAY, 50731, 92000);
  assert.equal(updated.lastDate, TODAY);
  assert.equal(updated.lastOdometer, 50731);
  assert.equal(record.cost, 92000);
  assert.equal(record.itemId, 'oli');
  const st = C.maintenanceStatus(updated, { currentOdometer: 50731, today: TODAY, kmPerDay: 34 });
  assert.equal(st.status, 'aman');
  assert.equal(st.usedPct, 0);
});

test('validasi menolak data tidak masuk akal', () => {
  assert.ok(C.validateFuel({ date: 'x', odometer: -1, liters: 0, pricePerLiter: 0 }).length >= 3);
  assert.ok(C.validateItem({ name: '', intervalKm: 0, intervalMonths: 0, lastDate: TODAY, lastOdometer: 0, estCost: 0 }).length >= 2);
  assert.equal(C.validateItem({ name: 'Pajak', intervalKm: 0, intervalMonths: 12, lastDate: TODAY, lastOdometer: 0, estCost: 1 }).length, 0);
});

test('normalizeState menyaring baris rusak dan menjaga yang valid', () => {
  const s = C.normalizeState({
    vehicle: { name: 'Motor', tankCapacity: 5.5, currentOdometer: 50000, odometerDate: TODAY },
    fuelLogs: [fuel(TODAY, 50000, 4), { date: 'rusak', odometer: 'x', liters: -1, pricePerLiter: 0 }],
    services: [{ id: 'a', date: TODAY, odometer: 50000, title: 'Oli', category: 'Mesin', cost: 90000 }],
    items: [{ id: 'i', name: 'Oli', intervalKm: 3000, intervalMonths: 4, lastDate: TODAY, lastOdometer: 50000, estCost: 85000 },
            { name: '', intervalKm: 0, intervalMonths: 0, lastDate: 'x', lastOdometer: -1 }],
  });
  assert.equal(s.fuelLogs.length, 1);
  assert.equal(s.services.length, 1);
  assert.equal(s.items.length, 1);
  assert.throws(() => C.normalizeState(null));
  assert.throws(() => C.normalizeState('teks'));
});

test('CSV meng-escape koma dan tanda kutip', () => {
  const csv = C.serviceCsv([{ date: TODAY, odometer: 50000, title: 'Servis "besar", sekalian', category: 'Mesin', cost: 500000, note: '' }]);
  assert.ok(csv.startsWith('tanggal,odometer_km,judul'));
  assert.ok(csv.includes('"Servis ""besar"", sekalian"'));
  const fcsv = C.fuelCsv([fuel(TODAY, 50000, 4.5, 10300)]);
  assert.ok(fcsv.includes('46350')); // 4.5 * 10300
});

test('skor kesehatan menurun karena lewat jadwal & anomali', () => {
  const s = C.seedState(TODAY);
  const u = C.usageRate(C.collectReadings(s));
  const board = C.maintenanceBoard(s.items, { currentOdometer: s.vehicle.currentOdometer, today: TODAY, kmPerDay: u.kmPerDay });
  const h = C.healthScore(board, C.fuelStats(s.fuelLogs), u);
  assert.ok(h.score < 85 && h.score >= 40);
  assert.ok(h.notes.length >= 2);
  const clean = C.healthScore({ overdue: 0, soon: 0 }, { anomalies: [], trendPerInterval: 0 }, { kmPerDay: 30 });
  assert.equal(clean.score, 100);
});

test('data contoh konsisten: odometer monoton, liter muat di tangki, insight muncul', () => {
  const s = C.seedState(TODAY);
  assert.ok(s.fuelLogs.every(e => e.liters <= s.vehicle.tankCapacity));
  const u = C.usageRate(C.collectReadings(s));
  assert.equal(u.dropped, 0);
  assert.ok(u.kmPerDay > 30 && u.kmPerDay < 38);
  const ins = C.insights(s, { currentOdometer: s.vehicle.currentOdometer, today: TODAY, kmPerDay: u.kmPerDay });
  assert.ok(ins.some(i => i.level === 'danger'));
  assert.ok(ins.some(i => i.text.includes('km/L')));
  assert.ok(ins.some(i => i.text.includes('Ramalan 6 bulan')));
});
