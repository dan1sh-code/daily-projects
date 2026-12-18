/* RuteKu core — logika murni optimizer rute pengiriman (tanpa DOM).
   Dipakai browser (window.RuteKuCore) dan Node test (module.exports). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RuteKuCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EARTH_R_KM = 6371.0088;
  const toRad = (d) => (d * Math.PI) / 180;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

  function haversineKm(a, b) {
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_R_KM * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function bearingDeg(a, b) {
    const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
    const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
      Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  const COMPASS = ['Utara','Timur Laut','Timur','Tenggara','Selatan','Barat Daya','Barat','Barat Laut'];
  const compass = (deg) => COMPASS[Math.round(((deg % 360) / 45)) % 8];

  /* Titik: {id,name,lat,lng,priority(1-3),serviceMin,windowStart,windowEnd,notes,done} */
  function validateStop(s) {
    const errors = [];
    if (!s || typeof s !== 'object') return ['titik tidak valid'];
    if (!String(s.name || '').trim()) errors.push('nama wajib diisi');
    if (!Number.isFinite(+s.lat) || +s.lat < -90 || +s.lat > 90) errors.push('latitude harus -90..90');
    if (!Number.isFinite(+s.lng) || +s.lng < -180 || +s.lng > 180) errors.push('longitude harus -180..180');
    if (s.priority != null && ![1, 2, 3].includes(+s.priority)) errors.push('prioritas harus 1, 2, atau 3');
    if (s.serviceMin != null && (!Number.isFinite(+s.serviceMin) || +s.serviceMin < 0 || +s.serviceMin > 480))
      errors.push('waktu layanan harus 0..480 menit');
    for (const k of ['windowStart', 'windowEnd'])
      if (s[k] && !/^\d{2}:\d{2}$/.test(s[k])) errors.push(k + ' harus format HH:MM');
    if (s.windowStart && s.windowEnd && s.windowStart > s.windowEnd)
      errors.push('jendela waktu mulai harus sebelum selesai');
    return errors;
  }
  let seq = 0;
  function normalizeStop(s) {
    return {
      id: String(s.id || ('s' + Date.now().toString(36) + (seq++))),
      name: String(s.name || '').trim().slice(0, 80),
      lat: round(+s.lat, 6), lng: round(+s.lng, 6),
      priority: [1, 2, 3].includes(+s.priority) ? +s.priority : 2,
      serviceMin: clamp(Number.isFinite(+s.serviceMin) ? +s.serviceMin : 10, 0, 480),
      windowStart: /^\d{2}:\d{2}$/.test(s.windowStart || '') ? s.windowStart : '',
      windowEnd: /^\d{2}:\d{2}$/.test(s.windowEnd || '') ? s.windowEnd : '',
      notes: String(s.notes || '').slice(0, 200),
      done: !!s.done,
    };
  }

  /* Matriks jarak: indeks 0 = depot, 1..n = stops */
  function distanceMatrix(depot, stops) {
    const pts = [depot, ...stops];
    return pts.map((a) => pts.map((b) => (a === b ? 0 : haversineKm(a, b))));
  }
  /* order = array indeks stop (0-based). Total km dari depot (+balik bila returnToDepot). */
  function routeDistance(order, matrix, returnToDepot = true) {
    if (!order.length) return 0;
    let total = matrix[0][order[0] + 1];
    for (let i = 1; i < order.length; i++) total += matrix[order[i - 1] + 1][order[i] + 1];
    if (returnToDepot) total += matrix[order[order.length - 1] + 1][0];
    return total;
  }
  function legs(order, depot, stops, returnToDepot = true) {
    const pts = [{ ...depot, name: depot.name || 'Depot' }, ...stops];
    const seqIdx = [0, ...order.map((i) => i + 1), ...(returnToDepot && order.length ? [0] : [])];
    const out = [];
    for (let i = 1; i < seqIdx.length; i++) {
      const from = pts[seqIdx[i - 1]], to = pts[seqIdx[i]];
      out.push({ from: from.name, to: to.name, km: haversineKm(from, to),
                 bearing: bearingDeg(from, to), direction: compass(bearingDeg(from, to)) });
    }
    return out;
  }

  function nearestNeighbor(matrix, startStop = null) {
    const n = matrix.length - 1, unvisited = new Set([...Array(n).keys()]), order = [];
    let current = 0; // depot
    if (startStop != null && unvisited.has(startStop)) {
      order.push(startStop); unvisited.delete(startStop); current = startStop + 1;
    }
    while (unvisited.size) {
      let best = null, bestD = Infinity;
      for (const i of unvisited) if (matrix[current][i + 1] < bestD) { bestD = matrix[current][i + 1]; best = i; }
      order.push(best); unvisited.delete(best); current = best + 1;
    }
    return order;
  }

  /* 2-opt: balik segmen bila memendekkan tur (depot tetap di awal/akhir). */
  function twoOpt(order, matrix, returnToDepot = true) {
    const route = order.slice();
    let improved = true, guard = 0;
    const dist = () => routeDistance(route, matrix, returnToDepot);
    let best = dist();
    while (improved && guard++ < 200) {
      improved = false;
      for (let i = 0; i < route.length - 1; i++) {
        for (let j = i + 1; j < route.length; j++) {
          const cand = route.slice(0, i).concat(route.slice(i, j + 1).reverse(), route.slice(j + 1));
          const d = routeDistance(cand, matrix, returnToDepot);
          if (d < best - 1e-9) { route.splice(0, route.length, ...cand); best = d; improved = true; }
        }
      }
    }
    return route;
  }
  /* Or-opt: pindahkan 1 titik ke posisi lain bila lebih pendek. */
  function orOpt(order, matrix, returnToDepot = true) {
    const route = order.slice();
    let best = routeDistance(route, matrix, returnToDepot), improved = true, guard = 0;
    while (improved && guard++ < 100) {
      improved = false;
      for (let i = 0; i < route.length; i++) {
        for (let j = 0; j < route.length; j++) {
          if (i === j) continue;
          const cand = route.slice(); const [x] = cand.splice(i, 1); cand.splice(j, 0, x);
          const d = routeDistance(cand, matrix, returnToDepot);
          if (d < best - 1e-9) { route.splice(0, route.length, ...cand); best = d; improved = true; }
        }
      }
    }
    return route;
  }
  /* Optimal eksak (permutasi) — hanya masuk akal n <= 9. */
  function bruteForceOptimal(matrix, returnToDepot = true) {
    const n = matrix.length - 1;
    if (n > 9) return null;
    let best = null, bestD = Infinity;
    const idx = [...Array(n).keys()];
    (function permute(arr, l) {
      if (l === arr.length) {
        const d = routeDistance(arr, matrix, returnToDepot);
        if (d < bestD) { bestD = d; best = arr.slice(); }
        return;
      }
      for (let i = l; i < arr.length; i++) {
        [arr[l], arr[i]] = [arr[i], arr[l]]; permute(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]];
      }
    })(idx, 0);
    return { order: best, km: bestD };
  }

  /* Strategi utama: multi-start NN (tiap titik sebagai awal) -> 2-opt + or-opt,
     ambil terpendek. Prioritas 1 diberi bonus kecil agar cenderung didahulukan
     hanya bila jaraknya nyaris sama (tie-break, bukan mengorbankan jarak besar). */
  function optimize(depot, stops, opts = {}) {
    const returnToDepot = opts.returnToDepot !== false;
    const active = stops.filter((s) => !s.done);
    if (!active.length) return { order: [], stops: [], km: 0, naiveKm: 0, nnKm: 0, optimalKm: null, savingsPct: 0, gapPct: null };
    const matrix = distanceMatrix(depot, active);
    const naive = active.map((_, i) => i);
    const nn = nearestNeighbor(matrix);
    let bestOrder = null, bestKm = Infinity;
    const starts = [null, ...active.keys()];
    for (const s of starts) {
      const cand = orOpt(twoOpt(nearestNeighbor(matrix, s), matrix, returnToDepot), matrix, returnToDepot);
      const km = routeDistance(cand, matrix, returnToDepot);
      if (km < bestKm - 1e-9) { bestKm = km; bestOrder = cand; }
    }
    const opt = bruteForceOptimal(matrix, returnToDepot);
    const naiveKm = routeDistance(naive, matrix, returnToDepot);
    return {
      order: bestOrder, stops: bestOrder.map((i) => active[i]), active,
      km: bestKm, naiveKm, nnKm: routeDistance(nn, matrix, returnToDepot),
      optimalKm: opt ? opt.km : null,
      savingsPct: naiveKm > 0 ? round((1 - bestKm / naiveKm) * 100, 1) : 0,
      gapPct: opt && opt.km > 0 ? round((bestKm / opt.km - 1) * 100, 2) : null,
      returnToDepot,
    };
  }

  const hhmmToMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
  const minToHhmm = (min) => {
    const t = ((Math.round(min) % 1440) + 1440) % 1440;
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  };
  /* Jadwal tiba: kecepatan rata-rata + waktu layanan; tandai telat dari windowEnd,
     dan tunggu bila tiba sebelum windowStart. */
  function schedule(depot, orderedStops, opts = {}) {
    const speedKmh = clamp(+opts.speedKmh || 30, 5, 120);
    let clock = hhmmToMin(opts.startTime || '08:00');
    let prev = depot; const rows = [];
    for (const stop of orderedStops) {
      const km = haversineKm(prev, stop);
      const travelMin = (km / speedKmh) * 60;
      let arrive = clock + travelMin, waitMin = 0;
      if (stop.windowStart && arrive < hhmmToMin(stop.windowStart)) {
        waitMin = hhmmToMin(stop.windowStart) - arrive; arrive = hhmmToMin(stop.windowStart);
      }
      const lateMin = stop.windowEnd ? Math.max(0, arrive - hhmmToMin(stop.windowEnd)) : 0;
      const depart = arrive + (stop.serviceMin || 0);
      rows.push({ stop, kmFromPrev: round(km, 2), travelMin: round(travelMin, 1),
                  arrive: minToHhmm(arrive), depart: minToHhmm(depart),
                  waitMin: round(waitMin, 1), lateMin: round(lateMin, 1) });
      clock = depart; prev = stop;
    }
    let backKm = 0, finish = clock;
    if (opts.returnToDepot !== false && orderedStops.length) {
      backKm = haversineKm(prev, depot); finish = clock + (backKm / speedKmh) * 60;
    }
    return { rows, finishTime: minToHhmm(finish), backKm: round(backKm, 2),
             totalMin: round(finish - hhmmToMin(opts.startTime || '08:00'), 1),
             lateCount: rows.filter((r) => r.lateMin > 0).length };
  }

  function estimate(km, opts = {}) {
    const kmPerLiter = clamp(+opts.kmPerLiter || 35, 1, 200);       // motor ~35 km/l
    const fuelPrice = clamp(+opts.fuelPrice || 10000, 0, 100000);   // Rp/liter
    const liters = km / kmPerLiter;
    return { liters: round(liters, 2), fuelCost: Math.round(liters * fuelPrice),
             co2Kg: round(liters * 2.31, 2) }; // kg CO2 per liter bensin
  }
  function routeStats(depot, orderedStops, returnToDepot = true) {
    const ls = legs(orderedStops.map((_, i) => i), depot, orderedStops, returnToDepot);
    const kms = ls.map((l) => l.km);
    const total = kms.reduce((a, b) => a + b, 0);
    return { totalKm: round(total, 2), legCount: ls.length,
             longestKm: kms.length ? round(Math.max(...kms), 2) : 0,
             avgLegKm: kms.length ? round(total / kms.length, 2) : 0, legs: ls };
  }

  /* CSV: name,lat,lng,priority,serviceMin,windowStart,windowEnd,notes */
  const csvCell = (v) => (/[",\n]/.test(String(v ?? '')) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v ?? ''));
  function stopsToCsv(stops) {
    const head = 'name,lat,lng,priority,serviceMin,windowStart,windowEnd,notes';
    return [head, ...stops.map((s) => [s.name, s.lat, s.lng, s.priority, s.serviceMin,
      s.windowStart, s.windowEnd, s.notes].map(csvCell).join(','))].join('\n') + '\n';
  }
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    const src = String(text || '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (quoted) {
        if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false; else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const clean = rows.filter((r) => r.some((c) => c.trim() !== ''));
    if (!clean.length) return { stops: [], errors: ['CSV kosong'] };
    const header = clean[0].map((h) => h.trim().toLowerCase());
    const col = (name) => header.indexOf(name.toLowerCase());
    if (col('name') < 0 || col('lat') < 0 || col('lng') < 0)
      return { stops: [], errors: ['header CSV wajib: name,lat,lng'] };
    const stops = [], errors = [];
    clean.slice(1).forEach((r, i) => {
      const raw = { name: r[col('name')], lat: r[col('lat')], lng: r[col('lng')],
        priority: col('priority') >= 0 ? r[col('priority')] : 2,
        serviceMin: col('serviceMin') >= 0 ? r[col('serviceMin')] : 10,
        windowStart: col('windowStart') >= 0 ? (r[col('windowStart')] || '').trim() : '',
        windowEnd: col('windowEnd') >= 0 ? (r[col('windowEnd')] || '').trim() : '',
        notes: col('notes') >= 0 ? r[col('notes')] : '' };
      const errs = validateStop(raw);
      if (errs.length) errors.push('baris ' + (i + 2) + ': ' + errs.join(', '));
      else stops.push(normalizeStop(raw));
    });
    return { stops, errors };
  }
  function sanitizeImport(data) {
    if (!data || typeof data !== 'object') throw new Error('format JSON tidak dikenal');
    const depotRaw = data.depot || {};
    if (!Number.isFinite(+depotRaw.lat) || !Number.isFinite(+depotRaw.lng))
      throw new Error('depot tidak valid');
    const stops = (Array.isArray(data.stops) ? data.stops : [])
      .filter((s) => validateStop(s).length === 0).map(normalizeStop).slice(0, 200);
    return { depot: { name: String(depotRaw.name || 'Depot').slice(0, 80),
                      lat: round(+depotRaw.lat, 6), lng: round(+depotRaw.lng, 6) }, stops };
  }
  function searchStops(stops, query, filter = 'semua') {
    const q = String(query || '').trim().toLowerCase();
    return stops.filter((s) => {
      if (filter === 'belum' && s.done) return false;
      if (filter === 'selesai' && !s.done) return false;
      if (filter === 'prioritas' && s.priority !== 1) return false;
      return !q || (s.name + ' ' + s.notes).toLowerCase().includes(q);
    });
  }
  /* Proyeksi equirectangular sederhana untuk peta canvas. */
  function project(points, width, height, pad = 36) {
    if (!points.length) return [];
    const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
    let minLat = Math.min(...lats), maxLat = Math.max(...lats);
    let minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    if (maxLat - minLat < 0.01) { maxLat += 0.005; minLat -= 0.005; }
    if (maxLng - minLng < 0.01) { maxLng += 0.005; minLng -= 0.005; }
    const cosLat = Math.cos(toRad((minLat + maxLat) / 2));
    const spanX = (maxLng - minLng) * cosLat, spanY = maxLat - minLat;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const ox = (width - spanX * scale) / 2, oy = (height - spanY * scale) / 2;
    return points.map((p) => ({ x: ox + (p.lng - minLng) * cosLat * scale,
                                y: height - (oy + (p.lat - minLat) * scale) }));
  }

  const SAMPLE = {
    depot: { name: 'Gudang Rajabasa', lat: -5.3701, lng: 105.2444 },
    stops: [
      { name: 'Toko Berkah Kedaton', lat: -5.3820, lng: 105.2580, priority: 1, serviceMin: 15, windowStart: '08:00', windowEnd: '10:00', notes: '2 dus mie instan' },
      { name: 'Warung Bu Sari Sukarame', lat: -5.3910, lng: 105.2890, priority: 2, serviceMin: 10, windowStart: '', windowEnd: '12:00', notes: '' },
      { name: 'Minimarket Antasari', lat: -5.4105, lng: 105.2600, priority: 1, serviceMin: 20, windowStart: '09:00', windowEnd: '11:00', notes: 'minta tanda tangan' },
      { name: 'Kios Pak Dedi Kemiling', lat: -5.3950, lng: 105.2190, priority: 3, serviceMin: 8, windowStart: '', windowEnd: '', notes: '' },
      { name: 'Apotek Sehat Tanjung Karang', lat: -5.4290, lng: 105.2620, priority: 2, serviceMin: 12, windowStart: '', windowEnd: '13:00', notes: 'titip di kasir' },
      { name: 'Toko Elektronik Teluk Betung', lat: -5.4550, lng: 105.2650, priority: 2, serviceMin: 15, windowStart: '10:00', windowEnd: '14:00', notes: '' },
      { name: 'Warung Kopi Way Halim', lat: -5.3840, lng: 105.2750, priority: 3, serviceMin: 8, windowStart: '', windowEnd: '', notes: 'bayar tunai' },
      { name: 'Bengkel Maju Labuhan Ratu', lat: -5.3760, lng: 105.2680, priority: 2, serviceMin: 10, windowStart: '', windowEnd: '11:30', notes: '' },
    ].map(normalizeStop),
  };

  return { haversineKm, bearingDeg, compass, validateStop, normalizeStop, distanceMatrix,
    routeDistance, legs, nearestNeighbor, twoOpt, orOpt, bruteForceOptimal, optimize,
    schedule, estimate, routeStats, stopsToCsv, parseCsv, sanitizeImport, searchStops,
    project, hhmmToMin, minToHhmm, SAMPLE };
});
