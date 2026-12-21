const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/model.js');

const item = (name, w, d, x, y, rot = 0, extra = {}) =>
  ({ id: name, name, w, d, x, y, rot, category: 'Uji', color: '#123456', flat: false, ...extra });

test('rectOf menukar lebar/dalam saat rotasi 90', () => {
  const r = M.rectOf(item('Meja', 1.2, 0.6, 1, 2, 90));
  assert.equal(r.w, 0.6); assert.equal(r.d, 1.2);
  assert.equal(r.x2, 1.6); assert.equal(r.y2, 3.2);
});

test('sentuhan tepi bukan tabrakan, tumpang tindih terdeteksi + luasnya', () => {
  const a = item('A', 1, 1, 0, 0);
  assert.equal(M.overlaps(a, item('B', 1, 1, 1, 0)), false);
  const c = item('C', 1, 1, 0.5, 0.5);
  assert.equal(M.overlaps(a, c), true);
  assert.equal(M.overlapArea(a, c), 0.25);
});

test('karpet (flat) boleh di bawah furnitur tanpa tabrakan', () => {
  const karpet = item('Karpet', 2, 2, 0, 0, 0, { flat: true });
  assert.equal(M.overlaps(karpet, item('Sofa', 1, 1, 0.5, 0.5)), false);
  assert.deepEqual(M.findCollisions([karpet, item('Sofa', 1, 1, 0.5, 0.5)]), []);
});

test('outOfBounds dan clampInside', () => {
  const room = { w: 3, d: 4 };
  const it = item('Lemari', 1.2, 0.6, 2.5, 3.8);
  assert.equal(M.outOfBounds(room, it), true);
  M.clampInside(room, it);
  assert.equal(it.x, 1.8); assert.equal(it.y, 3.4);
  assert.equal(M.outOfBounds(room, it), false);
});

test('snap ke kelipatan 5 cm', () => {
  assert.equal(M.snap(1.032), 1.05);
  assert.equal(M.snap(1.02), 1);
  assert.equal(M.snap(0.26, 0.25), 0.25);
});

test('findFreeSpot menemukan celah dan mencoba rotasi; null bila penuh', () => {
  const room = { w: 2, d: 2 };
  const items = [item('Kasur', 2, 1.4, 0, 0)];
  const spot = M.findFreeSpot(room, items, { name: 'Meja', w: 1.2, d: 0.6, category: 'Kerja' });
  assert.ok(spot && spot.y >= 1.4);
  assert.equal(M.findFreeSpot(room, [item('Penuh', 2, 2, 0, 0)], { name: 'X', w: 0.5, d: 0.5 }), null);
  // hanya muat bila diputar: ruang 1x2, meja 1.8x0.8
  const rot = M.findFreeSpot({ w: 1, d: 2 }, [], { name: 'Meja', w: 1.8, d: 0.8 });
  assert.equal(rot.rot, 90);
});

test('gapBetween dan narrowGaps', () => {
  const a = item('Sofa', 1, 1, 0, 0);
  const b = item('Meja', 1, 1, 1.4, 0);
  assert.equal(M.gapBetween(a, b), 0.4);
  const gaps = M.narrowGaps([a, b, item('Jauh', 1, 1, 5, 5)]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].gap, 0.4);
  assert.equal(M.narrowGaps([a, item('Rapat', 1, 1, 1, 0)]).length, 0); // menempel = bukan celah
});

test('walkability: ruangan kosong semua terjangkau', () => {
  const w = M.walkability({ w: 3, d: 4 }, { wall: 'south', offset: 0, width: 0.9 }, []);
  assert.equal(w.trappedArea, 0);
  assert.equal(w.reachedArea, 12);
  assert.equal(w.doorBlocked, false);
});

test('walkability: dinding furnitur mengurung area di belakangnya', () => {
  // Lemari selebar ruangan membelah ruang 3x4 di y=2; pintu di selatan.
  const items = [item('Lemari', 3, 0.6, 0, 2)];
  const w = M.walkability({ w: 3, d: 4 }, { wall: 'south', offset: 0, width: 0.9 }, items);
  assert.ok(w.trappedArea > 5, 'area utara lemari terkurung: ' + w.trappedArea);
  assert.ok(w.reachedArea > 3);
  assert.deepEqual(w.inaccessible, []); // lemari sendiri masih bisa dijangkau dari selatan
});

test('walkability: furnitur di area terkurung ditandai tidak terjangkau', () => {
  const items = [item('Lemari', 3, 0.6, 0, 2), item('Brankas', 0.5, 0.5, 1, 0.5)];
  const w = M.walkability({ w: 3, d: 4 }, { wall: 'south', offset: 0, width: 0.9 }, items);
  assert.deepEqual(w.inaccessible, ['Brankas']);
});

test('walkability: pintu terhalang furnitur', () => {
  const items = [item('Lemari', 1.2, 0.6, 0, 3.4)];
  const w = M.walkability({ w: 3, d: 4 }, { wall: 'south', offset: 0, width: 0.9 }, items);
  assert.equal(w.doorBlocked, true);
  assert.equal(w.reachedArea, 0);
});

test('walkability: celah 30 cm tetap bisa dilewati flood-fill', () => {
  const items = [item('Lemari', 2.7, 0.6, 0, 2)];
  const w = M.walkability({ w: 3, d: 4 }, { wall: 'south', offset: 0, width: 0.9 }, items);
  assert.equal(w.trappedArea, 0);
});

test('doorCells untuk empat dinding', () => {
  const room = { w: 3, d: 4 };
  assert.deepEqual(M.doorCells(room, { wall: 'south', offset: 0, width: 0.9 }, 0.1).length, 9);
  assert.equal(M.doorCells(room, { wall: 'north', offset: 0, width: 0.9 }, 0.1)[0][1], 0);
  assert.equal(M.doorCells(room, { wall: 'west', offset: 1, width: 0.9 }, 0.1)[0][0], 0);
  assert.equal(M.doorCells(room, { wall: 'east', offset: 1, width: 0.9 }, 0.1)[0][0], 29);
});

test('stats: luas, cakupan, per kategori (karpet tidak dihitung)', () => {
  const items = [item('Kasur', 1, 2, 0, 0), item('Meja', 1, 1, 0, 0),
    item('Karpet', 2, 2, 0, 0, 0, { flat: true })];
  items[0].category = 'Tidur'; items[1].category = 'Kerja';
  const st = M.stats({ w: 3, d: 4 }, items);
  assert.equal(st.roomArea, 12);
  assert.equal(st.usedArea, 3);
  assert.equal(st.coveragePct, 25);
  assert.equal(st.byCategory.Tidur, 2);
});

test('verdict memprioritaskan tabrakan lalu area terkurung lalu kepenuhan', () => {
  assert.equal(M.verdict(30, 0, 1).level, 'bad');
  assert.equal(M.verdict(30, 1, 0).level, 'warn');
  assert.equal(M.verdict(70, 0, 0).level, 'warn');
  assert.equal(M.verdict(30, 0, 0).level, 'ok');
});

test('parseLayout menormalisasi dan menolak data rusak', () => {
  const ok = M.parseLayout({ name: 'X', room: { w: 3, d: 4 }, door: { wall: 'aneh', offset: 99 },
    items: [{ name: 'Meja', w: 1, d: 0.5, x: 0, y: 0, color: 'merah', rot: 45 }] });
  assert.equal(ok.door.wall, 'south');
  assert.ok(ok.door.offset <= 2.4);
  assert.equal(ok.items[0].color, '#9e9e9e');
  assert.equal(ok.items[0].rot, 0);
  assert.throws(() => M.parseLayout({ room: { w: 99, d: 4 }, items: [] }), /1,5–15/);
  assert.throws(() => M.parseLayout({ room: { w: 3, d: 4 }, items: [{ w: 0, d: 1 }] }), /tidak valid/);
  assert.throws(() => M.parseLayout(null), /bukan objek/);
});

test('toCSV meng-escape tanda kutip', () => {
  const csv = M.toCSV([item('Meja "jati"', 1.2, 0.6, 0, 0)]);
  assert.match(csv, /"Meja ""jati""/);
  assert.match(csv.split('\n')[0], /Nama/);
});

test('semua preset bebas tabrakan, di dalam ruangan, dan terjangkau', () => {
  for (const key of ['kos', 'tamu', 'studio']) {
    const p = M.preset(key);
    assert.deepEqual(M.findCollisions(p.items), [], key);
    assert.equal(p.items.some((i) => M.outOfBounds(p.room, i)), false, key);
    const w = M.walkability(p.room, p.door, p.items);
    assert.equal(w.trappedArea, 0, key);
    assert.deepEqual(w.inaccessible, [], key);
  }
  assert.equal(M.preset('tidak-ada'), null);
});

test('katalog valid: ukuran positif dan nama unik', () => {
  const names = new Set(M.CATALOG.map((c) => c.name));
  assert.equal(names.size, M.CATALOG.length);
  for (const c of M.CATALOG) assert.ok(c.w > 0 && c.d > 0 && c.category);
});
