'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const S = { planId: 'r1-1300', va: 1300, rate: 1000, ppjPercent: 0, adminFee: 0, daysInMonth: 30, budget: 0 };
const alat = (patch) => C.normalizeAppliance(Object.assign({
  id: 'x', name: 'Alat', category: 'Lainnya', qty: 1, watt: 100, standbyWatt: 0,
  hoursPerDay: 10, daysPerWeek: 7, startHour: 19, priority: 'normal'
}, patch || {}));

test('dailyKwh: 100 W x 10 jam/hari setiap hari = 1 kWh/hari', () => {
  assert.equal(C.dailyKwh(alat()).total, 1);
});

test('dailyKwh: hari pakai dirata-ratakan seminggu', () => {
  // 700 W, 1 jam, 1 hari/minggu -> 0,7 kWh/minggu = 0,1 kWh/hari
  assert.ok(Math.abs(C.dailyKwh(alat({ watt: 700, hoursPerDay: 1, daysPerWeek: 1 })).total - 0.1) < 1e-9);
});

test('standby mengisi sisa jam seminggu', () => {
  // aktif 0 jam, standby 10 W terus -> 0,24 kWh/hari
  const d = C.dailyKwh(alat({ watt: 100, standbyWatt: 10, hoursPerDay: 0 }));
  assert.ok(Math.abs(d.standby - 0.24) < 1e-9);
  assert.equal(d.active, 0);
});

test('monthlyKwh memakai daysInMonth', () => {
  assert.equal(C.monthlyKwh(alat(), S).total, 30);
  assert.equal(C.monthlyKwh(alat(), { ...S, daysInMonth: 31 }).total, 31);
});

test('summarize: energi + PPJ + admin', () => {
  const sum = C.summarize([alat()], { ...S, ppjPercent: 10, adminFee: 2500 });
  assert.equal(sum.kwhMonth, 30);
  assert.equal(sum.energyCost, 30000);
  assert.equal(sum.ppjCost, 3000);
  assert.equal(sum.totalCost, 35500);
});

test('summarize: porsi per peralatan dan kategori berjumlah 100%', () => {
  const sum = C.summarize([
    alat({ id: 'a', name: 'A', category: 'Dapur', watt: 300 }),
    alat({ id: 'b', name: 'B', category: 'Hiburan', watt: 100 })
  ], S);
  const share = sum.rows.reduce((t, r) => t + r.sharePercent, 0);
  assert.ok(Math.abs(share - 100) < 1e-9);
  assert.equal(sum.categories[0].category, 'Dapur');
  assert.equal(sum.rows[0].appliance.name, 'A');
});

test('summarize kosong aman (nol, bukan NaN)', () => {
  const sum = C.summarize([], S);
  assert.equal(sum.totalCost, 0);
  assert.equal(sum.standbySharePercent, 0);
  assert.equal(sum.budgetUsedPercent, 0);
});

test('validateAppliance menolak nilai tidak masuk akal', () => {
  assert.ok(C.validateAppliance(alat({ name: ' ' })).length > 0);
  assert.ok(C.validateAppliance({ ...alat(), hoursPerDay: 25 }).length > 0); // raw, sebelum normalize men-clamp
  assert.ok(C.validateAppliance({ ...alat(), watt: 50, standbyWatt: 80 }).length > 0);
  assert.equal(C.validateAppliance(alat()).length, 0);
});

test('activeFraction menangani lewat tengah malam dan jam pecahan', () => {
  assert.equal(C.activeFraction(22, 4, 23), 1);   // 22.00-02.00
  assert.equal(C.activeFraction(22, 4, 1), 1);
  assert.equal(C.activeFraction(22, 4, 3), 0);
  assert.equal(C.activeFraction(19, 2.5, 21), 0.5);
  assert.equal(C.activeFraction(0, 24, 13), 1);
  assert.equal(C.activeFraction(19, 0, 19), 0);
});

test('hourlyProfile: aktif + standby per jam', () => {
  const p = C.hourlyProfile([alat({ watt: 200, standbyWatt: 5, hoursPerDay: 2, startHour: 19 })]);
  assert.equal(p[19], 200);
  assert.equal(p[20], 200);
  assert.equal(p[21], 5);
  assert.equal(p[3], 5);
});

test('peakAnalysis mendeteksi overload vs kapasitas VA', () => {
  const peak = C.peakAnalysis([alat({ watt: 2000, hoursPerDay: 3, startHour: 19 })], S);
  assert.equal(peak.peakWatt, 2000);
  assert.equal(peak.peakHour, 19);
  assert.equal(peak.capacityWatt, 1170); // 1300 VA x 0,9
  assert.equal(peak.status, 'overload');
  assert.ok(peak.headroomWatt < 0);
});

test('peakAnalysis aman untuk beban kecil', () => {
  const peak = C.peakAnalysis([alat({ watt: 100 })], S);
  assert.equal(peak.status, 'aman');
});

test('compareScenario: ganti watt lebih kecil menghemat + payback', () => {
  const list = [alat({ id: 'ac', name: 'AC', watt: 1000, hoursPerDay: 10 })];
  const cmp = C.compareScenario(list, { ac: { watt: 500 } }, S, 1500000);
  // hemat 500 W x 10 jam x 30 hari = 150 kWh = Rp150.000 pada tarif Rp1.000
  assert.equal(cmp.savingKwhMonth, 150);
  assert.equal(cmp.savingMonth, 150000);
  assert.equal(cmp.paybackMonths, 10);
});

test('compareScenario tanpa investasi -> payback null', () => {
  const cmp = C.compareScenario([alat({ id: 'a' })], { a: { hoursPerDay: 5 } }, S, 0);
  assert.equal(cmp.paybackMonths, null);
  assert.ok(cmp.savingMonth > 0);
});

test('budgetPlan sudah di bawah anggaran: tanpa langkah', () => {
  const plan = C.budgetPlan([alat()], { ...S, budget: 1000000 });
  assert.equal(plan.reached, true);
  assert.equal(plan.steps.length, 0);
});

test('budgetPlan greedy mencapai anggaran dengan langkah terbesar dulu', () => {
  const list = [
    alat({ id: 'ac', name: 'AC', category: 'Pendingin', watt: 1000, hoursPerDay: 10, priority: 'fleksibel' }),
    alat({ id: 'tv', name: 'TV', category: 'Hiburan', watt: 100, hoursPerDay: 5, standbyWatt: 2, priority: 'fleksibel' })
  ];
  const start = C.summarize(list, S).totalCost; // ~315 rb
  const plan = C.budgetPlan(list, { ...S, budget: 200000 });
  assert.ok(start > 200000);
  assert.equal(plan.reached, true);
  assert.ok(plan.projected.totalCost <= 200000);
  assert.ok(plan.steps.length >= 1);
  assert.match(plan.steps[0].label, /AC/); // langkah pertama menyasar penyedot terbesar
});

test('budgetPlan tidak mengurangi jam peralatan penting', () => {
  const list = [alat({ id: 'kulkas', name: 'Kulkas', category: 'Dapur', watt: 500, hoursPerDay: 24, priority: 'penting' })];
  const plan = C.budgetPlan(list, { ...S, budget: 1000 });
  assert.ok(plan.steps.every((s) => s.kind !== 'hours25' && s.kind !== 'hours50'));
});

test('efficiencyScore memberi penalti standby besar', () => {
  const boros = C.efficiencyScore([alat({ watt: 100, standbyWatt: 40, hoursPerDay: 1 })], S);
  const hemat = C.efficiencyScore([
    alat({ id: 'a', watt: 100, hoursPerDay: 5 }),
    alat({ id: 'b', name: 'B', watt: 120, hoursPerDay: 4, startHour: 8 })
  ], S);
  assert.ok(boros.score < hemat.score);
  assert.ok(boros.score >= 0 && hemat.score <= 100);
});

test('insights menyebut penyedot terbesar dan status puncak', () => {
  const teks = C.insights([alat({ name: 'AC Kamar', watt: 900 })], { ...S, budget: 100000 }).join(' ');
  assert.match(teks, /AC Kamar/);
  assert.match(teks, /Beban puncak/);
});

test('formatRp dan formatKwh memakai pemisah Indonesia', () => {
  assert.equal(C.formatRp(1444700), 'Rp1.444.700');
  assert.equal(C.formatRp(-5000), '−Rp5.000');
  assert.equal(C.formatKwh(12.34), '12,3 kWh');
});

test('toCSV berisi header dan baris peralatan ter-escape', () => {
  const csv = C.toCSV([alat({ name: 'TV, besar' })], S);
  assert.match(csv, /^nama,kategori,/);
  assert.match(csv, /"TV, besar"/);
});

test('serialize -> parseImport roundtrip', () => {
  const list = C.sampleData();
  const back = C.parseImport(C.serialize(list, S));
  assert.equal(back.appliances.length, list.length);
  assert.equal(back.settings.rate, S.rate);
});

test('parseImport melewati baris invalid dan menolak JSON rusak', () => {
  const back = C.parseImport(JSON.stringify({ appliances: [alat(), { name: '' }] }));
  assert.equal(back.appliances.length, 1);
  assert.equal(back.skipped.length, 1);
  assert.throws(() => C.parseImport('bukan json'), /JSON/);
  assert.throws(() => C.parseImport('{"foo":1}'), /appliances/);
});

test('sampleData valid semua dan tagihannya masuk akal', () => {
  const list = C.sampleData();
  list.forEach((a) => assert.equal(C.validateAppliance(a).length, 0, a.name));
  const sum = C.summarize(list, C.DEFAULT_SETTINGS);
  assert.ok(sum.kwhMonth > 150 && sum.kwhMonth < 600, 'kWh/bulan: ' + sum.kwhMonth);
  assert.ok(sum.totalCost > 200000 && sum.totalCost < 1000000, 'tagihan: ' + sum.totalCost);
});
