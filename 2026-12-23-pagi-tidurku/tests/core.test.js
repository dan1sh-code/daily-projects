'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const mk = (date, bed, wake, extra) => C.normalizeSession(Object.assign(
  { date, bed, wake, latency: 0, awakenings: 0, quality: 3, nap: 0 }, extra || {}));

test('parseTime & fmtTime', () => {
  assert.equal(C.parseTime('23:30'), 1410);
  assert.equal(C.parseTime('7:05'), 425);
  assert.equal(C.parseTime('24:00'), null);
  assert.equal(C.parseTime('abc'), null);
  assert.equal(C.fmtTime(1410), '23:30');
  assert.equal(C.fmtTime(-30), '23:30');
  assert.equal(C.fmtTime(1500), '01:00');
});

test('fmtDuration', () => {
  assert.equal(C.fmtDuration(450), '7 jam 30 mnt');
  assert.equal(C.fmtDuration(420), '7 jam');
  assert.equal(C.fmtDuration(45), '45 mnt');
  assert.equal(C.fmtDuration(-90), '-1 jam 30 mnt');
});

test('rata-rata melingkar tidak tertipu tengah malam', () => {
  const m = C.circularMean([23 * 60 + 50, 10]); // 23:50 & 00:10
  assert.ok(Math.abs(C.circDiff(m, 0)) < 1, 'harusnya ~00:00, dapat ' + C.fmtTime(m));
  assert.equal(C.circularStd([180, 180, 180]), 0);
  assert.ok(C.circularStd([0, 720]) > 300);
  assert.equal(C.circDiff(10, 1430), 20);
  assert.equal(C.circDiff(1430, 10), -20);
});

test('kebutuhan tidur per usia', () => {
  assert.equal(C.sleepNeedForAge(16), 540);
  assert.equal(C.sleepNeedForAge(21), 480);
  assert.equal(C.sleepNeedForAge(70), 450);
  assert.equal(C.sleepNeedForAge(null), 480);
});

test('durasi, latensi, efisiensi, titik tengah lewat tengah malam', () => {
  const s = mk('2026-12-23', '23:00', '06:00', { latency: 30, nap: 20 });
  assert.equal(C.timeInBed(s), 420);
  assert.equal(C.sleepMinutes(s), 390);
  assert.equal(C.totalSleep(s), 410);
  assert.ok(Math.abs(C.efficiency(s) - 390 / 420) < 1e-9);
  assert.equal(C.midpoint(s), 150); // 02:30
  assert.equal(C.timeInBed(mk('2026-12-23', '01:00', '09:00')), 480);
});

test('validasi sesi', () => {
  assert.deepEqual(C.validateSession(mk('2026-12-23', '23:00', '06:00')), []);
  assert.ok(C.validateSession({ date: '23-12-2026', bed: '23:00', wake: '06:00', quality: 3 }).length);
  assert.ok(C.validateSession(mk('2026-12-23', '23:00', '23:30')).some(e => e.includes('1–16')));
  assert.ok(C.validateSession({ date: '2026-12-23', bed: '23:00', wake: '06:00', latency: 500, quality: 3 }).length);
  assert.ok(C.validateSession({ date: '2026-12-23', bed: '23:00', wake: '06:00', quality: 9 }).length);
});

test('utang tidur: defisit penuh, surplus membayar separuh', () => {
  const s = [
    mk('2026-12-21', '00:00', '07:00'),           // 420, kurang 60
    mk('2026-12-22', '00:00', '07:00'),           // kurang 60 -> utang 120
    mk('2026-12-23', '23:00', '09:00'),           // 600, surplus 120 -> bayar 60
  ];
  const d = C.sleepDebt(s, 480);
  assert.equal(d.debt, 60);
  assert.equal(d.deficitDays, 2);
  assert.equal(d.recoveryNights, 1);
  assert.equal(C.sleepDebt([mk('2026-12-23', '22:00', '07:00')], 480).debt, 0);
});

test('keteraturan sempurna = 100, acak lebih rendah', () => {
  const same = ['2026-12-21', '2026-12-22', '2026-12-23'].map(d => mk(d, '23:00', '07:00'));
  assert.equal(C.regularityScore(same).score, 100);
  const wild = [mk('2026-12-21', '22:00', '05:00'), mk('2026-12-22', '02:00', '11:00'),
                mk('2026-12-23', '23:30', '06:00')];
  assert.ok(C.regularityScore(wild).score < 60);
  assert.equal(C.regularityScore([same[0]]), null);
});

test('social jetlag akhir pekan vs hari kerja', () => {
  // 2026-12-21 Senin, 22 Selasa, 19 Sabtu, 20 Minggu
  const s = [mk('2026-12-21', '23:00', '07:00'), mk('2026-12-22', '23:00', '07:00'),
             mk('2026-12-19', '01:00', '09:00'), mk('2026-12-20', '01:00', '09:00')];
  const j = C.socialJetlag(s);
  assert.equal(j.minutes, 120); // titik tengah 03:00 -> 05:00
  assert.equal(C.socialJetlag(s.slice(0, 2)), null);
});

test('kronotipe dari titik tengah', () => {
  assert.equal(C.chronotype([mk('2026-12-23', '23:00', '07:00')]).label, 'Tengah');
  assert.equal(C.chronotype([mk('2026-12-23', '01:00', '09:00')]).label, 'Malam (owl)');
  assert.equal(C.chronotype([mk('2026-12-23', '20:00', '04:00')]).label, 'Pagi');
});

test('streak cukup tidur', () => {
  const s = [mk('2026-12-20', '23:00', '07:00'), mk('2026-12-21', '23:00', '07:00'),
             mk('2026-12-22', '01:00', '06:00'), mk('2026-12-23', '23:00', '07:00')];
  assert.deepEqual(C.streak(s, 480), { current: 1, best: 2 });
});

test('tren mingguan & korelasi', () => {
  const s = [0, 1, 2, 3].map(i =>
    mk('2026-12-2' + i, '23:00', C.fmtTime(6 * 60 + i * 30))); // +30 mnt/hari
  assert.ok(Math.abs(C.trendPerWeek(s) - 210) < 1);
  assert.ok(Math.abs(C.pearson([1, 2, 3, 4], [2, 4, 6, 8]) - 1) < 1e-9);
  assert.equal(C.pearson([1, 1, 1, 1], [1, 2, 3, 4]), null);
});

test('perencana siklus 90 menit', () => {
  const opts = C.bedtimesForWake('06:00', 15);
  assert.deepEqual(opts.map(o => o.cycles), [6, 5, 4, 3]);
  assert.equal(opts[1].bed, '22:15'); // 5 siklus + latensi 15
  assert.equal(opts[1].sleep, 450);
  const wakes = C.wakeTimesForBed('23:00', 15);
  assert.equal(wakes[2].wake, '06:45'); // 5 siklus
  assert.deepEqual(C.bedtimesForWake('xx', 0), []);
});

test('rencana malam ini mencicil utang maks 60 menit', () => {
  const s = ['2026-12-21', '2026-12-22', '2026-12-23'].map(d =>
    mk(d, '01:00', '06:00', { latency: 10 })); // 290 mnt, utang besar
  const plan = C.tonightPlan(s, 480, '06:00');
  assert.equal(plan.extra, 60);
  assert.equal(plan.target, 540);
  assert.equal(plan.cycles, 6);
  assert.equal(plan.bed, '20:50'); // 06:00 - 9 jam - latensi 10
});

test('dailySeries mengisi hari kosong dengan null', () => {
  const s = [mk('2026-12-23', '23:00', '07:00')];
  const series = C.dailySeries(s, 3, '2026-12-23');
  assert.equal(series.length, 3);
  assert.equal(series[0].total, null);
  assert.equal(series[2].total, 480);
  assert.equal(series[2].weekend, false); // Rabu
});

test('summarize data contoh masuk akal', () => {
  const s = C.sampleData('2026-12-23');
  const sum = C.summarize(s, 480);
  assert.equal(sum.count, 28);
  assert.ok(sum.avgSleep > 380 && sum.avgSleep < 560);
  assert.ok(sum.overall >= 0 && sum.overall <= 100);
  assert.ok(sum.jetlag.minutes > 0); // akhir pekan lebih malam di data contoh
});

test('data contoh deterministik, valid, tanggal unik', () => {
  const a = C.sampleData('2026-12-23'), b = C.sampleData('2026-12-23');
  assert.deepEqual(a, b);
  assert.equal(new Set(a.map(s => s.date)).size, 28);
  a.forEach(s => assert.deepEqual(C.validateSession(s), []));
});

test('CSV roundtrip termasuk catatan berkoma & tanda kutip', () => {
  const s = [mk('2026-12-23', '23:00', '06:30', { latency: 12, quality: 4, caffeine: true, note: 'kopi, "begadang"' })];
  const back = C.parseCSV(C.toCSV(s));
  assert.deepEqual(back.errors, []);
  assert.equal(back.sessions[0].note, 'kopi, "begadang"');
  assert.equal(back.sessions[0].caffeine, true);
  assert.equal(back.sessions[0].wake, '06:30');
});

test('impor CSV/JSON menolak baris rusak tapi lanjut', () => {
  const csv = 'date,bed,wake,latency,awakenings,quality,nap,caffeine,screen,note\n' +
              '2026-12-23,23:00,06:00,10,0,4,0,0,1,ok\n' +
              '2026-12-22,xx,06:00,10,0,4,0,0,0,rusak\n';
  const r = C.parseCSV(csv);
  assert.equal(r.sessions.length, 1);
  assert.equal(r.errors.length, 1);
  const j = C.parseImportJSON(JSON.stringify({ sessions: [mk('2026-12-23', '23:00', '07:00'), { date: 'x' }] }));
  assert.equal(j.sessions.length, 1);
  assert.equal(j.errors.length, 1);
  assert.equal(C.parseImportJSON('{rusak').sessions.length, 0);
});

test('insight mendeteksi efek kafein ke latensi', () => {
  const s = [];
  for (let i = 0; i < 4; i++) s.push(mk('2026-12-1' + i, '23:00', '07:00', { latency: 40, caffeine: true }));
  for (let i = 0; i < 4; i++) s.push(mk('2026-12-2' + i, '23:00', '07:00', { latency: 10 }));
  const ins = C.insights(s, 480).join(' ');
  assert.match(ins, /kafein/);
  assert.match(C.insights([s[0]], 480)[0], /minimal 3/);
});
