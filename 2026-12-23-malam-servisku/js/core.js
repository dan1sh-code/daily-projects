'use strict';
/* ServisKu core — pure logic, no DOM. Works in browser (window.ServisCore) and Node (module.exports). */

const DAY = 86400000;

function parseDate(s) {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return d;
}
function fmtDate(d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  return d.toISOString().slice(0, 10);
}
function todayStr(now) { return fmtDate(now ? new Date(now) : new Date()); }
function addDays(dateStr, n) {
  const d = parseDate(dateStr); if (!d) return null;
  return fmtDate(new Date(d.getTime() + n * DAY));
}
function daysBetween(a, b) {
  const da = parseDate(a), db = parseDate(b);
  if (!da || !db) return null;
  return Math.round((db - da) / DAY);
}
function addMonths(dateStr, months) {
  const d = parseDate(dateStr); if (!d) return null;
  const day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return fmtDate(t);
}
function round(n, p) { const f = Math.pow(10, p || 0); return Math.round(n * f) / f; }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function formatRupiah(n) {
  if (!isFinite(n)) return 'Rp0';
  const neg = n < 0; n = Math.abs(Math.round(n));
  return (neg ? '-Rp' : 'Rp') + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
function formatKm(n) {
  if (!isFinite(n)) return '0 km';
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' km';
}

/* ---------- validation ---------- */
function validateFuel(e) {
  const errs = [];
  if (!e || !parseDate(e.date)) errs.push('Tanggal tidak valid.');
  if (!(+e.odometer >= 0)) errs.push('Odometer harus ≥ 0.');
  if (!(+e.liters > 0)) errs.push('Liter harus > 0.');
  if (!(+e.pricePerLiter > 0)) errs.push('Harga per liter harus > 0.');
  return errs;
}
function validateService(e) {
  const errs = [];
  if (!e || !parseDate(e.date)) errs.push('Tanggal tidak valid.');
  if (!(+e.odometer >= 0)) errs.push('Odometer harus ≥ 0.');
  if (!e.title || !String(e.title).trim()) errs.push('Judul servis wajib diisi.');
  if (!(+e.cost >= 0)) errs.push('Biaya harus ≥ 0.');
  return errs;
}
function validateItem(it) {
  const errs = [];
  if (!it || !String(it.name || '').trim()) errs.push('Nama perawatan wajib diisi.');
  const hasKm = +it.intervalKm > 0, hasMo = +it.intervalMonths > 0;
  if (!hasKm && !hasMo) errs.push('Isi interval km dan/atau bulan (minimal satu).');
  if (!parseDate(it.lastDate)) errs.push('Tanggal terakhir dikerjakan tidak valid.');
  if (!(+it.lastOdometer >= 0)) errs.push('Odometer terakhir harus ≥ 0.');
  if (!(+it.estCost >= 0)) errs.push('Estimasi biaya harus ≥ 0.');
  return errs;
}
function validateVehicle(v) {
  const errs = [];
  if (!v || !String(v.name || '').trim()) errs.push('Nama kendaraan wajib diisi.');
  if (!(+v.tankCapacity > 0)) errs.push('Kapasitas tangki harus > 0.');
  if (!(+v.currentOdometer >= 0)) errs.push('Odometer saat ini harus ≥ 0.');
  return errs;
}

/* ---------- fuel: full-to-full consumption ----------
   Only intervals bounded by two "full tank" fills give an exact consumption:
   liters added at the closing fill (plus any partial fills in between)
   divided into the distance travelled. Partial fills accumulate. */
function fuelIntervals(logs) {
  const sorted = [...(logs || [])]
    .filter(e => parseDate(e.date) && +e.odometer >= 0 && +e.liters > 0)
    .sort((a, b) => (+a.odometer - +b.odometer) || (a.date < b.date ? -1 : 1));
  const out = [];
  let anchor = null, pendingLiters = 0, pendingCost = 0, fills = 0;
  for (const e of sorted) {
    const cost = +e.liters * +e.pricePerLiter;
    if (!anchor) {
      if (e.fullTank) { anchor = e; pendingLiters = 0; pendingCost = 0; fills = 0; }
      continue;
    }
    pendingLiters += +e.liters; pendingCost += cost; fills++;
    if (e.fullTank) {
      const dist = +e.odometer - +anchor.odometer;
      if (dist > 0 && pendingLiters > 0) {
        out.push({
          fromDate: anchor.date, toDate: e.date,
          fromOdo: +anchor.odometer, toOdo: +e.odometer,
          distanceKm: dist, liters: round(pendingLiters, 3),
          kmPerLiter: round(dist / pendingLiters, 2),
          litersPer100Km: round(pendingLiters / dist * 100, 2),
          cost: Math.round(pendingCost),
          costPerKm: round(pendingCost / dist, 1),
          fills,
          days: daysBetween(anchor.date, e.date),
        });
      }
      anchor = e; pendingLiters = 0; pendingCost = 0; fills = 0;
    }
  }
  return out;
}

function fuelStats(logs) {
  const intervals = fuelIntervals(logs);
  const all = [...(logs || [])].filter(e => parseDate(e.date));
  const totalLiters = all.reduce((s, e) => s + (+e.liters || 0), 0);
  const totalCost = all.reduce((s, e) => s + (+e.liters || 0) * (+e.pricePerLiter || 0), 0);
  if (!intervals.length) {
    return { intervals, count: all.length, totalLiters: round(totalLiters, 2), totalCost: Math.round(totalCost),
      avgKmPerLiter: null, bestKmPerLiter: null, worstKmPerLiter: null, medianKmPerLiter: null,
      trendPerInterval: null, anomalies: [], totalDistanceKm: 0 };
  }
  const kpls = intervals.map(i => i.kmPerLiter);
  const dist = intervals.reduce((s, i) => s + i.distanceKm, 0);
  const lit = intervals.reduce((s, i) => s + i.liters, 0);
  const med = median(kpls);
  // anomaly: >15% away from median (needs at least 4 intervals to judge)
  const anomalies = intervals.length >= 4
    ? intervals.filter(i => Math.abs(i.kmPerLiter - med) / med > 0.15)
        .map(i => ({ toDate: i.toDate, kmPerLiter: i.kmPerLiter, deviationPct: round((i.kmPerLiter - med) / med * 100, 1) }))
    : [];
  // linear trend of km/L across intervals
  let trend = null;
  if (intervals.length >= 3) {
    const reg = linearRegression(intervals.map((_, i) => i), kpls);
    trend = reg ? round(reg.slope, 3) : null;
  }
  return {
    intervals, count: all.length,
    totalLiters: round(totalLiters, 2), totalCost: Math.round(totalCost),
    avgKmPerLiter: round(dist / lit, 2),          // distance-weighted, not mean of ratios
    bestKmPerLiter: Math.max(...kpls), worstKmPerLiter: Math.min(...kpls),
    medianKmPerLiter: round(med, 2), trendPerInterval: trend, anomalies,
    totalDistanceKm: dist,
    avgCostPerKm: round(intervals.reduce((s, i) => s + i.cost, 0) / dist, 1),
  };
}

/* ---------- usage rate: odometer vs time regression ---------- */
function linearRegression(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  if (sxx === 0) return null;
  const slope = sxy / sxx, intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

/* readings: [{date, odometer}] from fuel + service + vehicle current */
function usageRate(readings) {
  const pts = [...(readings || [])]
    .filter(r => parseDate(r.date) && +r.odometer >= 0)
    .sort((a, b) => a.date < b.date ? -1 : 1);
  // drop odometer regressions (typos / replaced speedometer) keeping max-so-far monotone
  const clean = []; let maxOdo = -Infinity, dropped = 0;
  for (const p of pts) {
    if (+p.odometer < maxOdo - 100) { dropped++; continue; } // >100 km backwards = typo, small jitter is kept
    maxOdo = +p.odometer; clean.push(p);
  }
  if (clean.length < 2) return { kmPerDay: null, kmPerWeek: null, kmPerMonth: null, r2: null, points: clean.length, dropped, spanDays: 0 };
  const t0 = parseDate(clean[0].date).getTime();
  const xs = clean.map(p => (parseDate(p.date).getTime() - t0) / DAY);
  const ys = clean.map(p => +p.odometer);
  const reg = linearRegression(xs, ys);
  const span = xs[xs.length - 1];
  // fallback to endpoints if regression slope is nonsensical
  let kmPerDay = reg && reg.slope > 0 ? reg.slope : (span > 0 ? (ys[ys.length - 1] - ys[0]) / span : null);
  if (kmPerDay !== null && !(kmPerDay > 0)) kmPerDay = null;
  return {
    kmPerDay: kmPerDay === null ? null : round(kmPerDay, 2),
    kmPerWeek: kmPerDay === null ? null : round(kmPerDay * 7, 1),
    kmPerMonth: kmPerDay === null ? null : round(kmPerDay * 30.44, 0),
    r2: reg ? round(reg.r2, 3) : null,
    points: clean.length, dropped, spanDays: span,
    firstDate: clean[0].date, lastDate: clean[clean.length - 1].date,
  };
}
function predictOdometer(currentOdo, kmPerDay, daysAhead) {
  if (!(kmPerDay > 0)) return null;
  return Math.round(currentOdo + kmPerDay * daysAhead);
}
function predictDateForOdometer(currentOdo, targetOdo, kmPerDay, today) {
  if (!(kmPerDay > 0) || !parseDate(today)) return null;
  const days = Math.ceil((targetOdo - currentOdo) / kmPerDay);
  return addDays(today, days);
}

/* ---------- maintenance status: whichever comes first (km or time) ---------- */
function maintenanceStatus(item, ctx) {
  const { currentOdometer, today, kmPerDay } = ctx;
  const dueOdo = +item.intervalKm > 0 ? +item.lastOdometer + +item.intervalKm : null;
  const dueDateByTime = +item.intervalMonths > 0 ? addMonths(item.lastDate, +item.intervalMonths) : null;
  const dueDateByKm = dueOdo !== null ? predictDateForOdometer(currentOdometer, dueOdo, kmPerDay, today) : null;

  let dueDate = null, basis = null;
  if (dueDateByTime && dueDateByKm) { dueDate = dueDateByTime <= dueDateByKm ? dueDateByTime : dueDateByKm; basis = dueDateByTime <= dueDateByKm ? 'waktu' : 'jarak'; }
  else if (dueDateByTime) { dueDate = dueDateByTime; basis = 'waktu'; }
  else if (dueDateByKm) { dueDate = dueDateByKm; basis = 'jarak'; }

  const kmLeft = dueOdo !== null ? dueOdo - currentOdometer : null;
  const daysLeft = dueDate ? daysBetween(today, dueDate) : null;
  const kmUsedPct = +item.intervalKm > 0 ? clamp((currentOdometer - +item.lastOdometer) / +item.intervalKm * 100, 0, 999) : null;
  const timeTotal = dueDateByTime ? daysBetween(item.lastDate, dueDateByTime) : null;
  const timeUsedPct = timeTotal > 0 ? clamp(daysBetween(item.lastDate, today) / timeTotal * 100, 0, 999) : null;
  const usedPct = Math.max(kmUsedPct || 0, timeUsedPct || 0);

  let status;
  if ((kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0)) status = 'lewat';
  else if ((kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 30) || usedPct >= 85) status = 'segera';
  else if (usedPct >= 60) status = 'pantau';
  else status = 'aman';

  return {
    id: item.id, name: item.name, category: item.category || 'Umum',
    dueOdometer: dueOdo, dueDateByTime, dueDateByKm, dueDate, basis,
    kmLeft, daysLeft, kmUsedPct: kmUsedPct === null ? null : round(kmUsedPct, 1),
    timeUsedPct: timeUsedPct === null ? null : round(timeUsedPct, 1),
    usedPct: round(usedPct, 1), status, estCost: +item.estCost || 0,
    urgency: round(usedPct, 1),
  };
}
function maintenanceBoard(items, ctx) {
  const rows = (items || []).map(it => maintenanceStatus(it, ctx));
  const order = { lewat: 0, segera: 1, pantau: 2, aman: 3 };
  rows.sort((a, b) => (order[a.status] - order[b.status]) || (b.usedPct - a.usedPct));
  return {
    rows,
    overdue: rows.filter(r => r.status === 'lewat').length,
    soon: rows.filter(r => r.status === 'segera').length,
    nextDue: rows.find(r => r.dueDate) || null,
    costNext90Days: null, // filled by forecast
  };
}

/* Simulate recurring occurrences of each item over a horizon.
   Km-based items recur every intervalKm/kmPerDay days; time-based every intervalMonths.
   The earlier trigger wins each cycle, then the cycle restarts from that point. */
function forecastMaintenance(items, ctx, horizonDays) {
  const { currentOdometer, today, kmPerDay } = ctx;
  const horizonEnd = addDays(today, horizonDays);
  const events = [];
  for (const item of items || []) {
    let lastDate = item.lastDate, lastOdo = +item.lastOdometer;
    let guard = 0;
    while (guard++ < 60) {
      const dueByTime = +item.intervalMonths > 0 ? addMonths(lastDate, +item.intervalMonths) : null;
      const dueOdo = +item.intervalKm > 0 ? lastOdo + +item.intervalKm : null;
      // date when odometer reaches dueOdo, extrapolating from today
      let dueByKm = null;
      if (dueOdo !== null && kmPerDay > 0) {
        dueByKm = dueOdo <= currentOdometer && guard === 1
          ? today
          : addDays(today, Math.max(0, Math.ceil((dueOdo - currentOdometer) / kmPerDay)));
      }
      let due = null, basis = null;
      if (dueByTime && dueByKm) { due = dueByTime <= dueByKm ? dueByTime : dueByKm; basis = dueByTime <= dueByKm ? 'waktu' : 'jarak'; }
      else if (dueByTime) { due = dueByTime; basis = 'waktu'; }
      else if (dueByKm) { due = dueByKm; basis = 'jarak'; }
      if (!due) break;
      const effectiveDue = due < today ? today : due; // overdue counts now, once
      if (effectiveDue > horizonEnd) break;
      const odoAtDue = kmPerDay > 0
        ? Math.round(currentOdometer + kmPerDay * Math.max(0, daysBetween(today, effectiveDue)))
        : dueOdo;
      events.push({ itemId: item.id, name: item.name, date: effectiveDue, basis, odometer: odoAtDue, estCost: +item.estCost || 0, overdue: due < today });
      // restart cycle from the (assumed) completion point
      lastDate = effectiveDue;
      lastOdo = odoAtDue !== null ? odoAtDue : lastOdo;
      if (effectiveDue === today && guard > 1) break; // avoid infinite same-day loop
    }
  }
  events.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : b.estCost - a.estCost);
  const byMonth = {};
  for (const e of events) {
    const k = e.date.slice(0, 7);
    byMonth[k] = byMonth[k] || { month: k, total: 0, count: 0 };
    byMonth[k].total += e.estCost; byMonth[k].count++;
  }
  return {
    events, horizonDays, horizonEnd,
    totalCost: events.reduce((s, e) => s + e.estCost, 0),
    byMonth: Object.values(byMonth).sort((a, b) => a.month < b.month ? -1 : 1),
  };
}

/* ---------- costs ---------- */
function costStats(fuelLogs, services, readingsSpanKm) {
  const fuelCost = (fuelLogs || []).reduce((s, e) => s + (+e.liters || 0) * (+e.pricePerLiter || 0), 0);
  const serviceCost = (services || []).reduce((s, e) => s + (+e.cost || 0), 0);
  const total = fuelCost + serviceCost;
  const byCategory = {};
  for (const s of services || []) {
    const k = s.category || 'Servis';
    byCategory[k] = (byCategory[k] || 0) + (+s.cost || 0);
  }
  const byMonth = {};
  const add = (date, amt, kind) => {
    if (!parseDate(date)) return;
    const k = date.slice(0, 7);
    byMonth[k] = byMonth[k] || { month: k, fuel: 0, service: 0, total: 0 };
    byMonth[k][kind] += amt; byMonth[k].total += amt;
  };
  (fuelLogs || []).forEach(e => add(e.date, (+e.liters || 0) * (+e.pricePerLiter || 0), 'fuel'));
  (services || []).forEach(e => add(e.date, +e.cost || 0, 'service'));
  const months = Object.values(byMonth).sort((a, b) => a.month < b.month ? -1 : 1)
    .map(m => ({ month: m.month, fuel: Math.round(m.fuel), service: Math.round(m.service), total: Math.round(m.total) }));
  return {
    fuelCost: Math.round(fuelCost), serviceCost: Math.round(serviceCost), totalCost: Math.round(total),
    fuelSharePct: total > 0 ? round(fuelCost / total * 100, 1) : null,
    costPerKm: readingsSpanKm > 0 ? round(total / readingsSpanKm, 1) : null,
    fuelCostPerKm: readingsSpanKm > 0 ? round(fuelCost / readingsSpanKm, 1) : null,
    serviceCostPerKm: readingsSpanKm > 0 ? round(serviceCost / readingsSpanKm, 1) : null,
    byCategory: Object.entries(byCategory).map(([category, total2]) => ({ category, total: Math.round(total2) }))
      .sort((a, b) => b.total - a.total),
    byMonth: months,
    avgMonthly: months.length ? Math.round(mean(months.map(m => m.total))) : null,
  };
}

/* ---------- health score & insights ---------- */
function healthScore(board, fuel, usage) {
  let score = 100; const notes = [];
  score -= board.overdue * 18; if (board.overdue) notes.push(board.overdue + ' perawatan lewat jadwal (−' + board.overdue * 18 + ')');
  score -= board.soon * 6; if (board.soon) notes.push(board.soon + ' perawatan segera jatuh tempo (−' + board.soon * 6 + ')');
  if (fuel && fuel.anomalies && fuel.anomalies.length) {
    score -= Math.min(12, fuel.anomalies.length * 4);
    notes.push(fuel.anomalies.length + ' interval BBM menyimpang dari kebiasaan');
  }
  if (fuel && fuel.trendPerInterval !== null && fuel.trendPerInterval < -0.15) {
    score -= 8; notes.push('Konsumsi BBM cenderung memburuk dari waktu ke waktu');
  }
  if (!usage || usage.kmPerDay === null) { score -= 5; notes.push('Data odometer belum cukup untuk prediksi akurat'); }
  score = clamp(Math.round(score), 0, 100);
  const label = score >= 85 ? 'Sehat' : score >= 65 ? 'Cukup' : score >= 40 ? 'Perlu perhatian' : 'Berisiko';
  return { score, label, notes };
}

function insights(state, ctx) {
  const out = [];
  const board = maintenanceBoard(state.items, ctx);
  const fuel = fuelStats(state.fuelLogs);
  const usage = usageRate(collectReadings(state));
  for (const r of board.rows.filter(r => r.status === 'lewat')) {
    out.push({ level: 'danger', text: r.name + ' sudah lewat jadwal' +
      (r.kmLeft !== null && r.kmLeft <= 0 ? ' (' + formatKm(-r.kmLeft) + ' melewati batas)' : '') +
      (r.daysLeft !== null && r.daysLeft <= 0 ? ' (' + (-r.daysLeft) + ' hari terlambat)' : '') + '. Segera jadwalkan.' });
  }
  const soon = board.rows.filter(r => r.status === 'segera');
  if (soon.length) out.push({ level: 'warn', text: soon.length + ' perawatan jatuh tempo ≤30 hari / ≤500 km: ' + soon.map(r => r.name).join(', ') + '.' });
  if (fuel.avgKmPerLiter) {
    out.push({ level: 'info', text: 'Konsumsi rata-rata ' + fuel.avgKmPerLiter + ' km/L dari ' + fuel.intervals.length +
      ' interval full-to-full (terbaik ' + fuel.bestKmPerLiter + ', terburuk ' + fuel.worstKmPerLiter + ' km/L).' });
  }
  for (const a of fuel.anomalies) {
    out.push({ level: 'warn', text: 'Interval BBM berakhir ' + a.toDate + ' hanya ' + a.kmPerLiter + ' km/L (' + a.deviationPct +
      '% dari median) — cek tekanan ban, beban, rute macet, atau kebocoran.' });
  }
  if (usage.kmPerDay) {
    out.push({ level: 'info', text: 'Pemakaian rata-rata ' + usage.kmPerDay + ' km/hari (±' + usage.kmPerMonth +
      ' km/bulan, R²=' + usage.r2 + ' dari ' + usage.points + ' titik odometer).' });
  }
  if (usage.dropped) out.push({ level: 'warn', text: usage.dropped + ' catatan odometer menurun diabaikan saat menghitung laju pemakaian (kemungkinan salah ketik).' });
  const fc = forecastMaintenance(state.items, ctx, 180);
  if (fc.events.length) out.push({ level: 'info', text: 'Ramalan 6 bulan: ' + fc.events.length + ' perawatan, estimasi ' + formatRupiah(fc.totalCost) + ' — sisihkan ±' + formatRupiah(fc.totalCost / 6) + '/bulan.' });
  return out;
}

function collectReadings(state) {
  const r = [];
  (state.fuelLogs || []).forEach(e => r.push({ date: e.date, odometer: +e.odometer }));
  (state.services || []).forEach(e => r.push({ date: e.date, odometer: +e.odometer }));
  if (state.vehicle && state.vehicle.odometerDate) r.push({ date: state.vehicle.odometerDate, odometer: +state.vehicle.currentOdometer });
  return r;
}
function readingsSpanKm(state) {
  const r = collectReadings(state).filter(x => parseDate(x.date)).sort((a, b) => a.date < b.date ? -1 : 1);
  if (r.length < 2) return 0;
  return Math.max(0, Math.max(...r.map(x => x.odometer)) - Math.min(...r.map(x => x.odometer)));
}

/* Mark an item done: restart its cycle + append a service record. Pure: returns new state pieces. */
function completeMaintenance(item, doneDate, doneOdometer, actualCost) {
  const updated = { ...item, lastDate: doneDate, lastOdometer: +doneOdometer };
  const record = {
    id: 'svc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    date: doneDate, odometer: +doneOdometer, title: item.name,
    category: item.category || 'Perawatan', cost: +(actualCost ?? item.estCost) || 0,
    note: 'Dari jadwal perawatan berkala', itemId: item.id,
  };
  return { item: updated, record };
}

/* ---------- import / export ---------- */
function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Data bukan objek JSON yang valid.');
  const v = raw.vehicle || {};
  const state = {
    vehicle: {
      name: String(v.name || 'Kendaraan saya'), plate: String(v.plate || ''),
      year: +v.year || null, tankCapacity: +v.tankCapacity > 0 ? +v.tankCapacity : 40,
      currentOdometer: Math.max(0, +v.currentOdometer || 0),
      odometerDate: parseDate(v.odometerDate) ? v.odometerDate : todayStr(),
    },
    fuelLogs: [], services: [], items: [],
  };
  const seen = new Set();
  const uid = (p, id) => { let x = String(id || p + '-' + Math.random().toString(36).slice(2, 9)); while (seen.has(x)) x += 'x'; seen.add(x); return x; };
  for (const e of raw.fuelLogs || []) {
    const row = { id: uid('fuel', e.id), date: e.date, odometer: +e.odometer, liters: +e.liters,
      pricePerLiter: +e.pricePerLiter, fullTank: !!e.fullTank, station: String(e.station || ''), note: String(e.note || '') };
    if (!validateFuel(row).length) state.fuelLogs.push(row);
  }
  for (const e of raw.services || []) {
    const row = { id: uid('svc', e.id), date: e.date, odometer: +e.odometer, title: String(e.title || ''),
      category: String(e.category || 'Servis'), cost: +e.cost || 0, note: String(e.note || ''), itemId: e.itemId || null };
    if (!validateService(row).length) state.services.push(row);
  }
  for (const e of raw.items || []) {
    const row = { id: uid('item', e.id), name: String(e.name || ''), category: String(e.category || 'Umum'),
      intervalKm: +e.intervalKm || 0, intervalMonths: +e.intervalMonths || 0,
      lastDate: e.lastDate, lastOdometer: +e.lastOdometer, estCost: +e.estCost || 0 };
    if (!validateItem(row).length) state.items.push(row);
  }
  state.fuelLogs.sort((a, b) => a.date < b.date ? -1 : 1);
  state.services.sort((a, b) => a.date < b.date ? -1 : 1);
  return state;
}
function toCsv(rows, headers) {
  const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [headers.join(','), ...rows.map(r => headers.map(h => esc(r[h])).join(','))].join('\n') + '\n';
}
function fuelCsv(logs) {
  return toCsv([...(logs || [])].sort((a, b) => a.date < b.date ? -1 : 1).map(e => ({
    tanggal: e.date, odometer_km: e.odometer, liter: e.liters, harga_per_liter: e.pricePerLiter,
    total_rupiah: Math.round(e.liters * e.pricePerLiter), tangki_penuh: e.fullTank ? 'ya' : 'tidak', spbu: e.station || '',
  })), ['tanggal', 'odometer_km', 'liter', 'harga_per_liter', 'total_rupiah', 'tangki_penuh', 'spbu']);
}
function serviceCsv(services) {
  return toCsv([...(services || [])].sort((a, b) => a.date < b.date ? -1 : 1).map(e => ({
    tanggal: e.date, odometer_km: e.odometer, judul: e.title, kategori: e.category, biaya_rupiah: e.cost, catatan: e.note || '',
  })), ['tanggal', 'odometer_km', 'judul', 'kategori', 'biaya_rupiah', 'catatan']);
}

/* ---------- seed data (relative to today so the demo always looks alive) ---------- */
function seedState(today) {
  today = today || todayStr();
  const KPD = 34; // km per day, keeps every seeded odometer on one consistent line
  const fuelLogs = [];
  let odo = 48200, price = 10000;
  const gaps = [4, 5, 4, 6, 5, 4, 6, 5, 5, 4, 6, 5, 4, 5];
  const eff = [41, 39, 42, 38, 40, 33, 41, 43, 39, 40, 42, 38, 41, 40]; // one bad interval (33)
  let cursor = addDays(today, -gaps.reduce((a, b) => a + b, 0) - 3);
  fuelLogs.push({ id: 'fuel-0', date: cursor, odometer: odo, liters: 5.1, pricePerLiter: price, fullTank: true, station: 'SPBU Jl. ZA Pagar Alam', note: 'Isi penuh (titik awal)' });
  gaps.forEach((g, i) => {
    cursor = addDays(cursor, g);
    const dist = Math.round(g * KPD + (i % 3) * 9);
    odo += dist;
    const liters = round(dist / eff[i], 2);
    if (i === 6) price = 10300; // price rise mid-history
    fuelLogs.push({ id: 'fuel-' + (i + 1), date: cursor, odometer: odo, liters, pricePerLiter: price, fullTank: true, station: i % 3 ? 'SPBU Jl. ZA Pagar Alam' : 'SPBU Rajabasa', note: i === 5 ? 'Sering macet + bawa beban berat' : '' });
  });
  const currentOdo = odo + 3 * KPD;
  const ago = d => ({ date: addDays(today, -d), odometer: currentOdo - d * KPD });
  const item = (id, name, category, intervalKm, intervalMonths, daysAgo, estCost) => {
    const a = ago(daysAgo);
    return { id, name, category, intervalKm, intervalMonths, lastDate: a.date, lastOdometer: a.odometer, estCost };
  };
  const items = [
    item('item-oli', 'Ganti oli mesin', 'Mesin', 3000, 4, 71, 85000),
    item('item-rantai', 'Setel & lumasi rantai', 'Penggerak', 1000, 1, 24, 25000),
    item('item-busi', 'Busi', 'Mesin', 10000, 12, 320, 45000),
    item('item-filter-udara', 'Filter udara', 'Mesin', 16000, 18, 210, 65000),
    item('item-oli-gardan', 'Oli gardan', 'Penggerak', 8000, 8, 150, 40000),
    item('item-rem', 'Kampas rem depan', 'Keselamatan', 18000, 24, 390, 95000),
    item('item-ban', 'Ban belakang', 'Keselamatan', 24000, 36, 540, 320000),
    item('item-aki', 'Aki', 'Kelistrikan', 0, 24, 690, 280000),
    item('item-pajak', 'Pajak tahunan (STNK)', 'Administrasi', 0, 12, 296, 215000),
  ];
  const svc = (id, daysAgo, title, category, cost, note, itemId) => {
    const a = ago(daysAgo);
    return { id, date: a.date, odometer: a.odometer, title, category, cost, note, itemId };
  };
  const services = [
    svc('svc-1', 71, 'Ganti oli mesin + filter oli', 'Mesin', 92000, 'Oli 10W-30', 'item-oli'),
    svc('svc-2', 150, 'Oli gardan + servis CVT ringan', 'Penggerak', 130000, '', 'item-oli-gardan'),
    svc('svc-3', 210, 'Filter udara + bersihkan throttle body', 'Mesin', 110000, '', 'item-filter-udara'),
    svc('svc-4', 296, 'Pajak tahunan (STNK)', 'Administrasi', 208000, 'Samsat keliling', 'item-pajak'),
    svc('svc-5', 24, 'Setel & lumasi rantai', 'Penggerak', 25000, '', 'item-rantai'),
  ];
  return normalizeState({
    vehicle: { name: 'Honda Vario (contoh)', plate: 'BE 1234 ABC', year: 2021, tankCapacity: 5.5, currentOdometer: currentOdo, odometerDate: today },
    fuelLogs, services, items,
  });
}

const api = {
  parseDate, fmtDate, todayStr, addDays, addMonths, daysBetween, round, clamp, mean, median,
  formatRupiah, formatKm, validateFuel, validateService, validateItem, validateVehicle,
  fuelIntervals, fuelStats, linearRegression, usageRate, predictOdometer, predictDateForOdometer,
  maintenanceStatus, maintenanceBoard, forecastMaintenance, costStats, healthScore, insights,
  collectReadings, readingsSpanKm, completeMaintenance, normalizeState, toCsv, fuelCsv, serviceCsv, seedState,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ServisCore = api;
