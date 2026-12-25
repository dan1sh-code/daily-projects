'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} ${actual} !~= ${expected} (±${tol})`);
const equatorTrack = (n, stepDeg = 0.01, stepSec = 300, eleFn) =>
  Array.from({ length: n }, (_, i) => ({
    lat: 0, lon: i * stepDeg, ele: eleFn ? eleFn(i) : 10, t: i * stepSec * 1000,
  }));

test('haversine: 1 derajat bujur di khatulistiwa = R*pi/180', () => {
  near(C.haversineM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }), 111195.08, 0.5);
  near(C.haversineM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }), 111195.08, 0.5);
  assert.equal(C.haversineM({ lat: -5.4, lon: 105.27 }, { lat: -5.4, lon: 105.27 }), 0);
});

test('haversine: Bandar Lampung ke Jakarta sekitar 196 km, bearing timur laut', () => {
  const bl = { lat: -5.3971, lon: 105.2668 };
  const jkt = { lat: -6.2088, lon: 106.8456 };
  const d = C.haversineM(bl, jkt) / 1000;
  assert.ok(d > 190 && d < 202, `jarak ${d} km`);
  const brg = C.bearingDeg(bl, jkt);
  assert.ok(brg > 105 && brg < 125, `bearing ${brg}`); // ke tenggara: Jakarta lebih selatan & timur
  assert.ok(['TTG','TG'].includes(C.compassName(brg)));
});

test('bearing mata angin dasar dan nama kompas Indonesia', () => {
  const o = { lat: 0, lon: 0 };
  near(C.bearingDeg(o, { lat: 1, lon: 0 }), 0, 1e-9);
  near(C.bearingDeg(o, { lat: 0, lon: 1 }), 90, 1e-9);
  near(C.bearingDeg(o, { lat: -1, lon: 0 }), 180, 1e-9);
  near(C.bearingDeg(o, { lat: 0, lon: -1 }), 270, 1e-9);
  assert.equal(C.compassName(0), 'U');
  assert.equal(C.compassName(45), 'TL');
  assert.equal(C.compassName(135), 'TG');
  assert.equal(C.compassName(225), 'BD');
  assert.equal(C.compassName(315), 'BL');
  assert.equal(C.compassName(-45), 'BL');
});

test('destinationPoint adalah invers haversine+bearing', () => {
  const start = { lat: -5.3971, lon: 105.2668 };
  const dest = C.destinationPoint(start, 63, 25000);
  near(C.haversineM(start, dest), 25000, 1);
  near(C.bearingDeg(start, dest), 63, 0.01);
  const east = C.destinationPoint({ lat: 0, lon: 0 }, 90, 111195.08);
  near(east.lat, 0, 1e-6);
  near(east.lon, 1, 1e-5);
  // melewati antimeridian: bujur ternormalisasi
  const wrap = C.destinationPoint({ lat: 0, lon: 179.9 }, 90, 30000);
  assert.ok(wrap.lon < -179, `lon ${wrap.lon}`);
});

test('midpoint dan centroid sferis benar di dekat antimeridian', () => {
  const mid = C.midpoint({ lat: 0, lon: 179 }, { lat: 0, lon: -179 });
  near(Math.abs(mid.lon), 180, 1e-6);
  near(mid.lat, 0, 1e-9);
  const c = C.centroid([{ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 }]);
  near(Math.abs(c.lon), 180, 1e-6);
  assert.equal(C.centroid([]), null);
});

test('cross-track dan along-track terhadap jalur khatulistiwa', () => {
  const a = { lat: 0, lon: 0 }; const b = { lat: 0, lon: 2 };
  const p = { lat: 0.1, lon: 1 };
  near(Math.abs(C.crossTrackM(p, a, b)), 11119.5, 5);
  near(C.alongTrackM(p, a, b), 111195, 10);
  near(C.crossTrackM({ lat: 0, lon: 1 }, a, b), 0, 1e-6);
});

test('cleanPoints membuang titik tidak valid dan duplikat berurutan', () => {
  const { points, dropped } = C.cleanPoints([
    { lat: 0, lon: 0, ele: 5, t: 0 },
    { lat: 91, lon: 0 },                 // lintang mustahil
    { lat: 'x', lon: 0 },                // bukan angka
    { lat: 0, lon: 0, ele: 5, t: 0 },    // duplikat persis
    { lat: 0, lon: 0.01, ele: 'naik' },  // ele tidak valid -> null, titik tetap dipakai
    null,
  ]);
  assert.equal(points.length, 2);
  assert.equal(dropped, 4);
  assert.equal(points[1].ele, null);
});

test('gain elevasi hysteresis mengabaikan noise di bawah ambang', () => {
  const noisy = [0, 1, 2, 1, 0, 1, 2, 1, 0].map((ele) => ({ lat: 0, lon: 0, ele, t: null }));
  assert.equal(C.elevationGainLoss(noisy, 3).gain, 0);
  const stairs = [0, 2, 4, 6, 8].map((ele) => ({ lat: 0, lon: 0, ele, t: null }));
  assert.equal(C.elevationGainLoss(stairs, 3).gain, 8);
  const upDown = [0, 10, 4, 12].map((ele) => ({ lat: 0, lon: 0, ele, t: null }));
  const r = C.elevationGainLoss(upDown, 3);
  assert.equal(r.gain, 18);
  assert.equal(r.loss, 6);
  assert.equal(r.maxEle, 12);
});

test('trackStats: jarak, waktu bergerak vs berhenti, kecepatan robust', () => {
  // 5 titik berjarak ~1112 m, 300 dtk per segmen, lalu berhenti 10 menit di titik akhir
  const pts = equatorTrack(5);
  pts.push({ lat: 0, lon: 0.04, ele: 10, t: 4 * 300000 + 600000 });
  const s = C.trackStats(pts);
  near(s.distanceM, 4 * 1111.95, 2);
  assert.equal(s.durationSec, 1800);
  assert.equal(s.movingSec, 1200);
  assert.equal(s.stoppedSec, 600);
  near(s.movingAvgSpeed, 1111.95 / 300, 0.01);
  assert.equal(s.isLoop, false);
});

test('kecepatan maksimum robust menolak satu lonjakan GPS', () => {
  const pts = equatorTrack(6, 0.001, 30); // ~3,7 m/s
  pts[3] = { ...pts[3], lon: 0.05 };     // teleport sesaat
  const s = C.trackStats(pts);
  assert.ok(s.maxSpeed > 100, `mentah ${s.maxSpeed}`);
  assert.ok(s.maxSpeedRobust < 10, `robust ${s.maxSpeedRobust}`);
});

test('pointAtDistance menginterpolasi posisi, elevasi, dan waktu', () => {
  const pts = [
    { lat: 0, lon: 0, ele: 0, t: 0 },
    { lat: 0, lon: 0.02, ele: 100, t: 600000 },
  ];
  const half = C.pointAtDistance(pts, C.haversineM(pts[0], pts[1]) / 2);
  near(half.lon, 0.01, 1e-6);
  near(half.ele, 50, 0.1);
  near(half.t, 300000, 100);
  near(C.pointAtDistance(pts, 999999).lon, 0.02, 1e-9); // clamp di ujung
  assert.equal(C.pointAtDistance([], 10), null);
});

test('splits per km terinterpolasi, split terakhir parsial', () => {
  const pts = equatorTrack(5); // total ~4,45 km, pace konstan
  const rows = C.splits(pts, 1000);
  assert.equal(rows.length, 5);
  assert.equal(rows[4].partial, true);
  near(rows[0].distanceM, 1000, 0.01);
  near(rows[0].paceSecPerKm, 300 / 1.11195, 0.5);
  near(rows.reduce((a, r) => a + r.distanceM, 0), C.trackStats(pts).distanceM, 0.5);
  assert.deepEqual(C.splits([pts[0]]), []);
});

test('steepestGrade dan fastestWindow menemukan jendela terbaik', () => {
  // elevasi naik 10 m per ~111 m di paruh pertama, datar sesudahnya
  const pts = equatorTrack(21, 0.001, 30, (i) => (i <= 10 ? i * 10 : 100));
  const g = C.steepestGrade(pts, 200);
  assert.ok(g.up.gradePct > 8 && g.up.gradePct < 10, `grade ${g.up.gradePct}`);
  assert.ok(g.down.gradePct <= 0.01);
  // segmen kedua jauh lebih cepat
  const fast = equatorTrack(11, 0.01, 600);
  fast.forEach((p, i) => { if (i > 5) p.t = 5 * 600000 + (i - 5) * 120000; });
  const w = C.fastestWindow(fast, 1000);
  assert.ok(w.startM > 4000, `mulai ${w.startM}`);
  assert.ok(w.paceSecPerKm < 130);
  assert.equal(C.fastestWindow(equatorTrack(2, 0.001), 1000), null);
});

test('Douglas-Peucker: garis lurus bernoise menyusut, bentuk penting dipertahankan', () => {
  const straight = Array.from({ length: 101 }, (_, i) => ({
    lat: (i % 2 ? 0.00002 : -0.00002), lon: i * 0.001, ele: 0, t: null, // noise ±2,2 m
  }));
  const simp = C.simplifyDouglasPeucker(straight, 10);
  assert.equal(simp.length, 2);
  assert.equal(simp[0], straight[0]);
  assert.equal(simp[simp.length - 1], straight[100]);
  // belokan tajam 500 m ke utara di tengah harus dipertahankan
  const bent = straight.map((p, i) => (i === 50 ? { ...p, lat: 0.0045 } : p));
  const simp2 = C.simplifyDouglasPeucker(bent, 10);
  assert.ok(simp2.some((p) => p.lat === 0.0045));
  const rep = C.simplifyReport(straight, 10);
  assert.ok(rep.removedPct > 95);
  near(rep.distanceKeptPct, 100, 0.5);
});

test('geofence poligon dan lingkaran: titik dalam, jarak, entri ulang', () => {
  const square = [
    { lat: -0.01, lon: -0.01 }, { lat: -0.01, lon: 0.01 },
    { lat: 0.01, lon: 0.01 }, { lat: 0.01, lon: -0.01 },
  ];
  assert.equal(C.pointInPolygon({ lat: 0, lon: 0 }, square), true);
  assert.equal(C.pointInPolygon({ lat: 0.05, lon: 0 }, square), false);
  near(C.polygonAreaM2(square), (2223.9 ** 2), 2223.9 ** 2 * 0.02);
  // trek keluar-masuk zona lingkaran radius 500 m di titik asal
  const pts = [0, 0.003, 0.008, 0.003, 0].map((lon, i) => ({ lat: 0, lon, ele: 0, t: i * 60000 }));
  const z = C.trackInZone(pts, C.circleZone({ lat: 0, lon: 0 }, 500));
  assert.equal(z.insidePoints, 4);
  assert.equal(z.entries, 1);
  assert.ok(z.distanceInsidePct > 0 && z.distanceInsidePct < 100);
  assert.ok(z.timeInsideSec > 0);
});

test('parser GPX: atribut urutan bebas, ele/time opsional, nama trek', () => {
  const gpx = `<?xml version="1.0"?>
<gpx version="1.1" creator="uji"><trk><name>Lari &amp; Santai</name><trkseg>
<trkpt lon="105.2668" lat="-5.3971"><ele>42.5</ele><time>2026-12-25T06:00:00+07:00</time></trkpt>
<trkpt lat="-5.3980" lon="105.2680"></trkpt>
<trkpt lat="-5.3990" lon="105.2695"><ele>45</ele></trkpt>
</trkseg></trk></gpx>`;
  const parsed = C.parseGPX(gpx);
  assert.equal(parsed.name, 'Lari & Santai');
  assert.equal(parsed.points.length, 3);
  assert.equal(parsed.points[0].ele, 42.5);
  assert.equal(parsed.points[1].ele, null);
  assert.equal(parsed.points[1].t, null);
  assert.ok(parsed.points[0].t > 0);
  assert.equal(C.parseGPX('bukan gpx'), null);
  assert.equal(C.parseGPX('<gpx><trk></trk></gpx>'), null);
});

test('ekspor GPX lalu parse lagi = round-trip titik yang sama', () => {
  const track = C.validateTrack({
    name: 'Uji <Round> & Trip', activity: 'lari',
    points: equatorTrack(4, 0.005, 240, (i) => 20 + i * 3),
  });
  const back = C.parseGPX(C.toGPX(track));
  assert.equal(back.name, 'Uji <Round> & Trip');
  assert.equal(back.points.length, 4);
  near(back.points[3].lon, 0.015, 1e-7);
  assert.equal(back.points[2].ele, 26);
  assert.equal(back.points[1].t, 240000);
});

test('parser CSV: header bebas, pemisah titik-koma + desimal koma', () => {
  const csv = 'lat,lon,ele,time\n-5.3971,105.2668,42,2026-12-25T06:00:00Z\n-5.3980,105.2680,44,2026-12-25T06:05:00Z\n';
  const a = C.parseCSVTrack(csv);
  assert.equal(a.points.length, 2);
  assert.equal(a.points[0].ele, 42);
  const idCsv = 'lintang;bujur;ketinggian\n-5,3971;105,2668;42\n-5,3980;105,2680;44\n';
  const b = C.parseCSVTrack(idCsv);
  assert.equal(b.points.length, 2);
  near(b.points[0].lat, -5.3971, 1e-9);
  near(b.points[1].lon, 105.2680, 1e-9);
  assert.equal(C.parseCSVTrack('nama,umur\nBudi,20\nAni,21\n'), null);
  // CSV hasil ekspor bisa diimpor kembali
  const track = C.validateTrack({ name: 'X', activity: 'jalan', points: equatorTrack(3) });
  assert.equal(C.parseCSVTrack(C.toCSV(track)).points.length, 3);
});

test('parseAnyTrackText mendeteksi GPX, CSV, dan JSON koleksi', () => {
  assert.equal(C.parseAnyTrackText('<gpx><trk><trkseg>' +
    '<trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.01"/></trkseg></trk></gpx>').kind, 'gpx');
  assert.equal(C.parseAnyTrackText('lat,lon\n0,0\n0,0.01\n').kind, 'csv');
  const json = JSON.stringify({ tracks: [{ name: 'A', activity: 'lari', points: equatorTrack(3) }] });
  const parsed = C.parseAnyTrackText(json);
  assert.equal(parsed.kind, 'json');
  assert.equal(parsed.tracks[0].name, 'A');
  assert.equal(C.parseAnyTrackText('   '), null);
  assert.equal(C.parseAnyTrackText('{json rusak'), null);
});

test('validasi trek/koleksi menolak data rusak, menormalisasi sisanya', () => {
  assert.equal(C.validateTrack(null), null);
  assert.equal(C.validateTrack({ points: [{ lat: 0, lon: 0 }] }), null);
  const tr = C.validateTrack({
    name: '  Trek Uji  ', activity: 'terbang', notes: 'catatan',
    points: equatorTrack(3),
  });
  assert.equal(tr.name, 'Trek Uji');
  assert.equal(tr.activity, 'lainnya');
  assert.ok(tr.id);
  const col = C.validateCollection([tr, { rusak: true }, null]);
  assert.equal(col.length, 1);
  assert.equal(C.validateCollection({ bukan: 'array' }), null);
});

test('pencarian multi-token, filter aktivitas, dan pengurutan', () => {
  const mk = (name, activity, notes, n, createdAt) => C.validateTrack({
    name, activity, notes, points: equatorTrack(n), createdAt,
  });
  const tracks = [
    mk('Lari Pagi Stadion', 'lari', 'rute favorit', 5, 300),
    mk('Gowes Sore', 'sepeda', 'rute jauh', 12, 200),
    mk('Lari Interval', 'lari', 'latihan kecepatan', 4, 100),
  ];
  assert.deepEqual(C.searchTracks(tracks, 'lari stadion', '', 'terbaru').map((t) => t.name),
    ['Lari Pagi Stadion']);
  assert.equal(C.searchTracks(tracks, '', 'lari', 'terbaru').length, 2);
  assert.equal(C.searchTracks(tracks, '', '', 'jarak')[0].name, 'Gowes Sore');
  assert.equal(C.searchTracks(tracks, '', '', 'nama')[0].name, 'Gowes Sore');
  assert.equal(C.searchTracks(tracks, 'tidakada', '', 'terbaru').length, 0);
});

test('ringkasan koleksi dan perbandingan dua trek', () => {
  const a = C.validateTrack({ name: 'A', activity: 'lari', points: equatorTrack(5, 0.01, 300, (i) => i * 10) });
  const b = C.validateTrack({ name: 'B', activity: 'sepeda', points: equatorTrack(9, 0.01, 200, () => 0) });
  const sum = C.collectionSummary([a, b]);
  assert.equal(sum.count, 2);
  assert.equal(sum.byActivity.lari, 1);
  near(sum.distanceM, 12 * 1111.95, 5);
  const cmp = C.compareTracks(a, b);
  assert.ok(cmp.distanceDiffM < 0);
  assert.ok(cmp.paceA > cmp.paceB);
  assert.equal(cmp.gainDiffM, 40);
});

test('format jarak, durasi, pace, kecepatan gaya Indonesia', () => {
  assert.equal(C.fmtDistance(850), '850 m');
  assert.equal(C.fmtDistance(5230), '5,23 km');
  assert.equal(C.fmtDuration(65), '1:05');
  assert.equal(C.fmtDuration(3725), '1:02:05');
  assert.equal(C.fmtPace(330), '5:30 /km');
  assert.equal(C.fmtSpeed(10), '36,0 km/j');
  assert.equal(C.fmtDistance(null), '–');
});

test('trek contoh: tiga trek valid dengan karakter berbeda', () => {
  const samples = C.sampleTracks(1766700000000);
  assert.equal(samples.length, 3);
  const [run, bike, hike] = samples.map((t) => C.trackStats(t.points));
  assert.ok(run.distanceM > 4000 && run.distanceM < 6500, `lari ${run.distanceM}`);
  assert.equal(run.isLoop, true);
  assert.ok(bike.distanceM > 13000 && bike.distanceM < 22000, `sepeda ${bike.distanceM}`);
  assert.ok(bike.stoppedSec >= 239, `berhenti ${bike.stoppedSec}`); // jeda 4 menit terdeteksi
  assert.ok(hike.eleGain > 500, `gain hiking ${hike.eleGain}`);
  assert.ok(hike.maxEle > 750);
  // deterministik: seed sama -> trek sama
  const again = C.sampleTracks(1766700000000);
  assert.equal(again[0].points[10].lat, samples[0].points[10].lat);
  const ins = C.insights(samples[2]);
  assert.ok(ins.length >= 3 && ins.every((x) => typeof x === 'string' && x.length > 10));
});
