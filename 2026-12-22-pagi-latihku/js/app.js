"use strict";
/* LatihKu app — UI, penyimpanan localStorage, grafik canvas. */
const C = window.LatihKuCore;
const LS_KEY = "latihku.sessions.v1";
const $ = (sel) => document.querySelector(sel);
const fmt = (n) => Number(n || 0).toLocaleString("id-ID", { maximumFractionDigits: 1 });
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let sessions = load();
let editingId = null;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || "[]");
    return Array.isArray(raw) ? raw.map(C.normalizeSession) : [];
  } catch { return []; }
}
function save() { localStorage.setItem(LS_KEY, JSON.stringify(sessions)); }
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 3400);
}

/* ---------- Data contoh: 6 minggu progres realistis ---------- */
function sampleData() {
  const out = [];
  const plan = [
    { title: "Push — dada/bahu/trisep", sets: [["bench-press", 50, 8], ["overhead-press", 30, 8], ["incline-db-press", 18, 10], ["tricep-pushdown", 25, 12]] },
    { title: "Pull — punggung/bisep", sets: [["deadlift", 90, 5], ["barbell-row", 50, 9], ["lat-pulldown", 45, 10], ["bicep-curl", 12, 11]] },
    { title: "Legs — kaki", sets: [["squat", 70, 7], ["romanian-deadlift", 60, 9], ["leg-press", 120, 10], ["calf-raise", 40, 14]] },
  ];
  for (let week = 5; week >= 0; week--) {
    plan.forEach((day, di) => {
      const date = C.addDays(todayISO(), -(week * 7 + (2 - di) * 2 + 1));
      const growth = (5 - week) * 2.5;
      const sets = [];
      for (const [id, base, reps] of day.sets) {
        const w = base + (id === "deadlift" || id === "squat" || id === "leg-press" ? growth * 2 : growth);
        for (let s = 0; s < 3; s++) {
          sets.push({ exerciseId: id, weight: w, reps: Math.max(3, reps - (s === 2 ? 1 : 0)), rpe: 7 + s });
        }
      }
      out.push(C.normalizeSession({ date, title: day.title, durationMin: 62 + di * 6, notes: week === 0 && di === 0 ? "Bench terasa ringan!" : "", sets }));
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- Render ---------- */
function render() {
  renderStats(); renderWeekly(); renderHeatmap(); renderTrend();
  renderMuscles(); renderPRs(); renderSuggestions(); renderSessions();
}
function renderStats() {
  const ref = todayISO();
  const totalVolume = sessions.reduce((a, s) => a + C.sessionStats(s).volume, 0);
  const last28 = sessions.filter((s) => s.date >= C.addDays(ref, -27));
  const prs = C.personalRecords(sessions);
  const bestBench = prs["bench-press"] ? prs["bench-press"].maxE1RM : 0;
  const cards = [
    [sessions.length, "total sesi tercatat"],
    [`${fmt(totalVolume)} kg`, "total volume diangkat"],
    [last28.length, "sesi dalam 28 hari terakhir"],
    [`${C.weeklyStreak(sessions, ref, 2)} minggu`, "streak ≥2 sesi/minggu"],
    [bestBench ? `${fmt(bestBench)} kg` : "—", "estimasi 1RM bench press"],
  ];
  $("#stats").innerHTML = cards.map(([v, l]) =>
    `<div class="stat"><div class="value">${esc(v)}</div><div class="label">${esc(l)}</div></div>`).join("");
}
function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || canvas.parentElement.clientWidth - 40;
  const h = 220;
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.height = h + "px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}
function renderWeekly() {
  const data = C.weeklyVolume(sessions, 8, todayISO());
  const { ctx, w, h } = setupCanvas($("#chart-weekly"));
  const max = Math.max(1, ...data.map((d) => d.volume));
  const pad = 34, bw = (w - pad * 2) / data.length;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#2a3947"; ctx.fillStyle = "#93a5b5"; ctx.font = "11px system-ui";
  for (let i = 0; i <= 3; i++) {
    const y = 14 + (h - 52) * (i / 3);
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(w - 8, y); ctx.stroke();
    ctx.fillText(fmt(max * (1 - i / 3)), 2, y + 3);
  }
  data.forEach((d, i) => {
    const bh = (h - 52) * (d.volume / max);
    const x = pad + i * bw + 5, y = h - 38 - bh;
    const grad = ctx.createLinearGradient(0, y, 0, h - 38);
    grad.addColorStop(0, "#ffb347"); grad.addColorStop(1, "#ff7a1a");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(x, y, bw - 10, Math.max(bh, d.volume ? 3 : 0), 5); ctx.fill();
    ctx.fillStyle = "#93a5b5";
    ctx.fillText(d.weekStart.slice(5), x, h - 20);
    if (d.volume) ctx.fillText(`${d.sessions}×`, x, y - 5);
  });
  const active = data.filter((d) => d.volume > 0);
  $("#weekly-note").textContent = active.length
    ? `Rata-rata ${fmt(active.reduce((a, d) => a + d.volume, 0) / active.length)} kg/minggu pada minggu aktif. Minggu ini: ${fmt(data[data.length - 1].volume)} kg dari ${data[data.length - 1].sessions} sesi.`
    : "Belum ada volume tercatat dalam 8 minggu terakhir.";
}
function renderHeatmap() {
  const days = C.consistencyGrid(sessions, 12, todayISO());
  const max = Math.max(1, ...days.map((d) => d.volume));
  $("#heatmap").innerHTML = days.map((d) => {
    const level = d.volume === 0 ? 0 : Math.min(4, 1 + Math.floor((d.volume / max) * 3.99));
    return `<i class="hm-${level}${d.future ? " future" : ""}" title="${d.date}: ${fmt(d.volume)} kg"></i>`;
  }).join("");
  const trained = days.filter((d) => d.volume > 0).length;
  $("#streak-note").textContent = `${trained} hari latihan / 84 hari`;
}
function renderTrend() {
  const select = $("#trend-exercise");
  if (!select.options.length) {
    select.innerHTML = C.EXERCISES.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("");
    select.value = "bench-press";
    select.addEventListener("change", renderTrend);
  }
  const series = C.e1rmSeries(sessions, select.value);
  const { ctx, w, h } = setupCanvas($("#chart-trend"));
  ctx.clearRect(0, 0, w, h);
  ctx.font = "11px system-ui";
  if (series.length < 2) {
    ctx.fillStyle = "#93a5b5";
    ctx.fillText("Butuh minimal 2 sesi dengan latihan ini untuk melihat tren.", 12, h / 2);
    $("#trend-note").textContent = "";
    return;
  }
  const pad = 40;
  const ys = series.map((p) => p.e1rm);
  const min = Math.min(...ys) * 0.95, max = Math.max(...ys) * 1.03;
  const x = (i) => pad + (i / (series.length - 1)) * (w - pad - 14);
  const y = (v) => 16 + (1 - (v - min) / (max - min || 1)) * (h - 56);
  ctx.strokeStyle = "#2a3947"; ctx.fillStyle = "#93a5b5";
  for (let i = 0; i <= 3; i++) {
    const v = min + ((max - min) * i) / 3, yy = y(v);
    ctx.beginPath(); ctx.moveTo(pad, yy); ctx.lineTo(w - 8, yy); ctx.stroke();
    ctx.fillText(fmt(v), 4, yy + 3);
  }
  ctx.strokeStyle = "#ff7a1a"; ctx.lineWidth = 2.5; ctx.beginPath();
  series.forEach((p, i) => (i ? ctx.lineTo(x(i), y(p.e1rm)) : ctx.moveTo(x(i), y(p.e1rm))));
  ctx.stroke();
  ctx.fillStyle = "#ffb347";
  series.forEach((p, i) => { ctx.beginPath(); ctx.arc(x(i), y(p.e1rm), 3.5, 0, 7); ctx.fill(); });
  ctx.fillStyle = "#93a5b5";
  ctx.fillText(series[0].date, pad, h - 14);
  const lastLabel = series[series.length - 1].date;
  ctx.fillText(lastLabel, w - 14 - ctx.measureText(lastLabel).width, h - 14);
  const f = C.trendForecast(series, 4);
  $("#trend-note").textContent = f
    ? `Tren ${f.verdict.toLowerCase()}: ${f.slopePerWeek >= 0 ? "+" : ""}${fmt(f.slopePerWeek)} kg/minggu (R² ${f.r2}). Proyeksi e1RM 4 minggu lagi ≈ ${fmt(f.projected)} kg bila pola berlanjut.`
    : "";
}
function renderMuscles() {
  const { rows, neglected } = C.muscleBalance(sessions, 28, todayISO());
  const max = Math.max(1, ...rows.map((r) => r.setsPerWeek));
  $("#muscle-balance").innerHTML = rows.map((r) => `
    <div class="muscle-row">
      <span>${esc(r.muscle)}</span>
      <div class="bar"><div style="width:${Math.min(100, (r.setsPerWeek / Math.max(max, 10)) * 100)}%"></div></div>
      <span>${fmt(r.setsPerWeek)} set/mgg <span class="pill ${r.status === "Cukup" ? "ok" : r.status === "Kurang" ? "warn" : "bad"}">${r.status}</span></span>
    </div>`).join("");
  $("#muscle-note").textContent = neglected.length
    ? `Terabaikan (<5 set/minggu): ${neglected.join(", ")}. Pertimbangkan menambah 2–3 set di sesi berikutnya.`
    : "Semua kelompok otot mendapat stimulus yang layak dalam 28 hari terakhir.";
}
function renderPRs() {
  const prs = Object.values(C.personalRecords(sessions))
    .sort((a, b) => b.maxE1RM - a.maxE1RM);
  $("#pr-empty").hidden = prs.length > 0;
  $("#pr-table tbody").innerHTML = prs.map((p) => {
    const ex = C.exerciseById(p.exerciseId);
    return `<tr><td>${esc(ex ? ex.name : p.exerciseId)}</td><td>${esc(ex ? ex.muscle : "")}</td>
      <td>${fmt(p.maxWeight)} kg <span class="muted">(${esc(p.maxWeightDate || "")})</span></td>
      <td>${fmt(p.maxE1RM)} kg</td><td>${fmt(p.maxSessionVolume)} kg</td><td>${p.totalSets}</td></tr>`;
  }).join("");
}
function renderSuggestions() {
  const sorted = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  const latestByExercise = {};
  for (const s of sorted) {
    for (const set of s.sets) {
      if (!latestByExercise[set.exerciseId]) latestByExercise[set.exerciseId] = s;
    }
  }
  const items = Object.entries(latestByExercise)
    .map(([id, s]) => ({ id, sug: C.progressionSuggestion(s.sets, id) }))
    .filter((x) => x.sug)
    .sort((a, b) => (a.sug.action === "naik" ? -1 : 1) - (b.sug.action === "naik" ? -1 : 1))
    .slice(0, 6);
  $("#suggestions").innerHTML = items.length ? items.map(({ id, sug }) => {
    const ex = C.exerciseById(id);
    const icon = sug.action === "naik" ? "⬆️" : sug.action === "deload" ? "⬇️" : "➡️";
    return `<div class="suggestion">${icon} <b>${esc(ex ? ex.name : id)}</b> — ${esc(sug.reason)}</div>`;
  }).join("") : `<p class="empty">Catat sesi untuk mendapat saran beban berikutnya.</p>`;
}
function filteredSessions() {
  const q = $("#filter-search").value.trim().toLowerCase();
  const muscle = $("#filter-muscle").value;
  const sort = $("#filter-sort").value;
  let list = sessions.filter((s) => {
    const names = s.sets.map((x) => (C.exerciseById(x.exerciseId) || {}).name || "").join(" ");
    if (q && !(`${s.title} ${names} ${s.notes}`.toLowerCase().includes(q))) return false;
    if (muscle && !s.sets.some((x) => (C.exerciseById(x.exerciseId) || {}).muscle === muscle)) return false;
    return true;
  });
  if (sort === "date-asc") list.sort((a, b) => a.date.localeCompare(b.date));
  else if (sort === "volume-desc") list.sort((a, b) => C.sessionStats(b).volume - C.sessionStats(a).volume);
  else list.sort((a, b) => b.date.localeCompare(a.date));
  return list;
}
function renderSessions() {
  const list = filteredSessions();
  $("#session-empty").hidden = list.length > 0;
  $("#session-list").innerHTML = list.map((s) => {
    const st = C.sessionStats(s);
    const prs = C.detectNewPRs(s, sessions);
    const grouped = {};
    for (const set of s.sets) (grouped[set.exerciseId] ||= []).push(set);
    const lines = Object.entries(grouped).map(([id, sets]) => {
      const ex = C.exerciseById(id);
      const desc = sets.map((x) => `${fmt(x.weight)}×${x.reps}`).join(", ");
      return `<li><b>${esc(ex ? ex.name : id)}</b> — ${esc(desc)} <span class="muted">(e1RM terbaik ${fmt(st.bestE1RM[id] || 0)} kg)</span></li>`;
    }).join("");
    return `<article class="session">
      <div class="session-head">
        <h3>${esc(s.title)}${prs.length ? `<span class="pr-badge">🏆 ${prs.length} PR baru</span>` : ""}</h3>
        <div class="actions">
          <button class="btn ghost" data-edit="${s.id}" type="button">Edit</button>
          <button class="btn ghost danger" data-delete="${s.id}" type="button">Hapus</button>
        </div>
      </div>
      <div class="meta">${esc(s.date)} · ${st.totalSets} set · ${st.totalReps} repetisi · volume ${fmt(st.volume)} kg${s.durationMin ? ` · ${s.durationMin} menit · kepadatan ${fmt(st.density)} kg/menit` : ""} · otot: ${esc(st.muscles.join(", "))}</div>
      ${s.notes ? `<div class="meta">📝 ${esc(s.notes)}</div>` : ""}
      ${prs.length ? `<div class="meta">🏆 ${esc(prs.map((p) => p.label).join(" · "))}</div>` : ""}
      <ul>${lines}</ul>
    </article>`;
  }).join("");
  document.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => openDialog(b.dataset.edit)));
  document.querySelectorAll("[data-delete]").forEach((b) => b.addEventListener("click", () => {
    const s = sessions.find((x) => x.id === b.dataset.delete);
    if (s && confirm(`Hapus sesi "${s.title}" (${s.date})?`)) {
      sessions = sessions.filter((x) => x.id !== s.id);
      save(); render(); toast("Sesi dihapus.");
    }
  }));
}

/* ---------- Form sesi ---------- */
function setRow(set = {}) {
  const row = document.createElement("div");
  row.className = "set-row";
  row.innerHTML = `
    <select class="f-exercise">${C.EXERCISES.map((e) =>
      `<option value="${e.id}"${e.id === set.exerciseId ? " selected" : ""}>${esc(e.name)} (${esc(e.muscle)})</option>`).join("")}</select>
    <input class="f-weight" type="number" min="0" step="0.5" placeholder="60" value="${set.weight ?? ""}">
    <input class="f-reps" type="number" min="1" step="1" placeholder="8" value="${set.reps ?? ""}">
    <input class="f-rpe" type="number" min="1" max="10" step="0.5" placeholder="8" value="${set.rpe ?? ""}">
    <button class="btn ghost danger" type="button" title="Hapus set">✕</button>`;
  row.querySelector("button").addEventListener("click", () => { row.remove(); updatePreview(); });
  row.addEventListener("input", updatePreview);
  return row;
}
function readFormSets() {
  return [...document.querySelectorAll(".set-row")].map((row) => ({
    exerciseId: row.querySelector(".f-exercise").value,
    weight: Number(row.querySelector(".f-weight").value) || 0,
    reps: Number(row.querySelector(".f-reps").value) || 0,
    rpe: row.querySelector(".f-rpe").value === "" ? null : Number(row.querySelector(".f-rpe").value),
  })).filter((s) => s.reps > 0);
}
function updatePreview() {
  const sets = readFormSets();
  if (!sets.length) { $("#form-preview").textContent = ""; return; }
  const st = C.sessionStats({ sets, durationMin: Number(document.querySelector('[name="durationMin"]').value) || 0 });
  const best = Object.entries(st.bestE1RM).sort((a, b) => b[1] - a[1])[0];
  $("#form-preview").textContent =
    `Pratinjau: ${st.totalSets} set · volume ${fmt(st.volume)} kg` +
    (best ? ` · e1RM terbaik ${fmt(best[1])} kg (${(C.exerciseById(best[0]) || {}).name})` : "");
}
function openDialog(id = null) {
  editingId = id;
  const form = $("#session-form");
  form.reset();
  $("#form-error").textContent = "";
  const rows = $("#set-rows");
  rows.innerHTML = "";
  if (id) {
    const s = sessions.find((x) => x.id === id);
    $("#dialog-title").textContent = "Edit sesi";
    form.date.value = s.date; form.title.value = s.title;
    form.durationMin.value = s.durationMin || ""; form.notes.value = s.notes || "";
    s.sets.forEach((set) => rows.appendChild(setRow(set)));
  } else {
    $("#dialog-title").textContent = "Catat sesi";
    form.date.value = todayISO();
    rows.appendChild(setRow({ exerciseId: "bench-press" }));
    rows.appendChild(setRow({ exerciseId: "bench-press" }));
    rows.appendChild(setRow({ exerciseId: "bench-press" }));
  }
  updatePreview();
  $("#session-dialog").showModal();
}

/* ---------- Ekspor / impor ---------- */
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Inisialisasi ---------- */
$("#filter-muscle").innerHTML = `<option value="">Semua otot</option>` +
  C.MUSCLES.map((m) => `<option value="${m}">${m}</option>`).join("");
["filter-search", "filter-muscle", "filter-sort"].forEach((id) =>
  $("#" + id).addEventListener("input", renderSessions));
$("#btn-new").addEventListener("click", () => openDialog());
$("#btn-add-set").addEventListener("click", () => {
  const last = readFormSets().slice(-1)[0];
  $("#set-rows").appendChild(setRow(last ? { exerciseId: last.exerciseId, weight: last.weight } : {}));
  updatePreview();
});
$("#btn-cancel").addEventListener("click", () => $("#session-dialog").close());
$("#session-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const candidate = {
    id: editingId || undefined,
    date: form.date.value, title: form.title.value.trim(),
    durationMin: Number(form.durationMin.value) || 0,
    notes: form.notes.value.trim(), sets: readFormSets(),
  };
  const v = C.validateSession(candidate);
  if (!v.ok) { $("#form-error").textContent = v.errors.join(" "); return; }
  const session = C.normalizeSession(candidate);
  if (editingId) sessions = sessions.map((s) => (s.id === editingId ? session : s));
  else sessions.push(session);
  save(); render();
  $("#session-dialog").close();
  const prs = C.detectNewPRs(session, sessions);
  toast(prs.length ? `🏆 PR baru! ${prs.map((p) => p.label).join(" · ")}` : "Sesi tersimpan. Kerja bagus!");
});
$("#btn-sample").addEventListener("click", () => {
  if (sessions.length && !confirm("Ganti semua data saat ini dengan data contoh 6 minggu?")) return;
  sessions = sampleData(); save(); render();
  toast("Data contoh 18 sesi dimuat — jelajahi grafik & sarannya.");
});
$("#btn-export-json").addEventListener("click", () =>
  download(`latihku-${todayISO()}.json`, JSON.stringify({ app: "LatihKu", exportedAt: todayISO(), sessions }, null, 2), "application/json"));
$("#btn-export-csv").addEventListener("click", () =>
  download(`latihku-${todayISO()}.csv`, C.sessionsToCSV(sessions), "text/csv"));
$("#input-import").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  const result = C.parseImport(await file.text());
  if (!result.sessions.length) { toast(`Impor gagal: ${result.errors.join(" ") || "tidak ada sesi valid."}`); return; }
  if (!confirm(`Impor ${result.sessions.length} sesi? Data saat ini akan diganti.${result.errors.length ? "\nDilewati: " + result.errors.join(" ") : ""}`)) return;
  sessions = result.sessions; save(); render();
  toast(`${result.sessions.length} sesi berhasil diimpor.`);
  ev.target.value = "";
});
function renderPlates() {
  const target = Number($("#plate-target").value) || 0;
  const bar = Number($("#plate-bar").value) || 0;
  const r = C.plateCalculator(target, bar);
  $("#plate-result").innerHTML = r.perSide.length
    ? `Per sisi: ${r.perSide.map((p) => `<span class="plate">${fmt(p)}</span>`).join("")}<br>Total terpasang <b>${fmt(r.achieved)} kg</b>. ${esc(r.reason)}`
    : esc(r.reason || `Total ${fmt(r.achieved)} kg (bar saja).`);
}
$("#btn-plate").addEventListener("click", renderPlates);
renderPlates();
window.addEventListener("resize", () => { renderWeekly(); renderTrend(); });
render();
