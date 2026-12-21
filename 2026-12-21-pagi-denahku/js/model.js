/* DenahKu — logika inti murni (tanpa DOM), dipakai UI dan unit test.
   Satuan: meter. Koordinat item = pojok kiri-atas (x,y) dari ruangan.
   rot hanya 0 atau 90 derajat (furnitur persegi panjang). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DenahModel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EPS = 1e-9;
  const round2 = (n) => Math.round(n * 100) / 100;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  const CATALOG = [
    { name: 'Kasur single', w: 0.9, d: 2.0, category: 'Tidur', color: '#7c9eff' },
    { name: 'Kasur double', w: 1.6, d: 2.0, category: 'Tidur', color: '#5b7fe0' },
    { name: 'Lemari pakaian', w: 1.2, d: 0.6, category: 'Simpan', color: '#c98f4e' },
    { name: 'Meja belajar', w: 1.2, d: 0.6, category: 'Kerja', color: '#4ec9a7' },
    { name: 'Kursi', w: 0.45, d: 0.45, category: 'Kerja', color: '#37a583' },
    { name: 'Sofa 2 dudukan', w: 1.6, d: 0.85, category: 'Santai', color: '#e07a9a' },
    { name: 'Meja kopi', w: 0.9, d: 0.5, category: 'Santai', color: '#d9a05b' },
    { name: 'Rak TV', w: 1.5, d: 0.4, category: 'Santai', color: '#8d6e63' },
    { name: 'Meja makan', w: 1.2, d: 0.8, category: 'Makan', color: '#ffb74d' },
    { name: 'Kulkas', w: 0.7, d: 0.65, category: 'Dapur', color: '#90caf9' },
    { name: 'Kompor + meja dapur', w: 1.5, d: 0.6, category: 'Dapur', color: '#ef9a9a' },
    { name: 'Rak buku', w: 0.8, d: 0.3, category: 'Simpan', color: '#a1887f' },
    { name: 'Karpet', w: 1.6, d: 2.3, category: 'Lantai', color: '#ce93d8', flat: true },
    { name: 'Tanaman pot', w: 0.4, d: 0.4, category: 'Dekor', color: '#81c784' },
  ];

  let seq = 0;
  function makeItem(tpl, x = 0, y = 0, rot = 0) {
    seq += 1;
    return {
      id: 'it' + Date.now().toString(36) + seq,
      name: tpl.name, w: tpl.w, d: tpl.d,
      category: tpl.category || 'Lainnya', color: tpl.color || '#9e9e9e',
      flat: !!tpl.flat, x: round2(x), y: round2(y), rot: rot === 90 ? 90 : 0,
    };
  }

  /* Persegi efektif setelah rotasi. */
  function rectOf(it) {
    const w = it.rot === 90 ? it.d : it.w;
    const d = it.rot === 90 ? it.w : it.d;
    return { x: it.x, y: it.y, w, d, x2: it.x + w, y2: it.y + d, cx: it.x + w / 2, cy: it.y + d / 2 };
  }

  /* Tumpang tindih sejati (sentuhan tepi tidak dihitung). Karpet (flat)
     boleh berada di bawah furnitur lain. */
  function overlaps(a, b) {
    if (a.flat || b.flat) return false;
    const ra = rectOf(a), rb = rectOf(b);
    return ra.x < rb.x2 - EPS && rb.x < ra.x2 - EPS && ra.y < rb.y2 - EPS && rb.y < ra.y2 - EPS;
  }
  function overlapArea(a, b) {
    if (a.flat || b.flat) return 0;
    const ra = rectOf(a), rb = rectOf(b);
    const w = Math.min(ra.x2, rb.x2) - Math.max(ra.x, rb.x);
    const d = Math.min(ra.y2, rb.y2) - Math.max(ra.y, rb.y);
    return w > 0 && d > 0 ? round2(w * d) : 0;
  }
  function outOfBounds(room, it) {
    const r = rectOf(it);
    return r.x < -EPS || r.y < -EPS || r.x2 > room.w + EPS || r.y2 > room.d + EPS;
  }
  function findCollisions(items) {
    const out = [];
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++)
        if (overlaps(items[i], items[j]))
          out.push({ a: items[i].id, b: items[j].id, area: overlapArea(items[i], items[j]) });
    return out;
  }

  /* Jarak celah antar dua persegi (0 bila tumpang tindih / bersentuhan diagonal dihitung Euclidean). */
  function gapBetween(a, b) {
    const ra = rectOf(a), rb = rectOf(b);
    const dx = Math.max(rb.x - ra.x2, ra.x - rb.x2, 0);
    const dy = Math.max(rb.y - ra.y2, ra.y - rb.y2, 0);
    return round2(Math.hypot(dx, dy));
  }
  /* Pasangan dengan celah sempit: cukup untuk lewat tapi tidak nyaman (< ambang). */
  function narrowGaps(items, threshold = 0.6) {
    const solid = items.filter((i) => !i.flat);
    const out = [];
    for (let i = 0; i < solid.length; i++)
      for (let j = i + 1; j < solid.length; j++) {
        const g = gapBetween(solid[i], solid[j]);
        if (g > 0.02 && g < threshold) out.push({ a: solid[i].name, b: solid[j].name, gap: g });
      }
    return out.sort((p, q) => p.gap - q.gap);
  }

  function snap(v, step = 0.05) { return round2(Math.round(v / step) * step); }
  function clampInside(room, it) {
    const r = rectOf(it);
    it.x = round2(clamp(it.x, 0, Math.max(0, room.w - r.w)));
    it.y = round2(clamp(it.y, 0, Math.max(0, room.d - r.d)));
    return it;
  }

  /* Cari posisi bebas pertama (pindai grid 5 cm, coba rotasi 0 lalu 90).
     Mengembalikan {x,y,rot} atau null bila ruangan penuh. */
  function findFreeSpot(room, items, tpl) {
    for (const rot of [0, 90]) {
      const probe = makeItem(tpl, 0, 0, rot);
      const r = rectOf(probe);
      if (r.w > room.w + EPS || r.d > room.d + EPS) continue;
      for (let y = 0; y <= room.d - r.d + EPS; y = round2(y + 0.1))
        for (let x = 0; x <= room.w - r.w + EPS; x = round2(x + 0.1)) {
          probe.x = x; probe.y = y;
          if (!items.some((it) => overlaps(probe, it))) return { x, y, rot };
        }
    }
    return null;
  }

  /* Sel pintu pada grid: pintu di dinding 'south'|'north'|'west'|'east',
     offset = jarak dari pojok awal dinding, width = lebar bukaan. */
  function doorCells(room, door, cell) {
    const cols = Math.round(room.w / cell), rows = Math.round(room.d / cell);
    const cells = [];
    const start = Math.floor(door.offset / cell);
    const count = Math.max(1, Math.round(door.width / cell));
    for (let i = 0; i < count; i++) {
      const k = start + i;
      if (door.wall === 'south' && k < cols) cells.push([k, rows - 1]);
      else if (door.wall === 'north' && k < cols) cells.push([k, 0]);
      else if (door.wall === 'west' && k < rows) cells.push([0, k]);
      else if (door.wall === 'east' && k < rows) cells.push([cols - 1, k]);
    }
    return cells;
  }

  /* Analisis jalur jalan: rasterisasi ruangan ke grid 10 cm, tandai sel
     terhalang furnitur solid, flood-fill (BFS) dari pintu. Hasil:
     luas bebas yang terjangkau / terkurung, dan furnitur yang tidak bisa
     dijangkau dari pintu (tidak ada sel bebas terjangkau bersebelahan). */
  function walkability(room, door, items, cell = 0.1) {
    const cols = Math.max(1, Math.round(room.w / cell));
    const rows = Math.max(1, Math.round(room.d / cell));
    const blocked = new Uint8Array(cols * rows);
    const owner = new Array(cols * rows).fill(null);
    for (const it of items) {
      if (it.flat) continue;
      const r = rectOf(it);
      const c0 = clamp(Math.floor(r.x / cell + EPS), 0, cols - 1);
      const c1 = clamp(Math.ceil(r.x2 / cell - EPS) - 1, 0, cols - 1);
      const r0 = clamp(Math.floor(r.y / cell + EPS), 0, rows - 1);
      const r1 = clamp(Math.ceil(r.y2 / cell - EPS) - 1, 0, rows - 1);
      for (let y = r0; y <= r1; y++)
        for (let x = c0; x <= c1; x++) { blocked[y * cols + x] = 1; owner[y * cols + x] = it.id; }
    }
    const seen = new Uint8Array(cols * rows);
    const queue = [];
    for (const [x, y] of doorCells(room, door, cell))
      if (!blocked[y * cols + x] && !seen[y * cols + x]) { seen[y * cols + x] = 1; queue.push([x, y]); }
    const doorBlocked = queue.length === 0;
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const idx = ny * cols + nx;
        if (blocked[idx] || seen[idx]) continue;
        seen[idx] = 1; queue.push([nx, ny]);
      }
    }
    let freeCells = 0, reachedCells = 0;
    const unreachableCells = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        if (blocked[idx]) continue;
        freeCells++;
        if (seen[idx]) reachedCells++;
        else unreachableCells.push([x, y]);
      }
    const cellArea = cell * cell;
    const inaccessible = [];
    for (const it of items) {
      if (it.flat) continue;
      let ok = false;
      for (let y = 0; y < rows && !ok; y++)
        for (let x = 0; x < cols && !ok; x++) {
          if (owner[y * cols + x] !== it.id) continue;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && seen[ny * cols + nx]) { ok = true; break; }
          }
        }
      if (!ok) inaccessible.push(it.name);
    }
    return {
      cols, rows, cell, doorBlocked, unreachableCells,
      freeArea: round2(freeCells * cellArea),
      reachedArea: round2(reachedCells * cellArea),
      trappedArea: round2((freeCells - reachedCells) * cellArea),
      inaccessible,
    };
  }

  function stats(room, items) {
    const roomArea = round2(room.w * room.d);
    const solid = items.filter((i) => !i.flat);
    const usedArea = round2(solid.reduce((s, i) => s + i.w * i.d, 0));
    const byCategory = {};
    for (const i of solid) byCategory[i.category] = round2((byCategory[i.category] || 0) + i.w * i.d);
    return {
      roomArea, usedArea,
      freeArea: round2(roomArea - usedArea),
      coveragePct: roomArea ? round2((usedArea / roomArea) * 100) : 0,
      itemCount: items.length, byCategory,
    };
  }

  function verdict(coveragePct, trappedArea, collisionCount) {
    if (collisionCount > 0) return { level: 'bad', text: 'Ada furnitur bertabrakan — geser dulu sebelum lanjut.' };
    if (trappedArea > 0.3) return { level: 'warn', text: 'Ada area bebas terkurung yang tidak terjangkau dari pintu.' };
    if (coveragePct > 55) return { level: 'warn', text: 'Ruangan terasa penuh (>55% terisi). Pertimbangkan mengurangi furnitur.' };
    if (coveragePct < 15) return { level: 'ok', text: 'Ruangan masih lapang — banyak ruang gerak.' };
    return { level: 'ok', text: 'Proporsi furnitur sehat dan semua area terjangkau.' };
  }

  /* Validasi + normalisasi denah hasil impor. Melempar Error berbahasa jelas. */
  function parseLayout(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('File bukan objek denah.');
    const room = obj.room || {};
    const w = Number(room.w), d = Number(room.d);
    if (!(w >= 1.5 && w <= 15 && d >= 1.5 && d <= 15)) throw new Error('Ukuran ruangan harus 1,5–15 m.');
    const doorIn = obj.door || {};
    const wall = ['south', 'north', 'west', 'east'].includes(doorIn.wall) ? doorIn.wall : 'south';
    const door = {
      wall,
      offset: clamp(Number(doorIn.offset) || 0, 0, (wall === 'south' || wall === 'north' ? w : d) - 0.6),
      width: clamp(Number(doorIn.width) || 0.9, 0.6, 1.6),
    };
    if (!Array.isArray(obj.items)) throw new Error('Daftar furnitur tidak ditemukan.');
    const items = obj.items.slice(0, 200).map((raw, i) => {
      const iw = Number(raw.w), idp = Number(raw.d);
      if (!(iw > 0.05 && iw <= 6 && idp > 0.05 && idp <= 6)) throw new Error('Ukuran furnitur ke-' + (i + 1) + ' tidak valid.');
      return {
        id: String(raw.id || 'impor-' + i),
        name: String(raw.name || 'Furnitur').slice(0, 60),
        w: round2(iw), d: round2(idp),
        category: String(raw.category || 'Lainnya').slice(0, 30),
        color: /^#[0-9a-f]{6}$/i.test(raw.color || '') ? raw.color : '#9e9e9e',
        flat: !!raw.flat,
        x: round2(Number(raw.x) || 0), y: round2(Number(raw.y) || 0),
        rot: raw.rot === 90 ? 90 : 0,
      };
    });
    return { name: String(obj.name || 'Denah impor').slice(0, 80), room: { w: round2(w), d: round2(d) }, door, items };
  }

  function toCSV(items) {
    const esc = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const rows = [['Nama', 'Kategori', 'Lebar (m)', 'Dalam (m)', 'Luas (m2)', 'X (m)', 'Y (m)', 'Rotasi']];
    for (const i of items)
      rows.push([i.name, i.category, i.w, i.d, round2(i.w * i.d), i.x, i.y, i.rot]);
    return rows.map((r) => r.map(esc).join(',')).join('\n');
  }

  function preset(name) {
    const P = {
      kos: { name: 'Kamar Kos 3×4', room: { w: 3, d: 4 }, door: { wall: 'south', offset: 0.2, width: 0.9 },
        items: [['Kasur single', 2.05, 0, 0], ['Meja belajar', 0, 0, 0], ['Kursi', 0.4, 0.7, 0], ['Lemari pakaian', 0, 1.4, 90], ['Karpet', 0.7, 1.2, 0]] },
      tamu: { name: 'Ruang Tamu 4×5', room: { w: 4, d: 5 }, door: { wall: 'south', offset: 3.0, width: 0.9 },
        items: [['Sofa 2 dudukan', 0.3, 1.2, 90], ['Meja kopi', 1.45, 1.55, 90], ['Rak TV', 3.55, 1.0, 90], ['Karpet', 1.1, 1.3, 90], ['Tanaman pot', 0.15, 0.15, 0], ['Rak buku', 0, 4.6, 0]] },
      studio: { name: 'Studio 5×6', room: { w: 5, d: 6 }, door: { wall: 'south', offset: 0.3, width: 0.9 },
        items: [['Kasur double', 3.3, 0, 0], ['Lemari pakaian', 1.9, 0, 0], ['Meja belajar', 0, 0, 0], ['Kursi', 0.4, 0.7, 0],
          ['Sofa 2 dudukan', 0.2, 2.6, 90], ['Meja kopi', 1.35, 2.95, 90], ['Rak TV', 2.7, 2.6, 90],
          ['Kompor + meja dapur', 3.5, 5.4, 0], ['Kulkas', 4.3, 4.6, 0], ['Meja makan', 0.3, 4.9, 0]] },
    };
    const p = P[name];
    if (!p) return null;
    return {
      name: p.name, room: { ...p.room }, door: { ...p.door },
      items: p.items.map(([n, x, y, rot]) => makeItem(CATALOG.find((c) => c.name === n), x, y, rot)),
    };
  }

  return { CATALOG, makeItem, rectOf, overlaps, overlapArea, outOfBounds, findCollisions,
    gapBetween, narrowGaps, snap, clampInside, findFreeSpot, doorCells, walkability,
    stats, verdict, parseLayout, toCSV, preset, round2, clamp };
});
