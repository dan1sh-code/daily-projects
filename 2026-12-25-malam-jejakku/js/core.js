'use strict';
/* JejakKu core — logika geodesi & analitik trek GPS murni (tanpa DOM),
   dipakai browser & node --test.
   Titik trek: { lat, lon, ele|null, t|null } — t = epoch ms.
   Trek: { id, name, activity, notes, createdAt, points[] } */

const R_EARTH = 6371008.8; // radius rata-rata Bumi (m), sama dengan yang dipakai banyak pustaka geodesi
const ACTIVITIES = ['lari', 'sepeda', 'hiking', 'jalan', 'lainnya'];
const COMPASS16 = ['U', 'UTL', 'TL', 'TTL', 'T', 'TTG', 'TG', 'STG',
  'S', 'SBD', 'BD', 'BBD', 'B', 'BBL', 'BL', 'UBL'];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function normalizeLon(lon) {
  let x = ((lon + 540) % 360) - 180;
  if (x === -180 && lon > 0) x = 180;
  return x;
}
function normalizeBearing(deg) { return ((deg % 360) + 360) % 360; }
function compassName(bearing) {
  return COMPASS16[Math.round(normalizeBearing(bearing) / 22.5) % 16];
}
function isValidPoint(p) {
  return !!p && isNum(p.lat) && isNum(p.lon) &&
    p.lat >= -90 && p.lat <= 90 && p.lon >= -180 && p.lon <= 180;
}

/* ---------------- Geodesi dasar (bola) ---------------- */

function haversineM(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(clamp(Math.sqrt(s), 0, 1));
}

function bearingDeg(a, b) {
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLon);
  return normalizeBearing(toDeg(Math.atan2(y, x)));
}
/* Bearing saat tiba di b (arah gerak di ujung), bukan bearing balik. */
function finalBearingDeg(a, b) {
  return normalizeBearing(bearingDeg(b, a) + 180);
}

function destinationPoint(start, bearing, distanceM) {
  const d = distanceM / R_EARTH;
  const br = toRad(bearing);
  const lat1 = toRad(start.lat);
  const lon1 = toRad(start.lon);
  const lat2 = Math.asin(clamp(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br), -1, 1));
  const lon2 = lon1 + Math.atan2(
    Math.sin(br) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: toDeg(lat2), lon: normalizeLon(toDeg(lon2)) };
}

function midpoint(a, b) {
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const bx = Math.cos(lat2) * Math.cos(dLon);
  const by = Math.cos(lat2) * Math.sin(dLon);
  const lat3 = Math.atan2(Math.sin(lat1) + Math.sin(lat2),
    Math.sqrt((Math.cos(lat1) + bx) ** 2 + by ** 2));
  const lon3 = toRad(a.lon) + Math.atan2(by, Math.cos(lat1) + bx);
  return { lat: toDeg(lat3), lon: normalizeLon(toDeg(lon3)) };
}

/* Jarak tegak lurus titik p dari lingkaran besar a->b (bertanda). */
function crossTrackM(p, a, b) {
  const d13 = haversineM(a, p) / R_EARTH;
  const t13 = toRad(bearingDeg(a, p));
  const t12 = toRad(bearingDeg(a, b));
  return Math.asin(clamp(Math.sin(d13) * Math.sin(t13 - t12), -1, 1)) * R_EARTH;
}
/* Jarak sepanjang jalur a->b sampai proyeksi p. */
function alongTrackM(p, a, b) {
  const d13 = haversineM(a, p) / R_EARTH;
  const xt = crossTrackM(p, a, b) / R_EARTH;
  const cos = clamp(Math.cos(d13) / Math.max(Math.cos(xt), 1e-12), -1, 1);
  return Math.acos(cos) * R_EARTH;
}

/* Geser titik sejauh meter ke timur/utara (aproksimasi lokal, untuk data contoh & proyeksi). */
function offsetPoint(p, eastM, northM) {
  const lat = p.lat + toDeg(northM / R_EARTH);
  const lon = p.lon + toDeg(eastM / (R_EARTH * Math.max(Math.cos(toRad(p.lat)), 1e-6)));
  return { lat, lon: normalizeLon(lon) };
}
/* Proyeksi equirectangular lokal di sekitar origin -> meter timur/utara. */
function projectLocal(p, origin) {
  return {
    x: toRad(normalizeLon(p.lon - origin.lon)) * R_EARTH * Math.cos(toRad(origin.lat)),
    y: toRad(p.lat - origin.lat) * R_EARTH,
  };
}

/* ---------------- Pembersihan & turunan titik ---------------- */

function normalizePoint(p) {
  if (!isValidPoint(p)) return null;
  return {
    lat: p.lat,
    lon: p.lon,
    ele: isNum(p.ele) ? p.ele : null,
    t: isNum(p.t) ? p.t : null,
  };
}

/* Buang titik tidak valid dan duplikat berurutan (<0,5 m dan waktu sama/tidak ada).
   Urutan TIDAK diurutkan ulang: urutan rekaman adalah urutan perjalanan. */
function cleanPoints(raw) {
  const points = [];
  let dropped = 0;
  for (const item of Array.isArray(raw) ? raw : []) {
    const p = normalizePoint(item);
    if (!p) { dropped++; continue; }
    const prev = points[points.length - 1];
    if (prev && haversineM(prev, p) < 0.5 && (p.t === null || prev.t === null || p.t === prev.t)) {
      dropped++;
      continue;
    }
    points.push(p);
  }
  return { points, dropped };
}

function cumulativeDistances(points) {
  const out = new Array(points.length).fill(0);
  for (let i = 1; i < points.length; i++) {
    out[i] = out[i - 1] + haversineM(points[i - 1], points[i]);
  }
  return out;
}

function boundingBox(points) {
  if (!points.length) return null;
  let minLat = Infinity; let maxLat = -Infinity;
  let minLon = Infinity; let maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
  }
  return { minLat, maxLat, minLon, maxLon };
}

/* Rata-rata sferis (vektor satuan) — benar di dekat antimeridian, beda dengan rata-rata naif. */
function centroid(points) {
  if (!points.length) return null;
  let x = 0; let y = 0; let z = 0;
  for (const p of points) {
    const la = toRad(p.lat); const lo = toRad(p.lon);
    x += Math.cos(la) * Math.cos(lo);
    y += Math.cos(la) * Math.sin(lo);
    z += Math.sin(la);
  }
  const hyp = Math.sqrt(x * x + y * y);
  return {
    lat: toDeg(Math.atan2(z, hyp)),
    lon: normalizeLon(toDeg(Math.atan2(y, x))),
  };
}

/* Gain/loss elevasi dengan hysteresis: perubahan kecil di bawah ambang dianggap
   noise GPS dan tidak diakumulasi. Tanpa ini, trek datar bisa "naik" ratusan meter. */
function elevationGainLoss(points, thresholdM = 3) {
  let gain = 0; let loss = 0; let ref = null;
  let minEle = null; let maxEle = null;
  for (const p of points) {
    if (!isNum(p.ele)) continue;
    minEle = minEle === null ? p.ele : Math.min(minEle, p.ele);
    maxEle = maxEle === null ? p.ele : Math.max(maxEle, p.ele);
    if (ref === null) { ref = p.ele; continue; }
    const diff = p.ele - ref;
    if (diff >= thresholdM) { gain += diff; ref = p.ele; }
    else if (diff <= -thresholdM) { loss += -diff; ref = p.ele; }
  }
  return { gain, loss, minEle, maxEle };
}

function smoothElevation(points, windowSize = 5) {
  const w = Math.max(1, windowSize % 2 === 0 ? windowSize + 1 : windowSize);
  const half = Math.floor(w / 2);
  return points.map((p, i) => {
    if (!isNum(p.ele)) return { ...p };
    let sum = 0; let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(points.length - 1, i + half); j++) {
      if (isNum(points[j].ele)) { sum += points[j].ele; n++; }
    }
    return { ...p, ele: n ? sum / n : p.ele };
  });
}

function trackStats(points, opts = {}) {
  const movingSpeed = opts.movingSpeed ?? 0.5; // m/s; di bawah ini dianggap berhenti
  const eleThreshold = opts.eleThreshold ?? 3;
  const pts = points || [];
  const cum = cumulativeDistances(pts);
  const distanceM = cum.length ? cum[cum.length - 1] : 0;
  const timed = pts.filter((p) => isNum(p.t));
  const durationSec = timed.length >= 2 ? (timed[timed.length - 1].t - timed[0].t) / 1000 : null;

  let movingSec = 0; let maxSpeed = 0; let fastestSeg = null;
  const segSpeeds = [];
  for (let i = 1; i < pts.length; i++) {
    const d = cum[i] - cum[i - 1];
    if (isNum(pts[i].t) && isNum(pts[i - 1].t)) {
      const dt = (pts[i].t - pts[i - 1].t) / 1000;
      if (dt > 0) {
        const v = d / dt;
        segSpeeds.push(v);
        if (v >= movingSpeed) movingSec += dt;
        if (v > maxSpeed) { maxSpeed = v; fastestSeg = i; }
      }
    }
  }
  /* Kecepatan maksimum "jujur": segmen yang kecepatannya >3x median kecepatan
     segmen dianggap lonjakan GPS (teleport sesaat pergi-pulang menghasilkan dua
     segmen mustahil) dan dibuang sebelum mengambil maksimum. */
  const sortedSpeeds = [...segSpeeds].sort((a, b) => a - b);
  const medianSpeed = sortedSpeeds.length
    ? sortedSpeeds[Math.floor(sortedSpeeds.length / 2)] : 0;
  const plausible = segSpeeds.filter((v) => medianSpeed === 0 || v <= medianSpeed * 3);
  const maxSpeedRobust = plausible.length ? Math.max(...plausible) : medianSpeed;

  const ele = elevationGainLoss(pts, eleThreshold);
  const start = pts[0] || null;
  const finish = pts[pts.length - 1] || null;
  const straightM = start && finish && pts.length > 1 ? haversineM(start, finish) : 0;
  return {
    pointCount: pts.length,
    distanceM,
    durationSec,
    movingSec: durationSec === null ? null : movingSec,
    stoppedSec: durationSec === null ? null : Math.max(0, durationSec - movingSec),
    avgSpeed: durationSec > 0 ? distanceM / durationSec : null,
    movingAvgSpeed: movingSec > 0 ? distanceM / movingSec : null,
    maxSpeed,
    maxSpeedRobust,
    fastestSegIndex: fastestSeg,
    eleGain: ele.gain,
    eleLoss: ele.loss,
    minEle: ele.minEle,
    maxEle: ele.maxEle,
    bbox: boundingBox(pts),
    centroid: centroid(pts),
    start, finish,
    straightM,
    /* >1 berarti berliku; trek loop tertutup start≈finish -> Infinity, jadi null. */
    sinuosity: straightM > 50 ? distanceM / straightM : null,
    isLoop: pts.length > 2 && straightM < Math.max(100, distanceM * 0.05),
  };
}

/* Interpolasi titik pada jarak tertentu dari start (lat/lon/ele/waktu linear per segmen). */
function pointAtDistance(points, targetM) {
  if (!points.length) return null;
  const cum = cumulativeDistances(points);
  const total = cum[cum.length - 1];
  const target = clamp(targetM, 0, total);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < target) i++;
  const segLen = cum[i] - cum[i - 1];
  const f = segLen > 0 ? (target - cum[i - 1]) / segLen : 0;
  const a = points[i - 1]; const b = points[i];
  const lerp = (x, y) => (isNum(x) && isNum(y) ? x + (y - x) * f : (isNum(x) ? x : y));
  return {
    lat: a.lat + (b.lat - a.lat) * f,
    lon: a.lon + normalizeLon(b.lon - a.lon) * f,
    ele: lerp(a.ele, b.ele),
    t: lerp(a.t, b.t),
    distanceM: target,
    segmentIndex: i,
  };
}

/* Split per splitM meter (default 1 km) dengan waktu/elevasi terinterpolasi di batas split,
   jadi pace split tidak bergantung pada di mana titik GPS kebetulan jatuh. */
function splits(points, splitM = 1000) {
  if (points.length < 2 || splitM <= 0) return [];
  const cum = cumulativeDistances(points);
  const total = cum[cum.length - 1];
  if (total <= 0) return [];
  const out = [];
  let prevDist = 0;
  let prev = pointAtDistance(points, 0);
  const boundaries = [];
  for (let d = splitM; d < total; d += splitM) boundaries.push(d);
  boundaries.push(total);
  boundaries.forEach((d, idx) => {
    const cur = pointAtDistance(points, d);
    const dist = d - prevDist;
    const dur = isNum(cur.t) && isNum(prev.t) ? (cur.t - prev.t) / 1000 : null;
    out.push({
      index: idx + 1,
      distanceM: dist,
      endDistanceM: d,
      durationSec: dur,
      paceSecPerKm: dur !== null && dist > 0 ? dur / (dist / 1000) : null,
      avgSpeed: dur > 0 ? dist / dur : null,
      eleDelta: isNum(cur.ele) && isNum(prev.ele) ? cur.ele - prev.ele : null,
      partial: dist < splitM - 1,
    });
    prevDist = d;
    prev = cur;
  });
  return out;
}

/* Tanjakan/turunan tercuram pada jendela jarak tertentu (sliding window dua pointer). */
function steepestGrade(points, windowM = 200) {
  const cum = cumulativeDistances(points);
  let bestUp = null; let bestDown = null;
  let j = 0;
  for (let i = 0; i < points.length; i++) {
    if (j < i) j = i;
    while (j < points.length - 1 && cum[j] - cum[i] < windowM) j++;
    const dist = cum[j] - cum[i];
    if (dist < windowM * 0.8) continue;
    if (!isNum(points[i].ele) || !isNum(points[j].ele)) continue;
    const grade = ((points[j].ele - points[i].ele) / dist) * 100;
    const entry = { gradePct: grade, fromM: cum[i], toM: cum[j], eleDelta: points[j].ele - points[i].ele };
    if (!bestUp || grade > bestUp.gradePct) bestUp = entry;
    if (!bestDown || grade < bestDown.gradePct) bestDown = entry;
  }
  return { up: bestUp, down: bestDown };
}

/* Waktu tercepat menempuh jendela jarak (mis. km tercepat) — interpolasi di kedua ujung. */
function fastestWindow(points, windowM = 1000) {
  const cum = cumulativeDistances(points);
  const total = cum.length ? cum[cum.length - 1] : 0;
  if (total < windowM || points.length < 2) return null;
  let best = null;
  const step = Math.max(10, windowM / 50);
  for (let start = 0; start + windowM <= total; start += step) {
    const a = pointAtDistance(points, start);
    const b = pointAtDistance(points, start + windowM);
    if (!isNum(a.t) || !isNum(b.t)) return null;
    const dur = (b.t - a.t) / 1000;
    if (dur > 0 && (!best || dur < best.durationSec)) {
      best = { startM: start, endM: start + windowM, durationSec: dur, paceSecPerKm: dur / (windowM / 1000) };
    }
  }
  return best;
}

/* ---------------- Simplifikasi Douglas–Peucker ----------------
   Bekerja di proyeksi lokal meter supaya toleransi bermakna meter, bukan derajat. */
function simplifyDouglasPeucker(points, toleranceM) {
  if (points.length <= 2 || toleranceM <= 0) return [...points];
  const origin = centroid(points) || points[0];
  const xy = points.map((p) => projectLocal(p, origin));
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    if (hi <= lo + 1) continue;
    const a = xy[lo]; const b = xy[hi];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let maxDist = -1; let maxIdx = -1;
    for (let i = lo + 1; i < hi; i++) {
      let dist;
      if (len2 === 0) {
        dist = Math.hypot(xy[i].x - a.x, xy[i].y - a.y);
      } else {
        dist = Math.abs(dy * xy[i].x - dx * xy[i].y + b.x * a.y - b.y * a.x) / Math.sqrt(len2);
      }
      if (dist > maxDist) { maxDist = dist; maxIdx = i; }
    }
    if (maxDist > toleranceM) {
      keep[maxIdx] = true;
      stack.push([lo, maxIdx], [maxIdx, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function simplifyReport(points, toleranceM) {
  const simplified = simplifyDouglasPeucker(points, toleranceM);
  const distOf = (pts) => {
    const c = cumulativeDistances(pts);
    return c.length ? c[c.length - 1] : 0;
  };
  const originalM = distOf(points);
  const simplifiedM = distOf(simplified);
  return {
    points: simplified,
    originalCount: points.length,
    simplifiedCount: simplified.length,
    removedPct: points.length ? (1 - simplified.length / points.length) * 100 : 0,
    originalM,
    simplifiedM,
    distanceKeptPct: originalM > 0 ? (simplifiedM / originalM) * 100 : 100,
  };
}

/* ---------------- Geofence ---------------- */

function pointInPolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lon; const yi = polygon[i].lat;
    const xj = polygon[j].lon; const yj = polygon[j].lat;
    const crosses = (yi > p.lat) !== (yj > p.lat) &&
      p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function polygonAreaM2(polygon) {
  if (polygon.length < 3) return 0;
  const origin = centroid(polygon);
  const xy = polygon.map((p) => projectLocal(p, origin));
  let sum = 0;
  for (let i = 0; i < xy.length; i++) {
    const a = xy[i]; const b = xy[(i + 1) % xy.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum / 2);
}

/* Statistik trek terhadap zona: predikat inside(point). Jarak/waktu di dalam zona
   dihitung per segmen memakai titik tengah segmen sebagai wakil. */
function trackInZone(points, insideFn) {
  let insidePoints = 0; let entries = 0; let wasInside = false;
  let distanceInsideM = 0; let timeInsideSec = 0; let hasTime = false;
  points.forEach((p, i) => {
    const inside = insideFn(p);
    if (inside) insidePoints++;
    if (inside && !wasInside && i > 0) entries++;
    wasInside = inside;
    if (i > 0) {
      const prev = points[i - 1];
      const mid = { lat: (prev.lat + p.lat) / 2, lon: (prev.lon + p.lon) / 2 };
      if (insideFn(mid)) {
        distanceInsideM += haversineM(prev, p);
        if (isNum(prev.t) && isNum(p.t)) {
          timeInsideSec += Math.max(0, (p.t - prev.t) / 1000);
          hasTime = true;
        }
      }
    }
  });
  const total = cumulativeDistances(points);
  const totalM = total.length ? total[total.length - 1] : 0;
  return {
    insidePoints,
    totalPoints: points.length,
    entries,
    distanceInsideM,
    distanceInsidePct: totalM > 0 ? (distanceInsideM / totalM) * 100 : 0,
    timeInsideSec: hasTime ? timeInsideSec : null,
  };
}
const circleZone = (center, radiusM) => (p) => haversineM(center, p) <= radiusM;
const polygonZone = (polygon) => (p) => pointInPolygon(p, polygon);

/* ---------------- Parser GPX / CSV ---------------- */

function decodeXmlEntities(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Parser GPX toleran: trkpt/rtept/wpt, atribut lat/lon urutan bebas,
   anak <ele>/<time> opsional, namespace diabaikan. Tanpa DOMParser supaya bisa diuji di Node. */
function parseGPX(text) {
  const src = String(text || '');
  if (!/<gpx[\s>]/i.test(src)) return null;
  const nameMatch = /<trk>[\s\S]*?<name>([\s\S]*?)<\/name>/i.exec(src) ||
    /<metadata>[\s\S]*?<name>([\s\S]*?)<\/name>/i.exec(src) ||
    /<name>([\s\S]*?)<\/name>/i.exec(src);
  const name = nameMatch ? decodeXmlEntities(nameMatch[1].trim()) : '';
  const points = [];
  const ptRe = /<(?:trkpt|rtept|wpt)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|rtept|wpt)>|<(?:trkpt|rtept|wpt)\b([^>]*)\/>/gi;
  let m;
  while ((m = ptRe.exec(src)) !== null) {
    const attrs = m[1] || m[3] || '';
    const body = m[2] || '';
    const latM = /\blat\s*=\s*"([^"]+)"/i.exec(attrs) || /\blat\s*=\s*'([^']+)'/i.exec(attrs);
    const lonM = /\blon\s*=\s*"([^"]+)"/i.exec(attrs) || /\blon\s*=\s*'([^']+)'/i.exec(attrs);
    if (!latM || !lonM) continue;
    const eleM = /<ele>([^<]+)<\/ele>/i.exec(body);
    const timeM = /<time>([^<]+)<\/time>/i.exec(body);
    const t = timeM ? Date.parse(timeM[1].trim()) : NaN;
    points.push({
      lat: parseFloat(latM[1]),
      lon: parseFloat(lonM[1]),
      ele: eleM ? parseFloat(eleM[1]) : null,
      t: Number.isFinite(t) ? t : null,
    });
  }
  const cleaned = cleanPoints(points);
  if (cleaned.points.length < 2) return null;
  return { name, points: cleaned.points, dropped: cleaned.dropped };
}

const LAT_HEADERS = ['lat', 'latitude', 'lintang', 'y'];
const LON_HEADERS = ['lon', 'lng', 'long', 'longitude', 'bujur', 'x'];
const ELE_HEADERS = ['ele', 'elevation', 'alt', 'altitude', 'ketinggian', 'elevasi'];
const TIME_HEADERS = ['time', 'timestamp', 'waktu', 'datetime', 'date', 'tanggal'];

function splitCsvLine(line, delim) {
  const out = [];
  let cur = ''; let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuote = false;
      else cur += ch;
    } else if (ch === '"') inQuote = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/* CSV trek: pemisah , ; atau tab terdeteksi dari baris header; desimal koma
   didukung bila pemisahnya ; (kebiasaan spreadsheet Indonesia). */
function parseCSVTrack(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return null;
  const headerLine = lines[0];
  const delim = [';', '\t', ','].reduce((best, d) =>
    (headerLine.split(d).length > headerLine.split(best).length ? d : best), ',');
  const headers = splitCsvLine(headerLine, delim).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const idx = (names) => headers.findIndex((h) => names.includes(h));
  const iLat = idx(LAT_HEADERS); const iLon = idx(LON_HEADERS);
  const iEle = idx(ELE_HEADERS); const iTime = idx(TIME_HEADERS);
  if (iLat < 0 || iLon < 0) return null;
  const num = (s) => {
    if (s === undefined || s === '') return NaN;
    return parseFloat(delim === ';' ? s.replace(',', '.') : s);
  };
  const points = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line, delim);
    const tRaw = iTime >= 0 ? cells[iTime] : '';
    const t = tRaw ? Date.parse(tRaw) : NaN;
    points.push({
      lat: num(cells[iLat]),
      lon: num(cells[iLon]),
      ele: iEle >= 0 && Number.isFinite(num(cells[iEle])) ? num(cells[iEle]) : null,
      t: Number.isFinite(t) ? t : null,
    });
  }
  const cleaned = cleanPoints(points);
  if (cleaned.points.length < 2) return null;
  return { name: '', points: cleaned.points, dropped: cleaned.dropped };
}

/* Deteksi format otomatis dari isi teks: GPX / JSON koleksi / CSV. */
function parseAnyTrackText(text) {
  const src = String(text || '').trim();
  if (!src) return null;
  if (src.startsWith('<')) {
    const g = parseGPX(src);
    return g ? { kind: 'gpx', ...g } : null;
  }
  if (src.startsWith('{') || src.startsWith('[')) {
    try {
      const data = JSON.parse(src);
      const tracks = validateCollection(data);
      if (tracks && tracks.length) return { kind: 'json', tracks };
      const single = validateTrack(data);
      if (single) return { kind: 'json', tracks: [single] };
    } catch (e) { /* lanjut ke CSV */ }
    return null;
  }
  const c = parseCSVTrack(src);
  return c ? { kind: 'csv', ...c } : null;
}

/* ---------------- Ekspor ---------------- */

function toGPX(track) {
  const pts = track.points.map((p) => {
    const ele = isNum(p.ele) ? `\n        <ele>${p.ele.toFixed(1)}</ele>` : '';
    const time = isNum(p.t) ? `\n        <time>${new Date(p.t).toISOString()}</time>` : '';
    return `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${ele}${time}\n      </trkpt>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="JejakKu" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${escapeXml(track.name)}</name></metadata>
  <trk>
    <name>${escapeXml(track.name)}</name>
    <type>${escapeXml(track.activity)}</type>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

function toCSV(track) {
  const rows = ['lat,lon,ele,time'];
  for (const p of track.points) {
    rows.push([
      p.lat.toFixed(7), p.lon.toFixed(7),
      isNum(p.ele) ? p.ele.toFixed(1) : '',
      isNum(p.t) ? new Date(p.t).toISOString() : '',
    ].join(','));
  }
  return rows.join('\n') + '\n';
}

/* ---------------- Validasi & koleksi ---------------- */

let idCounter = 0;
function makeId(now = Date.now()) {
  idCounter = (idCounter + 1) % 100000;
  return `trk-${now.toString(36)}-${idCounter.toString(36)}`;
}

function validateTrack(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const cleaned = cleanPoints(obj.points);
  if (cleaned.points.length < 2) return null;
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : makeId(),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : 'Trek tanpa nama',
    activity: ACTIVITIES.includes(obj.activity) ? obj.activity : 'lainnya',
    notes: typeof obj.notes === 'string' ? obj.notes.slice(0, 160) : '',
    createdAt: isNum(obj.createdAt) ? obj.createdAt : Date.now(),
    points: cleaned.points,
  };
}

function validateCollection(data) {
  const arr = Array.isArray(data) ? data : (data && Array.isArray(data.tracks) ? data.tracks : null);
  if (!arr) return null;
  const tracks = arr.map(validateTrack).filter(Boolean);
  return tracks.length ? tracks : null;
}

function searchTracks(tracks, query, activity, sort) {
  const q = String(query || '').trim().toLowerCase();
  const filtered = (tracks || []).filter((tr) => {
    if (activity && tr.activity !== activity) return false;
    if (!q) return true;
    const hay = `${tr.name} ${tr.notes} ${tr.activity}`.toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  });
  const withStats = filtered.map((tr) => ({ tr, stats: trackStats(tr.points) }));
  if (sort === 'jarak') withStats.sort((a, b) => b.stats.distanceM - a.stats.distanceM);
  else if (sort === 'gain') withStats.sort((a, b) => b.stats.eleGain - a.stats.eleGain);
  else if (sort === 'nama') withStats.sort((a, b) => a.tr.name.localeCompare(b.tr.name));
  else withStats.sort((a, b) => b.tr.createdAt - a.tr.createdAt);
  return withStats.map((x) => x.tr);
}

function collectionSummary(tracks) {
  let distanceM = 0; let eleGain = 0; let durationSec = 0; let points = 0;
  const byActivity = {};
  for (const tr of tracks || []) {
    const s = trackStats(tr.points);
    distanceM += s.distanceM;
    eleGain += s.eleGain;
    durationSec += s.durationSec || 0;
    points += s.pointCount;
    byActivity[tr.activity] = (byActivity[tr.activity] || 0) + 1;
  }
  return { count: (tracks || []).length, distanceM, eleGain, durationSec, points, byActivity };
}

function compareTracks(a, b) {
  const sa = trackStats(a.points);
  const sb = trackStats(b.points);
  const diff = (x, y) => (isNum(x) && isNum(y) ? x - y : null);
  return {
    a: sa, b: sb,
    distanceDiffM: sa.distanceM - sb.distanceM,
    gainDiffM: sa.eleGain - sb.eleGain,
    durationDiffSec: diff(sa.durationSec, sb.durationSec),
    paceA: sa.durationSec && sa.distanceM ? sa.durationSec / (sa.distanceM / 1000) : null,
    paceB: sb.durationSec && sb.distanceM ? sb.durationSec / (sb.distanceM / 1000) : null,
  };
}

/* ---------------- Insight & format ---------------- */

function fmtDistance(m) {
  if (!isNum(m)) return '–';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2).replace('.', ',')} km`;
}
function fmtDuration(sec) {
  if (!isNum(sec)) return '–';
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(min)}:${pad(ss)}` : `${min}:${pad(ss)}`;
}
function fmtPace(secPerKm) {
  if (!isNum(secPerKm) || secPerKm <= 0) return '–';
  return `${fmtDuration(secPerKm)} /km`;
}
function fmtSpeed(ms) {
  if (!isNum(ms)) return '–';
  return `${(ms * 3.6).toFixed(1).replace('.', ',')} km/j`;
}

function insights(track) {
  const pts = track.points;
  const s = trackStats(pts);
  const out = [];
  out.push(`Jarak total ${fmtDistance(s.distanceM)} dari ${s.pointCount} titik GPS` +
    (s.isLoop ? ' — rute loop, finish kembali dekat start.' : '.'));
  if (s.durationSec) {
    const stoppedPct = s.durationSec > 0 ? (s.stoppedSec / s.durationSec) * 100 : 0;
    out.push(`Waktu bergerak ${fmtDuration(s.movingSec)} dari total ${fmtDuration(s.durationSec)}` +
      (stoppedPct > 15 ? ` — ${stoppedPct.toFixed(0)}% waktu berhenti, cukup banyak.` : '.'));
  } else {
    out.push('Trek tidak punya cap waktu, jadi pace dan kecepatan tidak bisa dihitung.');
  }
  if (s.maxEle !== null) {
    out.push(`Gain elevasi ${Math.round(s.eleGain)} m, turun ${Math.round(s.eleLoss)} m ` +
      `(ambang noise 3 m), titik tertinggi ${Math.round(s.maxEle)} mdpl.`);
  }
  const grade = steepestGrade(pts, 200);
  if (grade.up && grade.up.gradePct > 3) {
    out.push(`Tanjakan tercuram ${grade.up.gradePct.toFixed(1).replace('.', ',')}% ` +
      `di km ${(grade.up.fromM / 1000).toFixed(2).replace('.', ',')}–${(grade.up.toM / 1000).toFixed(2).replace('.', ',')}.`);
  }
  const fast = fastestWindow(pts, 1000);
  if (fast) {
    out.push(`Km tercepat ${fmtPace(fast.paceSecPerKm)} mulai di km ` +
      `${(fast.startM / 1000).toFixed(2).replace('.', ',')}.`);
  }
  const sp = splits(pts).filter((x) => !x.partial && x.paceSecPerKm);
  if (sp.length >= 3) {
    const half = Math.floor(sp.length / 2);
    const avg = (arr) => arr.reduce((a, x) => a + x.paceSecPerKm, 0) / arr.length;
    const first = avg(sp.slice(0, half));
    const second = avg(sp.slice(sp.length - half));
    const delta = ((second - first) / first) * 100;
    if (Math.abs(delta) > 3) {
      out.push(delta > 0
        ? `Paruh kedua ${delta.toFixed(0)}% lebih lambat dari paruh pertama (positive split).`
        : `Paruh kedua ${Math.abs(delta).toFixed(0)}% lebih cepat dari paruh pertama (negative split) — pacing rapi.`);
    } else {
      out.push('Pace paruh pertama dan kedua hampir sama — pacing konsisten.');
    }
  }
  if (s.sinuosity && s.sinuosity > 1.4) {
    out.push(`Rute berliku: jarak tempuh ${s.sinuosity.toFixed(2).replace('.', ',')}× jarak lurus start–finish.`);
  }
  const simp = simplifyReport(pts, 10);
  if (simp.removedPct > 30) {
    out.push(`Simplifikasi 10 m membuang ${simp.removedPct.toFixed(0)}% titik ` +
      `sambil mempertahankan ${simp.distanceKeptPct.toFixed(1).replace('.', ',')}% jarak — aman untuk dibagikan.`);
  }
  return out;
}

/* ---------------- Data contoh deterministik ---------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Tiga trek contoh sintetis di sekitar Bandar Lampung (koordinat contoh, bukan data pribadi):
   loop lari, rute sepeda memanjang, dan hiking menanjak. */
function sampleTracks(now = Date.now()) {
  const base = { lat: -5.3971, lon: 105.2668 }; // sekitar Bandar Lampung
  const mk = (name, activity, notes, points, daysAgo) => validateTrack({
    name, activity, notes, points, createdAt: now - daysAgo * 86400000,
  });

  // 1) Loop lari ~5 km: elips berliku, elevasi bergelombang, pace bervariasi.
  const rnd1 = mulberry32(42);
  const runPts = [];
  let t1 = now - 2 * 86400000;
  const N1 = 160;
  for (let i = 0; i <= N1; i++) {
    const ang = (i / N1) * Math.PI * 2;
    const wobble = 1 + 0.12 * Math.sin(ang * 3) + 0.05 * Math.sin(ang * 7);
    const east = Math.cos(ang) * 950 * wobble;
    const north = Math.sin(ang) * 620 * wobble;
    const p = offsetPoint(base, east, north);
    runPts.push({
      ...p,
      ele: 42 + 14 * Math.sin(ang * 2 + 0.6) + (rnd1() - 0.5) * 1.6,
      t: t1,
    });
    t1 += 13500 + Math.round(Math.sin(ang * 2) * 1800 + rnd1() * 900); // ~13,5 dtk/titik, pace ~6:50/km
  }

  // 2) Sepeda ~18 km ke arah barat laut, jalan berkelok, ada jeda berhenti.
  const rnd2 = mulberry32(7);
  const bikePts = [];
  let t2 = now - 5 * 86400000;
  let east = 0; let north = 0;
  const N2 = 220;
  for (let i = 0; i <= N2; i++) {
    const p = offsetPoint(base, east, north);
    bikePts.push({
      ...p,
      ele: 40 + i * 0.55 + 9 * Math.sin(i / 18) + (rnd2() - 0.5) * 2,
      t: t2,
    });
    east += -58 + Math.sin(i / 9) * 22;
    north += 46 + Math.cos(i / 11) * 20;
    t2 += i === 110 ? 240000 : 11500 + Math.round(rnd2() * 2000); // berhenti 4 menit di tengah
  }

  // 3) Hiking menanjak ~6 km: elevasi naik konsisten ke puncak lalu turun sedikit.
  const rnd3 = mulberry32(99);
  const hikeBase = offsetPoint(base, -9000, 5200);
  const hikePts = [];
  let t3 = now - 9 * 86400000;
  const N3 = 180;
  for (let i = 0; i <= N3; i++) {
    const f = i / N3;
    const p = offsetPoint(hikeBase,
      Math.sin(f * Math.PI * 5) * 420 + f * 2600,
      f * 4300 + Math.cos(f * Math.PI * 4) * 260);
    const ele = f < 0.8
      ? 180 + (f / 0.8) * 640 + (rnd3() - 0.5) * 3
      : 820 - ((f - 0.8) / 0.2) * 90 + (rnd3() - 0.5) * 3;
    hikePts.push({ ...p, ele, t: t3 });
    t3 += 34000 + Math.round(rnd3() * 6000);
  }

  return [
    mk('Lari Pagi Loop Stadion', 'lari', 'Contoh sintetis: loop elips ~5 km', runPts, 2),
    mk('Gowes Barat Laut', 'sepeda', 'Contoh sintetis: ada jeda berhenti 4 menit', bikePts, 5),
    mk('Hiking Puncak Contoh', 'hiking', 'Contoh sintetis: tanjakan konsisten', hikePts, 9),
  ].filter(Boolean);
}

const api = {
  R_EARTH, ACTIVITIES, COMPASS16,
  clamp, toRad, toDeg, normalizeLon, normalizeBearing, compassName, isValidPoint,
  haversineM, bearingDeg, finalBearingDeg, destinationPoint, midpoint,
  crossTrackM, alongTrackM, offsetPoint, projectLocal,
  normalizePoint, cleanPoints, cumulativeDistances, boundingBox, centroid,
  elevationGainLoss, smoothElevation, trackStats, pointAtDistance, splits,
  steepestGrade, fastestWindow, simplifyDouglasPeucker, simplifyReport,
  pointInPolygon, polygonAreaM2, trackInZone, circleZone, polygonZone,
  parseGPX, parseCSVTrack, parseAnyTrackText, toGPX, toCSV,
  validateTrack, validateCollection, searchTracks, collectionSummary, compareTracks,
  fmtDistance, fmtDuration, fmtPace, fmtSpeed, insights,
  mulberry32, sampleTracks, makeId,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.JejakCore = api;
