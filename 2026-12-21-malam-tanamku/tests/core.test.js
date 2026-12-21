import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CROPS, cropById, parseISO, addDays, diffDays, plantLayout, growthStage,
  waterNeed, harvestInfo, suitability, yieldEstimate, fertilizerPlan,
  generateTasks, summarize, filterPlots, validatePlot, parseImport, plotsToCSV,
} from "../js/core.js";

const cabai = cropById("cabai");
const plot = (over = {}) => ({
  id: "p1", name: "Bedeng A", cropId: "cabai", soilId: "lempung",
  lengthM: 6, widthM: 3, plantingDate: "2026-12-01", sunHours: 7, notes: "", ...over,
});

test("katalog tanaman lengkap dan unik", () => {
  assert.equal(CROPS.length, 12);
  assert.equal(new Set(CROPS.map((c) => c.id)).size, 12);
  for (const c of CROPS) {
    assert.ok(c.spacingCm > 0 && c.daysToHarvest > 0 && c.waterMmPerDay > 0, c.id);
    assert.ok(c.tempMin < c.tempMax, c.id);
  }
});

test("tanggal ISO: parse, tambah, selisih, tolak tanggal mustahil", () => {
  assert.ok(parseISO("2026-02-28"));
  assert.equal(parseISO("2026-02-30"), null);
  assert.equal(parseISO("01/12/2026"), null);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(diffDays("2026-12-01", "2026-12-21"), 20);
  assert.equal(diffDays("2026-12-21", "2026-12-01"), -20);
});

test("layout: cabai 50x60 cm di petak 6x3 m = 10 baris x 6 = 60 tanaman", () => {
  const l = plantLayout(plot(), cabai);
  assert.equal(l.rows, 10);
  assert.equal(l.cols, 6);
  assert.equal(l.count, 60);
  assert.equal(l.positions.length, 60);
  assert.equal(l.areaM2, 18);
  assert.ok(l.positions.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
});

test("layout: petak terlalu kecil menghasilkan 0 dan ditandai", () => {
  const l = plantLayout(plot({ lengthM: 0.4, widthM: 0.4 }), cabai);
  assert.equal(l.count, 0);
  assert.equal(l.tooSmall, true);
});

test("fase tumbuh mengikuti umur relatif umur panen", () => {
  assert.equal(growthStage(plot(), cabai, "2026-11-30").stage, "belum-tanam");
  assert.equal(growthStage(plot(), cabai, "2026-12-05").stage, "perkecambahan");
  assert.equal(growthStage(plot(), cabai, "2026-12-25").stage, "vegetatif");
  assert.equal(growthStage(plot(), cabai, "2027-01-20").stage, "generatif");
  assert.equal(growthStage(plot(), cabai, "2027-03-01").stage, "siap-panen");
  assert.equal(growthStage(plot(), cabai, "2027-05-01").stage, "lewat-panen");
});

test("kebutuhan air: mm x m2 = liter, tanah pasir lebih boros, hujan mengurangi", () => {
  const base = waterNeed(plot(), cabai, "2027-01-20"); // generatif, faktor 1.15
  assert.ok(Math.abs(base.litersPerDay - 4.5 * 1.15 * 18) < 1e-9);
  const pasir = waterNeed(plot({ soilId: "pasir" }), cabai, "2027-01-20");
  assert.ok(pasir.litersPerDay > base.litersPerDay);
  assert.equal(pasir.wateringEveryDays, 1);
  const hujan = waterNeed(plot(), cabai, "2027-01-20", 2);
  assert.ok(Math.abs(hujan.litersPerDay - (4.5 * 1.15 - 2) * 18) < 1e-9);
  const banjir = waterNeed(plot(), cabai, "2027-01-20", 99);
  assert.equal(banjir.litersPerDay, 0);
  assert.equal(waterNeed(plot(), cabai, "2026-11-01").litersPerDay, 0); // belum tanam
});

test("info panen: tanggal, sisa hari, status, progres dibatasi 0-100", () => {
  const h = harvestInfo(plot(), cabai, "2026-12-21");
  assert.equal(h.harvestDate, "2027-03-01"); // 1 Des + 90 hari
  assert.equal(h.daysLeft, 70);
  assert.equal(h.status, "tumbuh");
  assert.equal(h.progressPct, 22);
  assert.equal(harvestInfo(plot(), cabai, "2027-03-05").status, "siap-panen");
  assert.equal(harvestInfo(plot(), cabai, "2027-04-01").status, "lewat-panen");
  assert.equal(harvestInfo(plot(), cabai, "2027-06-01").progressPct, 100);
  assert.equal(harvestInfo(plot({ plantingDate: "2027-01-10" }), cabai, "2026-12-21").status, "belum-tanam");
});

test("kecocokan lahan: kondisi ideal 100, sinar/suhu/tanah buruk menurunkan skor", () => {
  assert.equal(suitability(plot(), cabai, { tempC: 28 }).score, 100);
  const teduh = suitability(plot({ sunHours: 3 }), cabai, { tempC: 28 });
  assert.equal(teduh.score, 64); // -36
  const dingin = suitability(plot(), cabai, { tempC: 15 });
  assert.equal(dingin.score, 65); // selisih 6 derajat x 6, dibatasi maks 35
  const tanahSalah = suitability(plot({ soilId: "pasir" }), cabai, { tempC: 28 });
  assert.equal(tanahSalah.score, 80);
  assert.ok(tanahSalah.reasons.some((r) => r.includes("bukan pilihan utama")));
  const parah = suitability(plot({ sunHours: 0, soilId: "pasir" }), cabai, { tempC: 5 });
  assert.ok(parah.score >= 5 && parah.grade === "Tidak disarankan");
});

test("estimasi hasil diskalakan kecocokan, tidak melebihi potensi", () => {
  const ideal = yieldEstimate(plot(), cabai, { tempC: 28 });
  assert.equal(ideal.plants, 60);
  assert.ok(Math.abs(ideal.potentialKg - 48) < 1e-9);
  assert.ok(Math.abs(ideal.estimatedKg - 48) < 1e-9);
  const buruk = yieldEstimate(plot({ sunHours: 3 }), cabai, { tempC: 28 });
  assert.ok(buruk.estimatedKg < ideal.estimatedKg);
  assert.ok(buruk.factor >= 0.35);
});

test("rencana pupuk: 3 aplikasi, total gram konsisten", () => {
  const f = fertilizerPlan(plot(), cabai); // 18 m2 x 120 g
  assert.equal(f.totalGrams, 2160);
  assert.equal(f.applications.length, 3);
  assert.equal(f.applications.reduce((s, a) => s + a.grams, 0), 2160);
  assert.equal(f.applications[0].date, "2026-12-01");
  assert.equal(f.applications[1].date, "2026-12-31");
  assert.equal(f.applications[2].date, "2027-01-30");
});

test("tugas otomatis: siram berkala, pupuk, panen; semua dalam horizon", () => {
  const tasks = generateTasks(plot(), cabai, "2026-12-21", 14);
  assert.ok(tasks.length > 0);
  assert.ok(tasks.every((t) => t.date >= "2026-12-21" && t.date <= "2027-01-04"));
  assert.ok(tasks.some((t) => t.type === "siram"));
  assert.ok(tasks.some((t) => t.type === "pupuk" && t.date === "2026-12-31"));
  const ids = tasks.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  // Tanah pasir disiram tiap hari -> lebih banyak tugas siram.
  const pasir = generateTasks(plot({ soilId: "pasir" }), cabai, "2026-12-21", 14);
  assert.ok(pasir.filter((t) => t.type === "siram").length >
            tasks.filter((t) => t.type === "siram").length);
  // Panen muncul bila horizon mencakupnya.
  const dekatPanen = generateTasks(plot(), cabai, "2027-02-25", 14);
  assert.ok(dekatPanen.some((t) => t.type === "panen" && t.date === "2027-03-01"));
});

test("ringkasan menggabungkan petak dan rekap per tanaman", () => {
  const plots = [plot(), plot({ id: "p2", name: "Kangkung", cropId: "kangkung", lengthM: 3, widthM: 2, plantingDate: "2026-12-10" })];
  const s = summarize(plots, "2026-12-21", { tempC: 28 });
  assert.equal(s.totalPlots, 2);
  assert.equal(s.totalAreaM2, 24);
  assert.ok(s.totalPlants > 60);
  assert.equal(s.byCrop.length, 2);
  assert.ok(s.waterLitersToday > 0);
  assert.equal(s.harvestNext30, 1); // kangkung panen 7 Jan
  assert.equal(summarize([], "2026-12-21").totalPlots, 0);
});

test("filter: kata kunci, tanaman, dan status", () => {
  const plots = [plot(), plot({ id: "p2", name: "Teras", cropId: "tomat", plantingDate: "2026-10-01" })];
  assert.equal(filterPlots(plots, { query: "bedeng" }, "2026-12-21").length, 1);
  assert.equal(filterPlots(plots, { cropId: "tomat" }, "2026-12-21").length, 1);
  assert.equal(filterPlots(plots, { status: "tumbuh" }, "2026-12-21").length, 1);
  assert.equal(filterPlots(plots, { query: "tidak-ada" }, "2026-12-21").length, 0);
});

test("validasi menolak input tidak masuk akal", () => {
  assert.deepEqual(validatePlot(plot()), []);
  assert.ok(validatePlot(plot({ name: " " })).length > 0);
  assert.ok(validatePlot(plot({ cropId: "durian" })).length > 0);
  assert.ok(validatePlot(plot({ lengthM: -1 })).length > 0);
  assert.ok(validatePlot(plot({ plantingDate: "kemarin" })).length > 0);
  assert.ok(validatePlot(plot({ sunHours: 20 })).length > 0);
});

test("impor JSON: valid diterima, baris rusak dilewati, sampah ditolak", () => {
  const ok = parseImport(JSON.stringify({ plots: [plot(), plot({ id: "x", cropId: "durian" })] }));
  assert.equal(ok.ok, true);
  assert.equal(ok.plots.length, 1);
  assert.equal(ok.skipped.length, 1);
  assert.equal(parseImport("bukan json").ok, false);
  assert.equal(parseImport('{"foo":1}').ok, false);
  assert.equal(parseImport("[]").ok, false);
});

test("CSV berisi header dan satu baris per petak dengan kutip aman", () => {
  const csv = plotsToCSV([plot({ name: 'Bedeng "A", belakang' })], "2026-12-21", { tempC: 28 });
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes("Nama petak"));
  assert.ok(lines[1].includes('"Bedeng ""A"", belakang"'));
  assert.ok(lines[1].includes("Cabai Rawit"));
});
