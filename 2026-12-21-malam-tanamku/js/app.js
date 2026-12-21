import {
  CROPS, SOILS, cropById, soilById, analyzePlot, summarize, filterPlots,
  generateTasks, validatePlot, normalizePlot, parseImport, plotsToCSV,
  todayISO, addDays, diffDays,
} from "./core.js";

const STORAGE_KEY = "tanamku-v1";
const $ = (id) => document.getElementById(id);
const today = todayISO();

const fmtNum = (n, digits = 1) =>
  Number(n).toLocaleString("id-ID", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("id-ID", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function samplePlots() {
  return [
    { id: "contoh-cabai", name: "Bedeng Cabai Belakang", cropId: "cabai", soilId: "lempung", lengthM: 6, widthM: 3, plantingDate: addDays(today, -38), sunHours: 7, notes: "Sudah dipupuk susulan pertama." },
    { id: "contoh-kangkung", name: "Petak Kangkung Dapur", cropId: "kangkung", soilId: "lempung-berpasir", lengthM: 3, widthM: 2, plantingDate: addDays(today, -20), sunHours: 6, notes: "" },
    { id: "contoh-tomat", name: "Tomat Polybag Teras", cropId: "tomat", soilId: "lempung", lengthM: 4, widthM: 2, plantingDate: addDays(today, -70), sunHours: 6.5, notes: "Mulai memerah, cek tiap pagi." },
    { id: "contoh-jagung", name: "Lahan Jagung Timur", cropId: "jagung", soilId: "lempung-berpasir", lengthM: 12, widthM: 8, plantingDate: addDays(today, -12), sunHours: 8, notes: "" },
    { id: "contoh-selada", name: "Selada Naungan Paranet", cropId: "selada", soilId: "liat", lengthM: 2.5, widthM: 1.5, plantingDate: addDays(today, 3), sunHours: 4.5, notes: "Bibit masih di persemaian." },
  ];
}

let state = load();
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (raw && Array.isArray(raw.plots)) return { plots: raw.plots, doneTasks: raw.doneTasks || {}, env: raw.env || { tempC: 28, rainMm: 0 } };
  } catch { /* data rusak -> mulai dari contoh */ }
  return { plots: samplePlots(), doneTasks: {}, env: { tempC: 28, rainMm: 0 } };
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

let editingId = null;

function notice(message, ok = false) {
  const el = $("notice");
  el.textContent = message;
  el.className = "notice" + (ok ? " ok" : "");
  el.hidden = !message;
  if (message) setTimeout(() => { el.hidden = true; }, 6000);
}

// ---------- render ----------
const STATUS_LABEL = { "belum-tanam": "Belum tanam", tumbuh: "Sedang tumbuh", "siap-panen": "Siap panen!", "lewat-panen": "Lewat panen" };
const STAGE_LABEL = { "belum-tanam": "belum tanam", perkecambahan: "perkecambahan", vegetatif: "vegetatif", generatif: "generatif / berbuah", "siap-panen": "siap panen", "lewat-panen": "lewat masa panen" };

function bedSVG(a) {
  const { layout, crop, plot } = a;
  const W = 320, H = Math.max(90, Math.min(240, W * (plot.lengthM / plot.widthM)));
  if (layout.tooSmall)
    return `<svg viewBox="0 0 ${W} 90" role="img" aria-label="Petak terlalu kecil"><text x="${W / 2}" y="50">Petak terlalu kecil untuk jarak tanam ${crop.name}</text></svg>`;
  const shown = layout.positions.slice(0, 900);
  const r = Math.max(2.2, Math.min(9, (W / layout.cols) * 0.32));
  const circles = shown.map((p) => `<circle class="plant" cx="${(p.x * W).toFixed(1)}" cy="${(p.y * H).toFixed(1)}" r="${r.toFixed(1)}"/>`).join("");
  const more = layout.count > shown.length ? `<text x="${W / 2}" y="${H - 6}">… ${layout.count} tanaman total</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Denah ${layout.count} tanaman ${esc(crop.name)} dalam ${layout.rows} baris">${circles}${more}</svg>`;
}

function plotCard(a) {
  const { plot, crop, layout, water, harvest, yield: y, fertilizer } = a;
  const daysText = harvest.status === "belum-tanam"
    ? `Tanam ${fmtDate(plot.plantingDate)} (${Math.abs(harvest.ageDays)} hari lagi)`
    : harvest.daysLeft > 0 ? `${harvest.daysLeft} hari lagi menuju panen`
    : harvest.daysLeft === 0 ? "Panen hari ini!"
    : `Sudah ${Math.abs(harvest.daysLeft)} hari melewati perkiraan panen`;
  const nextFert = fertilizer.applications.find((f) => f.date >= today);
  return `<article class="card">
    <div class="card-head">
      <span class="icon" aria-hidden="true">${crop.icon}</span>
      <div><h3>${esc(plot.name)}</h3>
      <p>${esc(crop.name)} · ${esc(soilById(plot.soilId).name)} · ${fmtNum(plot.lengthM)}×${fmtNum(plot.widthM)} m (${fmtNum(layout.areaM2)} m²)</p></div>
      <span class="badge ${harvest.status}">${STATUS_LABEL[harvest.status]}</span>
    </div>
    <div class="bed">${bedSVG(a)}</div>
    <div>
      <div class="progress-label"><span>Fase: ${STAGE_LABEL[harvest.stage] || harvest.stage} · umur ${Math.max(0, harvest.ageDays)} hari</span><span>${harvest.progressPct}%</span></div>
      <div class="progress"><div style="width:${harvest.progressPct}%"></div></div>
      <div class="progress-label"><span>${daysText}</span><span>Panen ± ${fmtDate(harvest.harvestDate)}</span></div>
    </div>
    ${layout.tooSmall ? `<p class="warn">⚠️ Petak ${fmtNum(plot.lengthM)}×${fmtNum(plot.widthM)} m tidak muat satu pun ${esc(crop.name)} dengan jarak ${crop.spacingCm}×${crop.rowSpacingCm} cm. Perbesar petak atau pilih tanaman yang lebih rapat.</p>` : ""}
    <div class="facts">
      <div><span>Tanaman (jarak ${crop.spacingCm}×${crop.rowSpacingCm} cm)</span><b>${layout.count}</b> (${layout.rows} baris × ${layout.cols})</div>
      <div><span>Estimasi hasil</span><b>${fmtNum(y.estimatedKg, 2)} kg</b> dari potensi ${fmtNum(y.potentialKg, 2)} kg</div>
      <div><span>Air hari ini</span><b>${fmtNum(water.litersPerDay)} L/hari</b> · siram ${fmtNum(water.litersPerWatering)} L tiap ${water.wateringEveryDays} hari</div>
      <div><span>Pupuk total</span><b>${fmtNum(fertilizer.totalGrams, 0)} g</b>${nextFert ? ` · berikutnya ${fmtDate(nextFert.date)} (${nextFert.grams} g)` : " · semua aplikasi lewat"}</div>
      <div><span>Skor kecocokan lahan</span><b>${y.suitability.score}/100</b> — ${y.suitability.grade}</div>
      <div><span>Kepadatan</span><b>${fmtNum(layout.densityPerM2, 2)} tanaman/m²</b></div>
    </div>
    <ul class="reasons">${y.suitability.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    ${plot.notes ? `<p class="muted">📝 ${esc(plot.notes)}</p>` : ""}
    <div class="card-actions">
      <button data-edit="${plot.id}">Ubah</button>
      <button data-duplicate="${plot.id}">Duplikat</button>
      <button class="danger" data-delete="${plot.id}">Hapus</button>
    </div>
  </article>`;
}

function render() {
  const env = state.env;
  const summary = summarize(state.plots, today, env);
  $("stats").innerHTML = [
    [`${summary.totalPlots}`, "petak aktif"],
    [`${fmtNum(summary.totalAreaM2)} m²`, "total luas lahan"],
    [`${summary.totalPlants.toLocaleString("id-ID")}`, "tanaman tertanam"],
    [`${fmtNum(summary.waterLitersToday)} L`, "kebutuhan air hari ini"],
    [`${fmtNum(summary.estimatedYieldKg, 1)} kg`, "estimasi total hasil"],
    [`${summary.readyToHarvest} siap · ${summary.harvestNext30} ≤30 hari`, "panen terdekat"],
  ].map(([v, l]) => `<div class="stat"><div class="value">${v}</div><div class="label">${l}</div></div>`).join("");

  const filtered = filterPlots(state.plots, {
    query: $("search").value, cropId: $("filterCrop").value, status: $("filterStatus").value,
  }, today);
  let analyses = filtered.map((p) => analyzePlot(p, today, env)).filter(Boolean);
  const sort = $("sortBy").value;
  analyses.sort((a, b) =>
    sort === "nama" ? a.plot.name.localeCompare(b.plot.name)
    : sort === "luas" ? b.layout.areaM2 - a.layout.areaM2
    : sort === "air" ? b.water.litersPerDay - a.water.litersPerDay
    : a.harvest.daysLeft - b.harvest.daysLeft);
  $("plotGrid").innerHTML = analyses.map(plotCard).join("");
  $("emptyState").hidden = analyses.length > 0;

  // Tugas 14 hari
  const tasks = state.plots
    .flatMap((p) => { const c = cropById(p.cropId); return c ? generateTasks(p, c, today, 14) : []; })
    .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  $("taskList").innerHTML = tasks.map((t) => {
    const done = !!state.doneTasks[t.id];
    const rel = diffDays(today, t.date);
    const when = rel === 0 ? "Hari ini" : rel === 1 ? "Besok" : fmtDate(t.date);
    return `<li class="${done ? "done" : ""}">
      <input type="checkbox" data-task="${esc(t.id)}" ${done ? "checked" : ""} aria-label="Tandai selesai: ${esc(t.label)}">
      <span class="when">${when}</span><label>${esc(t.label)}</label></li>`;
  }).join("");
  $("taskEmpty").hidden = tasks.length > 0;

  // Grafik air
  const maxWater = Math.max(1, ...summary.analyses.map((a) => a.water.litersPerDay));
  $("waterChart").innerHTML = summary.analyses.length
    ? [...summary.analyses].sort((a, b) => b.water.litersPerDay - a.water.litersPerDay).map((a) =>
        `<div class="bar-row"><span title="${esc(a.plot.name)}">${a.crop.icon} ${esc(a.plot.name.split(" ").slice(0, 2).join(" "))}</span>
         <div class="bar-track"><div class="bar-fill" style="width:${(a.water.litersPerDay / maxWater) * 100}%"></div></div>
         <span class="num">${fmtNum(a.water.litersPerDay)} L</span></div>`).join("")
    : `<p class="muted">Belum ada petak.</p>`;

  // Linimasa: jendela dari tanam terawal sampai panen terakhir
  if (summary.analyses.length) {
    const starts = summary.analyses.map((a) => a.plot.plantingDate);
    const ends = summary.analyses.map((a) => a.harvest.harvestDate);
    const min = starts.concat(today).sort()[0], max = ends.concat(today).sort().at(-1);
    const span = Math.max(1, diffDays(min, max));
    const pct = (iso) => Math.max(0, Math.min(100, (diffDays(min, iso) / span) * 100));
    $("timeline").innerHTML = [...summary.analyses]
      .sort((a, b) => a.harvest.harvestDate.localeCompare(b.harvest.harvestDate))
      .map((a) => `<div class="tl-row"><span title="${esc(a.plot.name)}">${a.crop.icon} ${esc(a.plot.name.split(" ").slice(0, 2).join(" "))}</span>
        <div><div class="tl-track"><div class="tl-bar" style="left:${pct(a.plot.plantingDate)}%;width:${Math.max(2, pct(a.harvest.harvestDate) - pct(a.plot.plantingDate))}%"></div>
        <div class="tl-today" style="left:${pct(today)}%" title="Hari ini"></div></div>
        <span class="tl-date">${fmtDate(a.plot.plantingDate)} → panen ${fmtDate(a.harvest.harvestDate)}</span></div></div>`).join("")
      + `<p class="muted">Garis oranye = hari ini (${fmtDate(today)}).</p>`;
  } else $("timeline").innerHTML = `<p class="muted">Belum ada petak.</p>`;

  $("cropRecap").innerHTML = summary.byCrop.length
    ? `<table class="recap"><thead><tr><th>Tanaman</th><th class="num">Petak</th><th class="num">Tanaman</th><th class="num">Luas</th><th class="num">Est. hasil</th></tr></thead>
       <tbody>${summary.byCrop.map((r) => `<tr><td>${r.crop.icon} ${esc(r.crop.name)}</td><td class="num">${r.plots}</td><td class="num">${r.plants}</td><td class="num">${fmtNum(r.areaM2)} m²</td><td class="num">${fmtNum(r.estimatedKg, 1)} kg</td></tr>`).join("")}</tbody></table>`
    : `<p class="muted">Belum ada petak.</p>`;
}

// ---------- form ----------
function fillSelects() {
  $("filterCrop").innerHTML = `<option value="">Semua tanaman</option>` +
    CROPS.map((c) => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join("");
  $("formCrop").innerHTML = CROPS.map((c) =>
    `<option value="${c.id}">${c.icon} ${c.name} — panen ±${c.daysToHarvest} hari, jarak ${c.spacingCm}×${c.rowSpacingCm} cm</option>`).join("");
  $("formSoil").innerHTML = SOILS.map((s) => `<option value="${s.id}">${s.name} — ${s.note}</option>`).join("");
}

function formData() {
  const fd = new FormData($("plotForm"));
  return {
    name: fd.get("name"), cropId: fd.get("cropId"), soilId: fd.get("soilId"),
    plantingDate: fd.get("plantingDate"), lengthM: fd.get("lengthM"),
    widthM: fd.get("widthM"), sunHours: fd.get("sunHours"), notes: fd.get("notes"),
  };
}

function updatePreview() {
  const data = formData();
  const errors = validatePlot(data);
  if (errors.length) { $("formPreview").textContent = "Lengkapi formulir untuk melihat pratinjau perhitungan."; return; }
  const a = analyzePlot(normalizePlot(data, "pratinjau"), today, state.env);
  $("formPreview").innerHTML =
    `Pratinjau: <b>${a.layout.count} tanaman</b> (${a.layout.rows} baris × ${a.layout.cols}) di ${fmtNum(a.layout.areaM2)} m² · ` +
    `panen ± <b>${fmtDate(a.harvest.harvestDate)}</b> · air <b>${fmtNum(a.water.litersPerDay)} L/hari</b> · ` +
    `pupuk total <b>${fmtNum(a.fertilizer.totalGrams, 0)} g</b> · estimasi hasil <b>${fmtNum(a.yield.estimatedKg, 2)} kg</b> · ` +
    `kecocokan <b>${a.yield.suitability.score}/100</b> (${a.yield.suitability.grade}).`;
}

function openDialog(plot = null) {
  editingId = plot ? plot.id : null;
  $("dialogTitle").textContent = plot ? `Ubah petak — ${plot.name}` : "Petak baru";
  const form = $("plotForm");
  form.reset();
  const values = plot || { cropId: "cabai", soilId: "lempung", plantingDate: today, lengthM: 4, widthM: 2, sunHours: 6, name: "", notes: "" };
  for (const [k, v] of Object.entries(values)) if (form.elements[k]) form.elements[k].value = v;
  $("formError").hidden = true;
  updatePreview();
  $("plotDialog").showModal();
}

// ---------- ekspor / impor ----------
function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ---------- events ----------
function init() {
  fillSelects();
  $("envTemp").value = state.env.tempC;
  $("envRain").value = state.env.rainMm;
  for (const id of ["search", "filterCrop", "filterStatus", "sortBy"])
    $(id).addEventListener("input", render);
  for (const [id, key] of [["envTemp", "tempC"], ["envRain", "rainMm"]])
    $(id).addEventListener("input", (e) => {
      state.env[key] = Number(e.target.value) || 0;
      save(); render();
    });

  $("btnAdd").addEventListener("click", () => openDialog());
  $("btnCancel").addEventListener("click", () => $("plotDialog").close());
  $("plotForm").addEventListener("input", updatePreview);
  $("plotForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const data = formData();
    const errors = validatePlot(data);
    if (errors.length) {
      const el = $("formError");
      el.textContent = errors.join(" ");
      el.hidden = false;
      return;
    }
    if (editingId) {
      const i = state.plots.findIndex((p) => p.id === editingId);
      if (i >= 0) state.plots[i] = normalizePlot(data, editingId);
      notice(`Petak "${data.name}" diperbarui.`, true);
    } else {
      state.plots.unshift(normalizePlot(data));
      notice(`Petak "${data.name}" ditambahkan.`, true);
    }
    save(); render();
    $("plotDialog").close();
  });

  $("plotGrid").addEventListener("click", (e) => {
    const edit = e.target.closest("[data-edit]")?.dataset.edit;
    const del = e.target.closest("[data-delete]")?.dataset.delete;
    const dup = e.target.closest("[data-duplicate]")?.dataset.duplicate;
    if (edit) openDialog(state.plots.find((p) => p.id === edit));
    if (del) {
      const plot = state.plots.find((p) => p.id === del);
      if (plot && confirm(`Hapus petak "${plot.name}"? Tugas terkaitnya ikut hilang.`)) {
        state.plots = state.plots.filter((p) => p.id !== del);
        save(); render();
        notice(`Petak "${plot.name}" dihapus.`, true);
      }
    }
    if (dup) {
      const plot = state.plots.find((p) => p.id === dup);
      if (plot) {
        state.plots.unshift({ ...plot, id: `petak-${Date.now().toString(36)}`, name: `${plot.name} (salinan)` });
        save(); render();
        notice(`Petak "${plot.name}" diduplikat.`, true);
      }
    }
  });

  $("taskList").addEventListener("change", (e) => {
    const id = e.target.dataset.task;
    if (!id) return;
    if (e.target.checked) state.doneTasks[id] = today;
    else delete state.doneTasks[id];
    save(); render();
  });

  $("btnExportJson").addEventListener("click", () =>
    download(`tanamku-${today}.json`, JSON.stringify({ exportedAt: today, plots: state.plots }, null, 2), "application/json"));
  $("btnExportCsv").addEventListener("click", () =>
    download(`tanamku-${today}.csv`, plotsToCSV(state.plots, today, state.env), "text/csv"));
  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const result = parseImport(await file.text());
    if (!result.ok) { notice(`Impor gagal: ${result.error}`); return; }
    if (!confirm(`Impor ${result.plots.length} petak? Data petak saat ini akan diganti.`)) return;
    state.plots = result.plots;
    save(); render();
    notice(`Berhasil impor ${result.plots.length} petak${result.skipped.length ? `, ${result.skipped.length} baris dilewati karena tidak valid` : ""}.`, true);
  });
  $("btnSample").addEventListener("click", () => {
    if (!confirm("Ganti semua petak dengan data contoh?")) return;
    state.plots = samplePlots();
    state.doneTasks = {};
    save(); render();
    notice("Data contoh dimuat.", true);
  });

  render();
}

init();
