"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");

const S = (date, sets, extra = {}) => C.normalizeSession({ date, title: "Sesi", sets, ...extra });
const set = (exerciseId, weight, reps) => ({ exerciseId, weight, reps });

test("katalog latihan lengkap dan id unik", () => {
  assert.equal(C.EXERCISES.length, 18);
  assert.equal(new Set(C.EXERCISES.map((e) => e.id)).size, 18);
  for (const m of C.MUSCLES) assert.ok(C.EXERCISES.some((e) => e.muscle === m), m);
});

test("estimate1RM: 1 repetisi = beban itu sendiri", () => {
  assert.equal(C.estimate1RM(100, 1), 100);
  assert.equal(C.estimate1RM(0, 5), 0);
  assert.equal(C.estimate1RM(60, 0), 0);
});

test("estimate1RM: rata-rata Epley & Brzycki untuk 60kg x 10", () => {
  // Epley 80, Brzycki 80 -> 80
  assert.equal(C.estimate1RM(60, 10), 80);
  assert.ok(C.estimate1RM(60, 5) < C.estimate1RM(60, 10));
  assert.ok(C.estimate1RM(80, 5) > C.estimate1RM(60, 5));
});

test("repsAtPercent dan zona intensitas", () => {
  assert.equal(C.repsAtPercent(100), 1);
  assert.equal(C.repsAtPercent(75), 10);
  assert.match(C.intensityZone(95), /Maksimal/);
  assert.match(C.intensityZone(70), /hipertrofi/);
  assert.equal(C.percentOf1RM(75, 100), 75);
});

test("sessionStats menjumlah volume, repetisi, e1RM terbaik, kepadatan", () => {
  const st = C.sessionStats(S("2026-12-20", [set("bench-press", 60, 8), set("bench-press", 60, 6), set("squat", 80, 5)], { durationMin: 50 }));
  assert.equal(st.totalSets, 3);
  assert.equal(st.totalReps, 19);
  assert.equal(st.volume, 60 * 8 + 60 * 6 + 80 * 5);
  assert.equal(st.topWeight, 80);
  assert.equal(st.bestE1RM["bench-press"], C.estimate1RM(60, 8));
  assert.deepEqual(st.muscles.sort(), ["Dada", "Kaki"]);
  assert.equal(st.density, Math.round((1240 / 50) * 10) / 10);
});

test("personalRecords melacak beban, e1RM, volume sesi, tanggal", () => {
  const pr = C.personalRecords([
    S("2026-12-01", [set("bench-press", 60, 8), set("bench-press", 60, 8)]),
    S("2026-12-08", [set("bench-press", 65, 5)]),
  ]);
  assert.equal(pr["bench-press"].maxWeight, 65);
  assert.equal(pr["bench-press"].maxWeightDate, "2026-12-08");
  assert.equal(pr["bench-press"].maxSessionVolume, 960);
  assert.equal(pr["bench-press"].totalSets, 3);
});

test("detectNewPRs hanya membandingkan riwayat sebelum tanggal sesi", () => {
  const old = S("2026-12-01", [set("squat", 80, 5)]);
  const now = S("2026-12-08", [set("squat", 85, 5)]);
  const future = S("2026-12-15", [set("squat", 100, 5)]);
  const prs = C.detectNewPRs(now, [old, now, future]);
  assert.ok(prs.some((p) => p.type === "Beban terberat" && p.value === 85 && p.previous === 80));
  assert.equal(C.detectNewPRs(old, [old, now]).filter((p) => p.previous > 0).length, 0);
  const flat = S("2026-12-08", [set("squat", 80, 5)]);
  assert.equal(C.detectNewPRs(flat, [old, flat]).length, 0);
});

test("weekStart selalu Senin", () => {
  assert.equal(C.weekStart("2026-12-22"), "2026-12-21"); // Selasa -> Senin
  assert.equal(C.weekStart("2026-12-21"), "2026-12-21"); // Senin tetap
  assert.equal(C.weekStart("2026-12-27"), "2026-12-21"); // Minggu -> Senin sebelumnya
});

test("weeklyVolume mengelompokkan per minggu Senin", () => {
  const data = C.weeklyVolume([
    S("2026-12-21", [set("bench-press", 50, 10)]),
    S("2026-12-14", [set("bench-press", 40, 10)]),
    S("2026-10-01", [set("bench-press", 40, 10)]), // di luar jendela
  ], 2, "2026-12-22");
  assert.equal(data.length, 2);
  assert.equal(data[0].weekStart, "2026-12-14");
  assert.equal(data[0].volume, 400);
  assert.equal(data[1].volume, 500);
  assert.equal(data[1].sessions, 1);
});

test("consistencyGrid 12 minggu = 84 hari, hari masa depan ditandai", () => {
  const grid = C.consistencyGrid([S("2026-12-22", [set("squat", 60, 5)])], 12, "2026-12-22");
  assert.equal(grid.length, 84);
  assert.equal(grid.find((d) => d.date === "2026-12-22").volume, 300);
  assert.ok(grid.some((d) => d.future));
});

test("weeklyStreak menghitung minggu beruntun >=2 sesi", () => {
  const sessions = [
    S("2026-12-21", [set("squat", 60, 5)]), S("2026-12-23", [set("squat", 60, 5)]),
    S("2026-12-14", [set("squat", 60, 5)]), S("2026-12-16", [set("squat", 60, 5)]),
    S("2026-12-07", [set("squat", 60, 5)]), // hanya 1 -> streak putus
  ];
  assert.equal(C.weeklyStreak(sessions, "2026-12-22", 2), 2);
  assert.equal(C.weeklyStreak([], "2026-12-22", 2), 0);
});

test("muscleBalance menghitung set/minggu dan otot terabaikan", () => {
  const sessions = [];
  for (let i = 0; i < 12; i++) sessions.push(S(C.addDays("2026-12-22", -i), [set("bench-press", 50, 8)]));
  const { rows, neglected } = C.muscleBalance(sessions, 28, "2026-12-22");
  const dada = rows.find((r) => r.muscle === "Dada");
  assert.equal(dada.sets, 12);
  assert.equal(dada.setsPerWeek, 3);
  assert.equal(dada.status, "Terabaikan");
  assert.ok(neglected.includes("Kaki"));
});

test("progressionSuggestion: semua set di batas atas -> naik beban", () => {
  const sug = C.progressionSuggestion(
    [set("bench-press", 60, 12), set("bench-press", 60, 12), set("bench-press", 60, 13)], "bench-press");
  assert.equal(sug.action, "naik");
  assert.equal(sug.nextWeight, 62.5);
});

test("progressionSuggestion: gagal jauh -> deload 10%", () => {
  const sug = C.progressionSuggestion(
    [set("squat", 100, 4), set("squat", 100, 4), set("squat", 100, 3)], "squat");
  assert.equal(sug.action, "deload");
  assert.equal(sug.nextWeight, 90);
});

test("progressionSuggestion: di tengah rentang -> tambah repetisi", () => {
  const sug = C.progressionSuggestion(
    [set("deadlift", 120, 9), set("deadlift", 120, 8)], "deadlift");
  assert.equal(sug.action, "tambah-rep");
  assert.equal(sug.nextWeight, 120);
  assert.equal(C.progressionSuggestion([], "deadlift"), null);
});

test("trendForecast regresi linear: kemiringan & proyeksi", () => {
  const series = [0, 1, 2, 3].map((w) => ({ date: C.addDays("2026-11-02", w * 7), e1rm: 80 + w * 2 }));
  const f = C.trendForecast(series, 4);
  assert.equal(f.slopePerWeek, 2);
  assert.equal(f.r2, 1);
  assert.equal(f.projected, 94);
  assert.equal(f.verdict, "Naik");
  assert.equal(C.trendForecast(series.slice(0, 1)), null);
});

test("e1rmSeries mengambil e1RM terbaik per sesi terurut tanggal", () => {
  const series = C.e1rmSeries([
    S("2026-12-08", [set("bench-press", 65, 5), set("squat", 90, 5)]),
    S("2026-12-01", [set("bench-press", 60, 8), set("bench-press", 55, 10)]),
  ], "bench-press");
  assert.deepEqual(series.map((p) => p.date), ["2026-12-01", "2026-12-08"]);
  assert.equal(series[0].e1rm, C.estimate1RM(60, 8));
});

test("plateCalculator: 100 kg di bar 20 = 25+15 per sisi", () => {
  const r = C.plateCalculator(100, 20);
  assert.deepEqual(r.perSide, [25, 15]);
  assert.equal(r.achieved, 100);
  assert.ok(r.ok);
  assert.deepEqual(C.plateCalculator(60, 20).perSide, [20]);
  assert.equal(C.plateCalculator(15, 20).ok, false);
  const odd = C.plateCalculator(61, 20);
  assert.equal(odd.ok, false);
  assert.ok(odd.remainderPerSide > 0);
});

test("validateSession & parseImport menolak data rusak, menerima yang valid", () => {
  assert.equal(C.validateSession({ date: "22-12-2026", sets: [] }).ok, false);
  assert.equal(C.validateSession(S("2026-12-22", [set("bench-press", 60, 8)])).ok, true);
  const bad = C.parseImport("{bukan json");
  assert.equal(bad.ok, false);
  const mixed = C.parseImport(JSON.stringify({ sessions: [
    { date: "2026-12-22", title: "Push", sets: [set("bench-press", 60, 8)] },
    { date: "salah", sets: [] },
  ] }));
  assert.equal(mixed.sessions.length, 1);
  assert.equal(mixed.errors.length, 1);
});

test("sessionsToCSV: header, satu baris per set, e1RM terhitung", () => {
  const csv = C.sessionsToCSV([S("2026-12-22", [set("bench-press", 60, 10)], { title: 'Push, "berat"' })]);
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /tanggal,judul/);
  assert.match(lines[1], /"Push, ""berat"""/);
  assert.match(lines[1], /,600,80$/);
});
