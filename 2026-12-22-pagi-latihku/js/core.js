"use strict";
/* LatihKu core — logika murni jurnal latihan beban.
   Dipakai browser (window.LatihKuCore) dan Node test (module.exports). */

const MUSCLES = ["Dada", "Punggung", "Kaki", "Bahu", "Lengan", "Inti"];

const EXERCISES = [
  { id: "bench-press", name: "Bench Press", muscle: "Dada", equipment: "Barbell", compound: true, increment: 2.5 },
  { id: "incline-db-press", name: "Incline Dumbbell Press", muscle: "Dada", equipment: "Dumbbell", compound: true, increment: 2 },
  { id: "push-up", name: "Push-Up", muscle: "Dada", equipment: "Bodyweight", compound: true, increment: 2.5 },
  { id: "deadlift", name: "Deadlift", muscle: "Punggung", equipment: "Barbell", compound: true, increment: 5 },
  { id: "barbell-row", name: "Barbell Row", muscle: "Punggung", equipment: "Barbell", compound: true, increment: 2.5 },
  { id: "pull-up", name: "Pull-Up", muscle: "Punggung", equipment: "Bodyweight", compound: true, increment: 2.5 },
  { id: "lat-pulldown", name: "Lat Pulldown", muscle: "Punggung", equipment: "Mesin", compound: true, increment: 2.5 },
  { id: "squat", name: "Back Squat", muscle: "Kaki", equipment: "Barbell", compound: true, increment: 5 },
  { id: "leg-press", name: "Leg Press", muscle: "Kaki", equipment: "Mesin", compound: true, increment: 5 },
  { id: "romanian-deadlift", name: "Romanian Deadlift", muscle: "Kaki", equipment: "Barbell", compound: true, increment: 5 },
  { id: "leg-curl", name: "Leg Curl", muscle: "Kaki", equipment: "Mesin", compound: false, increment: 2.5 },
  { id: "calf-raise", name: "Calf Raise", muscle: "Kaki", equipment: "Mesin", compound: false, increment: 2.5 },
  { id: "overhead-press", name: "Overhead Press", muscle: "Bahu", equipment: "Barbell", compound: true, increment: 2.5 },
  { id: "lateral-raise", name: "Lateral Raise", muscle: "Bahu", equipment: "Dumbbell", compound: false, increment: 1 },
  { id: "bicep-curl", name: "Bicep Curl", muscle: "Lengan", equipment: "Dumbbell", compound: false, increment: 1 },
  { id: "tricep-pushdown", name: "Tricep Pushdown", muscle: "Lengan", equipment: "Mesin", compound: false, increment: 2.5 },
  { id: "plank", name: "Plank (beban = detik/10)", muscle: "Inti", equipment: "Bodyweight", compound: false, increment: 1 },
  { id: "hanging-leg-raise", name: "Hanging Leg Raise", muscle: "Inti", equipment: "Bodyweight", compound: false, increment: 1 },
];

const exerciseById = (id) => EXERCISES.find((e) => e.id === id) || null;
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

/* ---------- Estimasi 1RM ---------- */
// Epley: w*(1+r/30). Brzycki: w*36/(37-r). Rata-rata keduanya lebih stabil
// untuk rentang 1-12 repetisi; di atas itu estimasi makin tidak andal.
function estimate1RM(weight, reps) {
  if (!(weight > 0) || !(reps >= 1)) return 0;
  if (reps === 1) return round1(weight);
  const r = Math.min(reps, 20);
  const epley = weight * (1 + r / 30);
  const brzycki = r < 37 ? (weight * 36) / (37 - r) : epley;
  return round1((epley + brzycki) / 2);
}
function percentOf1RM(weight, oneRM) {
  return oneRM > 0 ? round1((weight / oneRM) * 100) : 0;
}
// Perkiraan repetisi maksimal pada persentase 1RM tertentu (invers Epley).
function repsAtPercent(pct) {
  if (pct >= 100) return 1;
  if (pct <= 0) return 0;
  return Math.max(1, Math.round(30 * (100 / pct - 1)));
}
function intensityZone(pct) {
  if (pct >= 90) return "Maksimal (kekuatan puncak)";
  if (pct >= 80) return "Berat (kekuatan)";
  if (pct >= 65) return "Sedang (hipertrofi)";
  if (pct >= 50) return "Ringan (teknik/volume)";
  return "Sangat ringan (pemanasan)";
}

/* ---------- Statistik sesi ---------- */
function setVolume(set) {
  return round1((Number(set.weight) || 0) * (Number(set.reps) || 0));
}
function sessionStats(session) {
  const sets = (session && session.sets) || [];
  let volume = 0, reps = 0, topWeight = 0;
  const bestE1RM = {};
  const muscles = new Set();
  for (const s of sets) {
    volume += setVolume(s);
    reps += Number(s.reps) || 0;
    topWeight = Math.max(topWeight, Number(s.weight) || 0);
    const e = estimate1RM(Number(s.weight) || 0, Number(s.reps) || 0);
    if (!bestE1RM[s.exerciseId] || e > bestE1RM[s.exerciseId]) bestE1RM[s.exerciseId] = e;
    const ex = exerciseById(s.exerciseId);
    if (ex) muscles.add(ex.muscle);
  }
  const duration = Number(session && session.durationMin) || 0;
  return {
    totalSets: sets.length,
    totalReps: reps,
    volume: round1(volume),
    topWeight,
    bestE1RM,
    muscles: [...muscles],
    density: duration > 0 ? round1(volume / duration) : 0, // kg per menit
  };
}

/* ---------- Personal record ---------- */
function personalRecords(sessions) {
  const pr = {};
  const sorted = [...(sessions || [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const session of sorted) {
    const perExerciseVolume = {};
    for (const s of session.sets || []) {
      const cur = pr[s.exerciseId] || (pr[s.exerciseId] = {
        exerciseId: s.exerciseId, maxWeight: 0, maxWeightDate: null,
        maxE1RM: 0, maxE1RMDate: null, maxSessionVolume: 0, maxSessionVolumeDate: null,
        totalSets: 0,
      });
      cur.totalSets += 1;
      const w = Number(s.weight) || 0;
      if (w > cur.maxWeight) { cur.maxWeight = w; cur.maxWeightDate = session.date; }
      const e = estimate1RM(w, Number(s.reps) || 0);
      if (e > cur.maxE1RM) { cur.maxE1RM = e; cur.maxE1RMDate = session.date; }
      perExerciseVolume[s.exerciseId] = (perExerciseVolume[s.exerciseId] || 0) + setVolume(s);
    }
    for (const [id, vol] of Object.entries(perExerciseVolume)) {
      if (vol > pr[id].maxSessionVolume) {
        pr[id].maxSessionVolume = round1(vol);
        pr[id].maxSessionVolumeDate = session.date;
      }
    }
  }
  return pr;
}
// PR baru yang dicapai sebuah sesi dibanding riwayat sebelum tanggalnya.
function detectNewPRs(session, allSessions) {
  const before = (allSessions || []).filter(
    (s) => s.id !== session.id && s.date < session.date
  );
  const prev = personalRecords(before);
  const found = [];
  const seen = new Set();
  for (const s of session.sets || []) {
    const p = prev[s.exerciseId];
    const w = Number(s.weight) || 0;
    const e = estimate1RM(w, Number(s.reps) || 0);
    const ex = exerciseById(s.exerciseId);
    const name = ex ? ex.name : s.exerciseId;
    if ((!p || w > p.maxWeight) && w > 0 && !seen.has(s.exerciseId + ":w")) {
      seen.add(s.exerciseId + ":w");
      found.push({ exerciseId: s.exerciseId, type: "Beban terberat", value: w, previous: p ? p.maxWeight : 0, label: `${name}: beban ${w} kg` });
    }
    if ((!p || e > p.maxE1RM) && e > 0 && !seen.has(s.exerciseId + ":e")) {
      seen.add(s.exerciseId + ":e");
      found.push({ exerciseId: s.exerciseId, type: "Estimasi 1RM", value: e, previous: p ? p.maxE1RM : 0, label: `${name}: e1RM ${e} kg` });
    }
  }
  return found;
}

/* ---------- Tanggal & minggu ---------- */
function parseDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}
function toISO(date) {
  return date.toISOString().slice(0, 10);
}
function addDays(iso, days) {
  const d = parseDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISO(d);
}
// Senin sebagai awal minggu.
function weekStart(iso) {
  const d = parseDate(iso);
  const dow = (d.getUTCDay() + 6) % 7; // Senin=0
  d.setUTCDate(d.getUTCDate() - dow);
  return toISO(d);
}
function weeklyVolume(sessions, weeks, refISO) {
  const end = weekStart(refISO);
  const buckets = [];
  for (let i = weeks - 1; i >= 0; i--) {
    buckets.push({ weekStart: addDays(end, -7 * i), volume: 0, sessions: 0, sets: 0 });
  }
  const index = new Map(buckets.map((b, i) => [b.weekStart, i]));
  for (const s of sessions || []) {
    const i = index.get(weekStart(s.date));
    if (i === undefined) continue;
    const st = sessionStats(s);
    buckets[i].volume = round1(buckets[i].volume + st.volume);
    buckets[i].sessions += 1;
    buckets[i].sets += st.totalSets;
  }
  return buckets;
}
// Grid konsistensi: weeks x 7 hari, nilai = volume hari itu.
function consistencyGrid(sessions, weeks, refISO) {
  const start = addDays(weekStart(refISO), -7 * (weeks - 1));
  const byDay = {};
  for (const s of sessions || []) {
    byDay[s.date] = round1((byDay[s.date] || 0) + sessionStats(s).volume);
  }
  const days = [];
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i);
    days.push({ date, volume: byDay[date] || 0, future: date > refISO });
  }
  return days;
}
// Streak minggu beruntun (termasuk minggu ini / minggu lalu) dengan >= minPerWeek sesi.
function weeklyStreak(sessions, refISO, minPerWeek = 2) {
  const counts = {};
  for (const s of sessions || []) {
    const w = weekStart(s.date);
    counts[w] = (counts[w] || 0) + 1;
  }
  let cursor = weekStart(refISO);
  if ((counts[cursor] || 0) < minPerWeek) cursor = addDays(cursor, -7); // minggu ini belum tentu selesai
  let streak = 0;
  while ((counts[cursor] || 0) >= minPerWeek) {
    streak += 1;
    cursor = addDays(cursor, -7);
  }
  return streak;
}

/* ---------- Keseimbangan otot ---------- */
function muscleBalance(sessions, days, refISO) {
  const from = addDays(refISO, -(days - 1));
  const sets = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  const volume = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const s of sessions || []) {
    if (s.date < from || s.date > refISO) continue;
    for (const set of s.sets || []) {
      const ex = exerciseById(set.exerciseId);
      if (!ex) continue;
      sets[ex.muscle] += 1;
      volume[ex.muscle] = round1(volume[ex.muscle] + setVolume(set));
    }
  }
  const totalSets = Object.values(sets).reduce((a, b) => a + b, 0);
  // Patokan umum hipertrofi: 10-20 set/minggu per otot -> per hari disesuaikan.
  const weeklyTarget = 10;
  const rows = MUSCLES.map((m) => ({
    muscle: m,
    sets: sets[m],
    volume: volume[m],
    share: totalSets ? round1((sets[m] / totalSets) * 100) : 0,
    setsPerWeek: round1((sets[m] / days) * 7),
    status: (sets[m] / days) * 7 >= weeklyTarget ? "Cukup"
      : (sets[m] / days) * 7 >= weeklyTarget / 2 ? "Kurang" : "Terabaikan",
  })).sort((a, b) => b.sets - a.sets);
  return { rows, totalSets, neglected: rows.filter((r) => r.status === "Terabaikan").map((r) => r.muscle) };
}

/* ---------- Progressive overload ---------- */
// Aturan double progression: semua set mencapai batas atas rentang repetisi
// -> naik beban; gagal jauh di bawah batas bawah -> deload 10%.
function progressionSuggestion(sets, exerciseId, repRange = [8, 12]) {
  const ex = exerciseById(exerciseId);
  const inc = ex ? ex.increment : 2.5;
  const relevant = (sets || []).filter((s) => s.exerciseId === exerciseId);
  if (!relevant.length) return null;
  const workWeight = Math.max(...relevant.map((s) => Number(s.weight) || 0));
  const workSets = relevant.filter((s) => (Number(s.weight) || 0) === workWeight);
  const [lo, hi] = repRange;
  const allTop = workSets.every((s) => (Number(s.reps) || 0) >= hi);
  const avgReps = workSets.reduce((a, s) => a + (Number(s.reps) || 0), 0) / workSets.length;
  if (allTop) {
    return { action: "naik", currentWeight: workWeight, nextWeight: round1(workWeight + inc),
      reason: `Semua ${workSets.length} set mencapai ${hi} repetisi di ${workWeight} kg — naikkan beban ${inc} kg dan kembali ke ${lo} repetisi.` };
  }
  if (avgReps < lo - 2) {
    const deload = Math.max(0, Math.round((workWeight * 0.9) / 0.5) * 0.5);
    return { action: "deload", currentWeight: workWeight, nextWeight: deload,
      reason: `Rata-rata hanya ${round1(avgReps)} repetisi (target minimal ${lo}) — deload 10% ke ${deload} kg untuk memulihkan teknik.` };
  }
  const target = Math.min(hi, Math.ceil(avgReps) + 1);
  return { action: "tambah-rep", currentWeight: workWeight, nextWeight: workWeight,
    reason: `Pertahankan ${workWeight} kg, targetkan ${target} repetisi per set (sekarang rata-rata ${round1(avgReps)}).` };
}

/* ---------- Tren e1RM (regresi linear) ---------- */
function e1rmSeries(sessions, exerciseId) {
  return [...(sessions || [])]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => {
      const best = Math.max(0, ...(s.sets || [])
        .filter((x) => x.exerciseId === exerciseId)
        .map((x) => estimate1RM(Number(x.weight) || 0, Number(x.reps) || 0)));
      return best > 0 ? { date: s.date, e1rm: best } : null;
    })
    .filter(Boolean);
}
function trendForecast(series, weeksAhead = 4) {
  if (!series || series.length < 2) return null;
  const t0 = parseDate(series[0].date).getTime();
  const xs = series.map((p) => (parseDate(p.date).getTime() - t0) / (7 * 864e5)); // minggu
  const ys = series.map((p) => p.e1rm);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  const intercept = my - slope * mx;
  const ssTot = ys.reduce((a, y) => a + (y - my) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - (intercept + slope * xs[i])) ** 2, 0);
  const r2 = ssTot ? round2(Math.max(0, 1 - ssRes / ssTot)) : 0;
  const lastX = xs[xs.length - 1];
  return {
    slopePerWeek: round2(slope),
    r2,
    current: ys[ys.length - 1],
    projected: round1(intercept + slope * (lastX + weeksAhead)),
    weeksAhead,
    verdict: slope > 0.25 ? "Naik" : slope < -0.25 ? "Turun" : "Stagnan",
  };
}

/* ---------- Kalkulator plat ---------- */
function plateCalculator(targetKg, barKg = 20, available = [25, 20, 15, 10, 5, 2.5, 1.25]) {
  if (targetKg < barKg) return { ok: false, reason: `Target ${targetKg} kg lebih ringan dari bar ${barKg} kg.`, perSide: [], achieved: barKg, remainderPerSide: 0 };
  let remaining = round2((targetKg - barKg) / 2);
  const perSide = [];
  for (const plate of [...available].sort((a, b) => b - a)) {
    while (remaining >= plate - 1e-9) {
      perSide.push(plate);
      remaining = round2(remaining - plate);
    }
  }
  return {
    ok: remaining === 0,
    perSide,
    achieved: round1(barKg + perSide.reduce((a, b) => a + b, 0) * 2),
    remainderPerSide: remaining,
    reason: remaining === 0 ? "Pas." : `Kurang ${remaining} kg per sisi — plat terkecil tidak mencukupi.`,
  };
}

/* ---------- Validasi & impor/ekspor ---------- */
function validateSession(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { ok: false, errors: ["Bukan objek sesi."] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.date || "")) errors.push("Tanggal harus format YYYY-MM-DD.");
  if (!Array.isArray(raw.sets) || raw.sets.length === 0) errors.push("Sesi harus punya minimal 1 set.");
  (raw.sets || []).forEach((s, i) => {
    if (!exerciseById(s.exerciseId)) errors.push(`Set ${i + 1}: latihan tidak dikenal (${s.exerciseId}).`);
    if (!(Number(s.weight) >= 0)) errors.push(`Set ${i + 1}: beban tidak valid.`);
    if (!(Number(s.reps) >= 1)) errors.push(`Set ${i + 1}: repetisi minimal 1.`);
  });
  return { ok: errors.length === 0, errors };
}
function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, errors: ["JSON tidak valid."], sessions: [] }; }
  const list = Array.isArray(data) ? data : data.sessions;
  if (!Array.isArray(list)) return { ok: false, errors: ["Format harus array sesi atau {sessions:[...]}."], sessions: [] };
  const sessions = [], errors = [];
  list.forEach((raw, i) => {
    const v = validateSession(raw);
    if (!v.ok) { errors.push(`Sesi ${i + 1}: ${v.errors.join(" ")}`); return; }
    sessions.push(normalizeSession(raw));
  });
  return { ok: errors.length === 0, errors, sessions };
}
function normalizeSession(raw) {
  return {
    id: String(raw.id || `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    date: raw.date,
    title: String(raw.title || "Latihan"),
    durationMin: Number(raw.durationMin) || 0,
    notes: String(raw.notes || ""),
    sets: (raw.sets || []).map((s) => ({
      exerciseId: s.exerciseId,
      weight: Number(s.weight) || 0,
      reps: Number(s.reps) || 0,
      rpe: s.rpe === "" || s.rpe == null ? null : Number(s.rpe),
    })),
  };
}
const csvEscape = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
function sessionsToCSV(sessions) {
  const rows = [["tanggal", "judul", "durasi_menit", "latihan", "otot", "beban_kg", "repetisi", "rpe", "volume_kg", "e1rm_kg"]];
  for (const s of [...(sessions || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const set of s.sets || []) {
      const ex = exerciseById(set.exerciseId);
      rows.push([s.date, s.title, s.durationMin || 0, ex ? ex.name : set.exerciseId, ex ? ex.muscle : "",
        set.weight, set.reps, set.rpe ?? "", setVolume(set), estimate1RM(set.weight, set.reps)]);
    }
  }
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n");
}

const api = {
  MUSCLES, EXERCISES, exerciseById, estimate1RM, percentOf1RM, repsAtPercent, intensityZone,
  setVolume, sessionStats, personalRecords, detectNewPRs, parseDate, toISO, addDays, weekStart,
  weeklyVolume, consistencyGrid, weeklyStreak, muscleBalance, progressionSuggestion,
  e1rmSeries, trendForecast, plateCalculator, validateSession, parseImport, normalizeSession,
  sessionsToCSV, round1,
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.LatihKuCore = api;
