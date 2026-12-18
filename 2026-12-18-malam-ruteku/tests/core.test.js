const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const depot = { name: 'Depot', lat: 0, lng: 0 };
const stop = (name, lat, lng, extra = {}) =>
  C.normalizeStop({ name, lat, lng, ...extra });

test('haversine: 1 derajat bujur di khatulistiwa ≈ 111,2 km', () => {
  assert.ok(Math.abs(C.haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111.2) < 0.3);
  assert.equal(C.haversineKm(depot, depot), 0);
});
test('bearing & kompas: ke timur = 90°', () => {
  assert.ok(Math.abs(C.bearingDeg({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 90) < 0.01);
  assert.equal(C.compass(90), 'Timur'); assert.equal(C.compass(0), 'Utara');
});
test('validasi titik menolak koordinat & jendela salah', () => {
  assert.ok(C.validateStop({ name: 'X', lat: 91, lng: 0 }).length);
  assert.ok(C.validateStop({ name: '', lat: 0, lng: 0 }).length);
  assert.ok(C.validateStop({ name: 'X', lat: 0, lng: 0, windowStart: '12:00', windowEnd: '09:00' }).length);
  assert.deepEqual(C.validateStop({ name: 'X', lat: -5.4, lng: 105.2 }), []);
});
test('routeDistance menghormati kembali-ke-depot', () => {
  const stops = [stop('A', 0, 1)];
  const m = C.distanceMatrix(depot, stops);
  assert.ok(Math.abs(C.routeDistance([0], m, true) - 2 * 111.2) < 0.6);
  assert.ok(Math.abs(C.routeDistance([0], m, false) - 111.2) < 0.3);
  assert.equal(C.routeDistance([], m), 0);
});
test('nearest-neighbor memilih titik terdekat dulu', () => {
  const stops = [stop('Jauh', 0, 3), stop('Dekat', 0, 1), stop('Sedang', 0, 2)];
  const order = C.nearestNeighbor(C.distanceMatrix(depot, stops));
  assert.deepEqual(order, [1, 2, 0]);
});
test('2-opt memperbaiki rute menyilang (persegi)', () => {
  const stops = [stop('TL', 1, 0), stop('BR', 0, 1), stop('TR', 1, 1), stop('BL', 0, 0.01)];
  const m = C.distanceMatrix({ lat: 0, lng: 0 }, stops);
  const crossed = [0, 1, 2, 3];
  const fixed = C.twoOpt(crossed, m, true);
  assert.ok(C.routeDistance(fixed, m, true) < C.routeDistance(crossed, m, true));
});
test('optimize tidak pernah lebih buruk dari urutan input & NN', () => {
  const r = C.optimize(C.SAMPLE.depot, C.SAMPLE.stops);
  assert.ok(r.km <= r.naiveKm + 1e-9);
  assert.ok(r.km <= r.nnKm + 1e-9);
  assert.equal(r.stops.length, C.SAMPLE.stops.length);
  assert.equal(new Set(r.order).size, r.order.length);
});
test('optimize nyaris optimal pada data contoh (gap kecil)', () => {
  const r = C.optimize(C.SAMPLE.depot, C.SAMPLE.stops);
  assert.ok(r.optimalKm != null && r.km >= r.optimalKm - 1e-9);
  assert.ok(r.gapPct <= 5, 'gap ' + r.gapPct + '%');
  assert.ok(r.savingsPct > 0);
});
test('titik selesai dikeluarkan dari rute', () => {
  const stops = C.SAMPLE.stops.map((s, i) => ({ ...s, done: i < 3 }));
  const r = C.optimize(C.SAMPLE.depot, stops);
  assert.equal(r.stops.length, C.SAMPLE.stops.length - 3);
});
test('brute-force menolak n > 9', () => {
  const stops = Array.from({ length: 10 }, (_, i) => stop('S' + i, 0, i / 10));
  assert.equal(C.bruteForceOptimal(C.distanceMatrix(depot, stops)), null);
});
test('jadwal: tunggu jendela mulai & tandai telat', () => {
  const early = stop('Pagi', 0, 0.09, { windowStart: '10:00', serviceMin: 10 }); // ~10 km
  const s1 = C.schedule(depot, [early], { startTime: '08:00', speedKmh: 60 });
  assert.equal(s1.rows[0].arrive, '10:00'); assert.ok(s1.rows[0].waitMin > 100);
  const late = stop('Telat', 0, 0.09, { windowEnd: '08:05', serviceMin: 5 });
  const s2 = C.schedule(depot, [late], { startTime: '08:00', speedKmh: 60 });
  assert.ok(s2.rows[0].lateMin > 0); assert.equal(s2.lateCount, 1);
});
test('estimasi BBM & CO2', () => {
  const e = C.estimate(350, { kmPerLiter: 35, fuelPrice: 10000 });
  assert.equal(e.liters, 10); assert.equal(e.fuelCost, 100000); assert.equal(e.co2Kg, 23.1);
});
test('CSV round-trip termasuk koma di nama/catatan', () => {
  const stops = [stop('Toko "A", Cabang', -5.4, 105.2, { notes: 'titip, ya', priority: 1 })];
  const parsed = C.parseCsv(C.stopsToCsv(stops));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.stops[0].name, 'Toko "A", Cabang');
  assert.equal(parsed.stops[0].notes, 'titip, ya');
});
test('CSV melaporkan baris rusak, tetap mengambil yang valid', () => {
  const csv = 'name,lat,lng\nBagus,-5.4,105.2\nRusak,999,105.2\n';
  const { stops, errors } = C.parseCsv(csv);
  assert.equal(stops.length, 1); assert.equal(errors.length, 1);
  assert.ok(C.parseCsv('a,b,c\n1,2,3').errors.length);
});
test('sanitizeImport membuang titik invalid & menolak depot rusak', () => {
  const out = C.sanitizeImport({ depot: { name: 'G', lat: -5, lng: 105 },
    stops: [{ name: 'Ok', lat: -5.1, lng: 105.1 }, { name: 'Bad', lat: 999, lng: 0 }] });
  assert.equal(out.stops.length, 1);
  assert.throws(() => C.sanitizeImport({ depot: {}, stops: [] }));
});
test('pencarian & filter titik', () => {
  const stops = C.SAMPLE.stops;
  assert.ok(C.searchStops(stops, 'kedaton').length === 1);
  assert.ok(C.searchStops(stops, '', 'prioritas').every((s) => s.priority === 1));
  assert.equal(C.searchStops(stops.map((s) => ({ ...s, done: true })), '', 'belum').length, 0);
});
test('proyeksi peta berada di dalam canvas & utara di atas', () => {
  const pts = [{ lat: -5.3, lng: 105.2 }, { lat: -5.5, lng: 105.3 }];
  const [north, south] = C.project(pts, 800, 400);
  assert.ok(north.y < south.y);
  for (const p of [north, south]) assert.ok(p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 400);
});
test('statistik kaki rute konsisten dengan total', () => {
  const r = C.optimize(C.SAMPLE.depot, C.SAMPLE.stops);
  const stats = C.routeStats(C.SAMPLE.depot, r.stops, true);
  assert.ok(Math.abs(stats.totalKm - r.km) < 0.05);
  assert.equal(stats.legCount, r.stops.length + 1);
});
