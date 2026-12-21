// TanamKu — logika inti murni (tanpa DOM), diuji dengan node --test.
// Semua tanggal memakai format ISO "YYYY-MM-DD" dan dihitung dalam UTC
// supaya hasil tidak bergeser karena zona waktu.

export const CROPS = [
  { id: "cabai",    name: "Cabai Rawit",  icon: "🌶️", category: "Sayur buah", spacingCm: 50, rowSpacingCm: 60, daysToHarvest: 90,  germinationDays: 14, waterMmPerDay: 4.5, yieldKgPerPlant: 0.8,  sunHoursMin: 6, tempMin: 21, tempMax: 32, fertilizerGPerM2: 120, soils: ["lempung", "lempung-berpasir"] },
  { id: "tomat",    name: "Tomat",        icon: "🍅", category: "Sayur buah", spacingCm: 50, rowSpacingCm: 70, daysToHarvest: 75,  germinationDays: 7,  waterMmPerDay: 5.0, yieldKgPerPlant: 2.5,  sunHoursMin: 6, tempMin: 20, tempMax: 30, fertilizerGPerM2: 150, soils: ["lempung", "lempung-berpasir"] },
  { id: "kangkung", name: "Kangkung",     icon: "🥬", category: "Sayur daun", spacingCm: 15, rowSpacingCm: 20, daysToHarvest: 28,  germinationDays: 3,  waterMmPerDay: 6.0, yieldKgPerPlant: 0.15, sunHoursMin: 5, tempMin: 22, tempMax: 34, fertilizerGPerM2: 80,  soils: ["lempung", "liat", "lempung-berpasir"] },
  { id: "bayam",    name: "Bayam",        icon: "🌿", category: "Sayur daun", spacingCm: 15, rowSpacingCm: 25, daysToHarvest: 30,  germinationDays: 4,  waterMmPerDay: 4.0, yieldKgPerPlant: 0.12, sunHoursMin: 5, tempMin: 20, tempMax: 32, fertilizerGPerM2: 70,  soils: ["lempung", "lempung-berpasir"] },
  { id: "sawi",     name: "Sawi Hijau",   icon: "🥦", category: "Sayur daun", spacingCm: 25, rowSpacingCm: 30, daysToHarvest: 40,  germinationDays: 4,  waterMmPerDay: 4.5, yieldKgPerPlant: 0.25, sunHoursMin: 5, tempMin: 18, tempMax: 30, fertilizerGPerM2: 90,  soils: ["lempung", "liat"] },
  { id: "terong",   name: "Terong Ungu",  icon: "🍆", category: "Sayur buah", spacingCm: 60, rowSpacingCm: 70, daysToHarvest: 80,  germinationDays: 10, waterMmPerDay: 4.5, yieldKgPerPlant: 2.0,  sunHoursMin: 6, tempMin: 22, tempMax: 33, fertilizerGPerM2: 130, soils: ["lempung", "lempung-berpasir"] },
  { id: "timun",    name: "Mentimun",     icon: "🥒", category: "Sayur buah", spacingCm: 60, rowSpacingCm: 100, daysToHarvest: 45, germinationDays: 4,  waterMmPerDay: 5.5, yieldKgPerPlant: 3.0,  sunHoursMin: 6, tempMin: 21, tempMax: 32, fertilizerGPerM2: 110, soils: ["lempung-berpasir", "lempung"] },
  { id: "wortel",   name: "Wortel",       icon: "🥕", category: "Umbi",       spacingCm: 8,  rowSpacingCm: 25, daysToHarvest: 80,  germinationDays: 12, waterMmPerDay: 3.5, yieldKgPerPlant: 0.1,  sunHoursMin: 5, tempMin: 16, tempMax: 26, fertilizerGPerM2: 60,  soils: ["lempung-berpasir", "pasir"] },
  { id: "jagung",   name: "Jagung Manis", icon: "🌽", category: "Pangan",     spacingCm: 25, rowSpacingCm: 75, daysToHarvest: 75,  germinationDays: 5,  waterMmPerDay: 5.0, yieldKgPerPlant: 0.35, sunHoursMin: 7, tempMin: 21, tempMax: 34, fertilizerGPerM2: 140, soils: ["lempung", "lempung-berpasir"] },
  { id: "kacang",   name: "Kacang Panjang", icon: "🫘", category: "Sayur buah", spacingCm: 40, rowSpacingCm: 60, daysToHarvest: 55, germinationDays: 5, waterMmPerDay: 4.0, yieldKgPerPlant: 0.9, sunHoursMin: 6, tempMin: 22, tempMax: 33, fertilizerGPerM2: 60, soils: ["lempung-berpasir", "lempung", "pasir"] },
  { id: "bawang",   name: "Bawang Merah", icon: "🧅", category: "Umbi",       spacingCm: 15, rowSpacingCm: 20, daysToHarvest: 65,  germinationDays: 7,  waterMmPerDay: 3.5, yieldKgPerPlant: 0.08, sunHoursMin: 6, tempMin: 20, tempMax: 32, fertilizerGPerM2: 100, soils: ["lempung-berpasir", "pasir"] },
  { id: "selada",   name: "Selada",       icon: "🥗", category: "Sayur daun", spacingCm: 25, rowSpacingCm: 30, daysToHarvest: 45,  germinationDays: 5,  waterMmPerDay: 4.0, yieldKgPerPlant: 0.2,  sunHoursMin: 4, tempMin: 15, tempMax: 25, fertilizerGPerM2: 70,  soils: ["lempung", "liat"] },
];

export const SOILS = [
  { id: "lempung",          name: "Lempung",          waterFactor: 1.0,  wateringEveryDays: 2, note: "Seimbang, menahan air & nutrisi dengan baik." },
  { id: "lempung-berpasir", name: "Lempung berpasir", waterFactor: 1.15, wateringEveryDays: 2, note: "Drainase bagus, perlu air sedikit lebih banyak." },
  { id: "pasir",            name: "Pasir",            waterFactor: 1.4,  wateringEveryDays: 1, note: "Cepat kering — siram sedikit tapi sering." },
  { id: "liat",             name: "Liat / lempung berat", waterFactor: 0.8, wateringEveryDays: 3, note: "Menahan air lama; hati-hati genangan." },
];

export const cropById = (id) => CROPS.find((c) => c.id === id) || null;
export const soilById = (id) => SOILS.find((s) => s.id === id) || SOILS[0];

// ---------- tanggal ----------
const DAY_MS = 86400000;
export function parseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}
export const toISO = (d) => d.toISOString().slice(0, 10);
export function addDays(iso, n) {
  const d = parseISO(iso);
  return d ? toISO(new Date(d.getTime() + n * DAY_MS)) : null;
}
export function diffDays(fromIso, toIso) {
  const a = parseISO(fromIso), b = parseISO(toIso);
  return a && b ? Math.round((b - a) / DAY_MS) : null;
}
export function todayISO(now = new Date()) {
  return toISO(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

// ---------- layout tanam ----------
// Petak persegi panjang lengthM (arah baris) x widthM. Tanaman diletakkan
// dengan jarak antar-tanaman spacingCm dan jarak antar-baris rowSpacingCm,
// diberi margin setengah jarak di tepi supaya tidak mepet batas petak.
export function plantLayout(plot, crop) {
  const lengthCm = plot.lengthM * 100, widthCm = plot.widthM * 100;
  const cols = Math.floor(widthCm / crop.spacingCm);
  const rows = Math.floor(lengthCm / crop.rowSpacingCm);
  const count = Math.max(0, cols) * Math.max(0, rows);
  const positions = [];
  if (count > 0) {
    const usedW = (cols - 1) * crop.spacingCm, usedL = (rows - 1) * crop.rowSpacingCm;
    const offX = (widthCm - usedW) / 2, offY = (lengthCm - usedL) / 2;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        positions.push({ x: (offX + c * crop.spacingCm) / widthCm, y: (offY + r * crop.rowSpacingCm) / lengthCm });
  }
  const areaM2 = plot.lengthM * plot.widthM;
  return {
    rows: Math.max(0, rows), cols: Math.max(0, cols), count, positions, areaM2,
    densityPerM2: areaM2 > 0 ? count / areaM2 : 0,
    tooSmall: count === 0,
  };
}

// ---------- fase tumbuh & air ----------
export function growthStage(plot, crop, today) {
  const age = diffDays(plot.plantingDate, today);
  if (age === null) return { ageDays: null, stage: "tidak-valid", ratio: 0, waterFactor: 1 };
  const ratio = age / crop.daysToHarvest;
  if (age < 0) return { ageDays: age, stage: "belum-tanam", ratio, waterFactor: 0 };
  if (age <= crop.germinationDays) return { ageDays: age, stage: "perkecambahan", ratio, waterFactor: 0.6 };
  if (ratio < 0.45) return { ageDays: age, stage: "vegetatif", ratio, waterFactor: 0.9 };
  if (ratio < 0.85) return { ageDays: age, stage: "generatif", ratio, waterFactor: 1.15 };
  if (ratio <= 1.15) return { ageDays: age, stage: "siap-panen", ratio, waterFactor: 0.8 };
  return { ageDays: age, stage: "lewat-panen", ratio, waterFactor: 0.5 };
}

// 1 mm air di atas 1 m² = 1 liter. Hujan hari ini mengurangi kebutuhan siram.
export function waterNeed(plot, crop, today, rainMm = 0) {
  const soil = soilById(plot.soilId);
  const stage = growthStage(plot, crop, today);
  const areaM2 = plot.lengthM * plot.widthM;
  const grossMm = crop.waterMmPerDay * soil.waterFactor * stage.waterFactor;
  const netMm = Math.max(0, grossMm - Math.max(0, rainMm));
  return {
    areaM2, grossMm, netMm,
    litersPerDay: netMm * areaM2,
    litersPerWatering: netMm * areaM2 * soil.wateringEveryDays,
    wateringEveryDays: soil.wateringEveryDays,
    stage,
  };
}

// ---------- panen, hasil, pupuk ----------
export function harvestInfo(plot, crop, today) {
  const harvestDate = addDays(plot.plantingDate, crop.daysToHarvest);
  const daysLeft = diffDays(today, harvestDate);
  const stage = growthStage(plot, crop, today);
  const status = stage.stage === "belum-tanam" ? "belum-tanam"
    : daysLeft > 0 ? "tumbuh"
    : daysLeft >= -14 ? "siap-panen" : "lewat-panen";
  return {
    harvestDate, daysLeft, status,
    progressPct: Math.max(0, Math.min(100, Math.round(stage.ratio * 100))),
    ageDays: stage.ageDays, stage: stage.stage,
  };
}

export function suitability(plot, crop, env = {}) {
  const reasons = [];
  let score = 100;
  const sun = Number(env.sunHours ?? plot.sunHours ?? 6);
  if (sun < crop.sunHoursMin) {
    const penalty = Math.min(40, (crop.sunHoursMin - sun) * 12);
    score -= penalty;
    reasons.push(`Sinar ${sun} jam/hari di bawah kebutuhan ${crop.name} (${crop.sunHoursMin} jam).`);
  } else reasons.push(`Sinar cukup (${sun} ≥ ${crop.sunHoursMin} jam/hari).`);
  const temp = Number(env.tempC ?? 28);
  if (temp < crop.tempMin || temp > crop.tempMax) {
    const off = temp < crop.tempMin ? crop.tempMin - temp : temp - crop.tempMax;
    score -= Math.min(35, off * 6);
    reasons.push(`Suhu ${temp}°C di luar rentang ideal ${crop.tempMin}–${crop.tempMax}°C.`);
  } else reasons.push(`Suhu ${temp}°C dalam rentang ideal ${crop.tempMin}–${crop.tempMax}°C.`);
  if (!crop.soils.includes(plot.soilId)) {
    score -= 20;
    reasons.push(`Tanah ${soilById(plot.soilId).name} bukan pilihan utama ${crop.name}.`);
  } else reasons.push(`Tanah ${soilById(plot.soilId).name} cocok untuk ${crop.name}.`);
  score = Math.max(5, Math.min(100, Math.round(score)));
  const grade = score >= 85 ? "Sangat cocok" : score >= 65 ? "Cocok" : score >= 45 ? "Kurang cocok" : "Tidak disarankan";
  return { score, grade, reasons };
}

export function yieldEstimate(plot, crop, env = {}) {
  const layout = plantLayout(plot, crop);
  const suit = suitability(plot, crop, env);
  // Hasil realistis diskalakan kecocokan lahan, dibatasi 0.35–1.0 dari potensi.
  const factor = Math.max(0.35, Math.min(1, suit.score / 100));
  return {
    plants: layout.count,
    potentialKg: layout.count * crop.yieldKgPerPlant,
    estimatedKg: layout.count * crop.yieldKgPerPlant * factor,
    factor, suitability: suit,
  };
}

export function fertilizerPlan(plot, crop) {
  const areaM2 = plot.lengthM * plot.widthM;
  const totalGrams = Math.round(areaM2 * crop.fertilizerGPerM2);
  const offsets = [0, Math.round(crop.daysToHarvest / 3), Math.round((2 * crop.daysToHarvest) / 3)];
  const perApplication = Math.round(totalGrams / offsets.length);
  return {
    totalGrams, perApplication,
    applications: offsets.map((off, i) => ({
      date: addDays(plot.plantingDate, off),
      grams: i === offsets.length - 1 ? totalGrams - perApplication * (offsets.length - 1) : perApplication,
      label: ["Pupuk dasar", "Pupuk susulan 1", "Pupuk susulan 2"][i],
    })),
  };
}

// ---------- tugas perawatan otomatis ----------
export function generateTasks(plot, crop, today, horizonDays = 14) {
  const tasks = [];
  const soil = soilById(plot.soilId);
  const end = addDays(today, horizonDays);
  const harvest = addDays(plot.plantingDate, crop.daysToHarvest);
  const push = (date, type, label) => {
    if (date && date >= today && date <= end)
      tasks.push({ id: `${plot.id}:${type}:${date}`, plotId: plot.id, date, type, label });
  };
  // Penyiraman: mulai dari tanggal tanam, tiap wateringEveryDays hari,
  // berhenti setelah lewat masa panen (+7 hari toleransi).
  const waterUntil = addDays(harvest, 7);
  for (let d = plot.plantingDate; d && d <= waterUntil; d = addDays(d, soil.wateringEveryDays)) {
    push(d, "siram", `Siram ${plot.name} (${crop.name})`);
    if (d > end && diffDays(end, d) > soil.wateringEveryDays) break;
  }
  for (const app of fertilizerPlan(plot, crop).applications)
    push(app.date, "pupuk", `${app.label} ${plot.name}: ±${app.grams} g`);
  for (let d = addDays(plot.plantingDate, 10); d && d < harvest; d = addDays(d, 14))
    push(d, "siang", `Penyiangan gulma ${plot.name}`);
  push(addDays(plot.plantingDate, crop.germinationDays), "cek", `Cek perkecambahan ${plot.name}`);
  push(harvest, "panen", `Panen ${plot.name} (${crop.name})`);
  return tasks.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

// ---------- ringkasan & filter ----------
export function analyzePlot(plot, today, env = {}) {
  const crop = cropById(plot.cropId);
  if (!crop) return null;
  return {
    plot, crop,
    layout: plantLayout(plot, crop),
    water: waterNeed(plot, crop, today, env.rainMm || 0),
    harvest: harvestInfo(plot, crop, today),
    yield: yieldEstimate(plot, crop, env),
    fertilizer: fertilizerPlan(plot, crop),
  };
}

export function summarize(plots, today, env = {}) {
  const analyses = plots.map((p) => analyzePlot(p, today, env)).filter(Boolean);
  const byCrop = {};
  for (const a of analyses) {
    byCrop[a.crop.id] = byCrop[a.crop.id] || { crop: a.crop, plots: 0, plants: 0, areaM2: 0, estimatedKg: 0 };
    byCrop[a.crop.id].plots += 1;
    byCrop[a.crop.id].plants += a.layout.count;
    byCrop[a.crop.id].areaM2 += a.layout.areaM2;
    byCrop[a.crop.id].estimatedKg += a.yield.estimatedKg;
  }
  return {
    analyses,
    totalPlots: analyses.length,
    totalAreaM2: analyses.reduce((s, a) => s + a.layout.areaM2, 0),
    totalPlants: analyses.reduce((s, a) => s + a.layout.count, 0),
    waterLitersToday: analyses.reduce((s, a) => s + a.water.litersPerDay, 0),
    estimatedYieldKg: analyses.reduce((s, a) => s + a.yield.estimatedKg, 0),
    readyToHarvest: analyses.filter((a) => a.harvest.status === "siap-panen").length,
    harvestNext30: analyses.filter((a) => a.harvest.daysLeft >= 0 && a.harvest.daysLeft <= 30).length,
    byCrop: Object.values(byCrop).sort((a, b) => b.areaM2 - a.areaM2),
  };
}

export function filterPlots(plots, { query = "", cropId = "", status = "" } = {}, today) {
  const q = query.trim().toLowerCase();
  return plots.filter((p) => {
    const crop = cropById(p.cropId);
    if (cropId && p.cropId !== cropId) return false;
    if (q && !`${p.name} ${crop ? crop.name : ""} ${p.notes || ""}`.toLowerCase().includes(q)) return false;
    if (status && crop && harvestInfo(p, crop, today).status !== status) return false;
    return true;
  });
}

// ---------- validasi & impor/ekspor ----------
export function validatePlot(input) {
  const errors = [];
  if (!String(input.name || "").trim()) errors.push("Nama petak wajib diisi.");
  if (!cropById(input.cropId)) errors.push("Tanaman tidak dikenal.");
  if (!SOILS.some((s) => s.id === input.soilId)) errors.push("Jenis tanah tidak dikenal.");
  for (const [key, label] of [["lengthM", "Panjang"], ["widthM", "Lebar"]]) {
    const v = Number(input[key]);
    if (!Number.isFinite(v) || v <= 0 || v > 200) errors.push(`${label} harus 0–200 meter.`);
  }
  if (!parseISO(input.plantingDate)) errors.push("Tanggal tanam tidak valid (YYYY-MM-DD).");
  const sun = Number(input.sunHours);
  if (!Number.isFinite(sun) || sun < 0 || sun > 14) errors.push("Jam sinar harus 0–14.");
  return errors;
}

export function normalizePlot(input, id) {
  return {
    id: id || input.id || `petak-${Date.now().toString(36)}`,
    name: String(input.name).trim(),
    cropId: input.cropId,
    soilId: input.soilId,
    lengthM: Number(input.lengthM),
    widthM: Number(input.widthM),
    plantingDate: input.plantingDate,
    sunHours: Number(input.sunHours ?? 6),
    notes: String(input.notes || "").trim(),
  };
}

export function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: "File bukan JSON yang valid." }; }
  const list = Array.isArray(data) ? data : data.plots;
  if (!Array.isArray(list)) return { ok: false, error: "JSON harus berupa array petak atau { plots: [...] }." };
  const plots = [], errors = [];
  list.forEach((raw, i) => {
    const errs = validatePlot(raw || {});
    if (errs.length) errors.push(`Baris ${i + 1}: ${errs.join(" ")}`);
    else plots.push(normalizePlot(raw, raw.id || `impor-${i + 1}`));
  });
  if (!plots.length) return { ok: false, error: errors.join(" ") || "Tidak ada petak valid." };
  return { ok: true, plots, skipped: errors };
}

const csvCell = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
export function plotsToCSV(plots, today, env = {}) {
  const head = ["Nama petak", "Tanaman", "Tanah", "Panjang (m)", "Lebar (m)", "Luas (m2)", "Jumlah tanaman", "Tanggal tanam", "Perkiraan panen", "Sisa hari", "Air (L/hari)", "Estimasi hasil (kg)", "Skor kecocokan"];
  const rows = plots.map((p) => {
    const a = analyzePlot(p, today, env);
    if (!a) return [p.name, p.cropId, p.soilId, p.lengthM, p.widthM, "", "", p.plantingDate, "", "", "", "", ""];
    return [p.name, a.crop.name, soilById(p.soilId).name, p.lengthM, p.widthM,
      a.layout.areaM2.toFixed(2), a.layout.count, p.plantingDate, a.harvest.harvestDate,
      a.harvest.daysLeft, a.water.litersPerDay.toFixed(1), a.yield.estimatedKg.toFixed(2), a.yield.suitability.score];
  });
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
