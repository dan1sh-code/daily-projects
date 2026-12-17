"use strict";
const C = window.DapurCore;
const LS_KEY = "dapurku-v1";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let state = load();
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p.recipes) && p.recipes.length) return { plan: [], pantry: [], checked: [], ...p }; }
  } catch { /* abaikan */ }
  return { recipes: structuredClone(window.SEED_RECIPES), plan: C.suggestPlan(window.SEED_RECIPES, { budget: 350000, servings: 2, maxMinutes: 60 }), pantry: structuredClone(window.DEFAULT_PANTRY), checked: [] };
}
function save() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; setTimeout(() => { t.hidden = true; }, 2600); }
const byId = () => Object.fromEntries(state.recipes.map((r) => [r.id, r]));

/* ---------- Tabs ---------- */
document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab.dataset.tab}`));
  renderAll();
}));

/* ---------- Resep ---------- */
function renderTagFilter() {
  const tags = [...new Set(state.recipes.flatMap((r) => r.tags || []))].sort();
  const sel = $("#filter-tag"); const cur = sel.value;
  sel.innerHTML = `<option value="">Semua tag</option>` + tags.map((t) => `<option ${t === cur ? "selected" : ""}>${esc(t)}</option>`).join("");
}
function renderRecipes() {
  renderTagFilter();
  const list = C.searchRecipes(state.recipes, $("#search").value, {
    tag: $("#filter-tag").value, maxMinutes: Number($("#filter-time").value) || 0, onlyFav: $("#filter-fav").checked,
  });
  $("#recipe-empty").hidden = list.length > 0;
  $("#recipe-grid").innerHTML = list.map((r) => {
    const n = C.nutrition(r);
    return `<article class="recipe">
      <div style="display:flex;justify-content:space-between;gap:.5rem"><h3>${esc(r.name)}</h3>
      <button class="fav" data-fav="${r.id}" title="Favorit">${r.favorite ? "⭐" : "☆"}</button></div>
      <div class="meta">⏱ ${r.minutes} menit · 🍽 ${r.servings} porsi · ${(r.ingredients || []).length} bahan</div>
      <div class="tags">${(r.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
      <div class="stats"><span><b>${n.kcalPerServing}</b> kkal/porsi</span><span><b>${n.proteinPerServing} g</b> protein</span><span><b>${C.formatRupiah(n.costPerServing)}</b>/porsi</span></div>
      <details><summary>Bahan & langkah</summary>
        <ul>${r.ingredients.map((i) => `<li>${esc(C.formatAmount(C.toBase(i.amount, i.unit).amount, C.toBase(i.amount, i.unit).base))} ${esc(i.name)}</li>`).join("")}</ul>
        <ol>${(r.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>
      <div class="actions">
        <button class="btn primary" data-plan="${r.id}">+ Ke rencana</button>
        <button class="btn ghost" data-edit="${r.id}">Edit</button>
      </div></article>`;
  }).join("");
  $("#recipe-grid").querySelectorAll("[data-fav]").forEach((b) => b.onclick = () => {
    const r = byId()[b.dataset.fav]; r.favorite = !r.favorite; save(); renderRecipes();
  });
  $("#recipe-grid").querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openModal(byId()[b.dataset.edit]));
  $("#recipe-grid").querySelectorAll("[data-plan]").forEach((b) => b.onclick = () => {
    const emptyDay = C.DAYS.find((d) => !state.plan.some((p) => p.day === d));
    if (!emptyDay) { toast("Rencana 7 hari sudah penuh — ganti lewat tab Rencana."); return; }
    state.plan.push({ day: emptyDay, recipeId: b.dataset.plan, servings: Number($("#opt-servings").value) || 2 });
    state.plan.sort((a, b2) => C.DAYS.indexOf(a.day) - C.DAYS.indexOf(b2.day));
    save(); renderAll(); toast(`Ditambahkan ke hari ${emptyDay} 🗓️`);
  });
}
["search", "filter-tag", "filter-time", "filter-fav"].forEach((id) =>
  document.getElementById(id).addEventListener("input", renderRecipes));

/* ---------- Modal CRUD ---------- */
function openModal(recipe) {
  $("#modal").hidden = false;
  $("#modal-title").textContent = recipe ? "Edit resep" : "Resep baru";
  $("#f-id").value = recipe?.id || "";
  $("#f-name").value = recipe?.name || "";
  $("#f-servings").value = recipe?.servings || 2;
  $("#f-minutes").value = recipe?.minutes || 30;
  $("#f-tags").value = (recipe?.tags || []).join(", ");
  $("#f-ingredients").value = (recipe?.ingredients || []).map((i) => `${i.amount} ${i.unit} ${i.name}`).join("\n");
  $("#f-steps").value = (recipe?.steps || []).join("\n");
  $("#f-favorite").checked = !!recipe?.favorite;
  $("#btn-delete-recipe").style.visibility = recipe ? "visible" : "hidden";
  $("#form-error").textContent = "";
}
$("#btn-add-recipe").onclick = () => openModal(null);
$("#modal-close").onclick = () => { $("#modal").hidden = true; };
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").hidden = true; });
$("#recipe-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = $("#f-id").value || `resep-${Date.now()}`;
  const old = byId()[id];
  const ingredients = $("#f-ingredients").value.split("\n").map((l) => C.parseIngredientLine(l)).filter(Boolean)
    .map((ing) => {
      const prev = old?.ingredients.find((o) => C.normalizeName(o.name) === C.normalizeName(ing.name));
      return prev && prev.amount === ing.amount && prev.unit === ing.unit ? { ...ing, kcal: prev.kcal, protein: prev.protein, cost: prev.cost } : { ...ing, kcal: 0, protein: 0, cost: 0 };
    });
  const recipe = {
    id, name: $("#f-name").value.trim(), servings: Number($("#f-servings").value),
    minutes: Number($("#f-minutes").value),
    tags: $("#f-tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
    ingredients, steps: $("#f-steps").value.split("\n").map((s) => s.trim()).filter(Boolean),
    favorite: $("#f-favorite").checked,
  };
  const v = C.validateRecipe(recipe);
  if (!v.ok) { $("#form-error").textContent = v.errors.join("; "); return; }
  const idx = state.recipes.findIndex((r) => r.id === id);
  if (idx >= 0) state.recipes[idx] = recipe; else state.recipes.push(recipe);
  save(); $("#modal").hidden = true; renderAll(); toast("Resep tersimpan ✅");
});
$("#btn-delete-recipe").onclick = () => {
  const id = $("#f-id").value;
  state.recipes = state.recipes.filter((r) => r.id !== id);
  state.plan = state.plan.filter((p) => p.recipeId !== id);
  save(); $("#modal").hidden = true; renderAll(); toast("Resep dihapus.");
};

/* ---------- Rencana ---------- */
function renderPlan() {
  const map = byId();
  $("#plan-grid").innerHTML = C.DAYS.map((day) => {
    const entry = state.plan.find((p) => p.day === day);
    const r = entry ? map[entry.recipeId] : null;
    const n = r ? C.nutrition(r, entry.servings) : null;
    return `<div class="day"><h3>${day}</h3>
      <select data-day="${day}">
        <option value="">— kosong —</option>
        ${state.recipes.map((x) => `<option value="${x.id}" ${entry?.recipeId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
      </select>
      ${r ? `<label>Porsi <input type="number" min="1" max="20" value="${entry.servings}" data-servings="${day}"></label>
      <div class="meta">⏱ ${r.minutes} mnt · ${n.kcal} kkal · ${C.formatRupiah(n.cost)}</div>` : `<div class="meta">Belum ada menu</div>`}
    </div>`;
  }).join("");
  $("#plan-grid").querySelectorAll("select[data-day]").forEach((sel) => sel.onchange = () => {
    state.plan = state.plan.filter((p) => p.day !== sel.dataset.day);
    if (sel.value) state.plan.push({ day: sel.dataset.day, recipeId: sel.value, servings: Number($("#opt-servings").value) || 2 });
    state.plan.sort((a, b) => C.DAYS.indexOf(a.day) - C.DAYS.indexOf(b.day));
    save(); renderAll();
  });
  $("#plan-grid").querySelectorAll("input[data-servings]").forEach((inp) => inp.onchange = () => {
    const e = state.plan.find((p) => p.day === inp.dataset.servings);
    if (e) e.servings = Math.max(1, Number(inp.value) || 1);
    save(); renderAll();
  });
  const s = C.planSummary(state.plan, state.recipes);
  const budget = Number($("#opt-budget").value) || 0;
  $("#plan-summary").innerHTML = summaryCards(s, budget);
}
function summaryCards(s, budget) {
  const sisa = budget ? budget - s.cost : null;
  return [
    [`${s.meals}/7`, "hari terisi menu"], [C.formatRupiah(s.cost), "estimasi belanja seminggu"],
    [sisa === null ? "—" : C.formatRupiah(Math.abs(sisa)), sisa !== null && sisa < 0 ? "⚠️ melebihi anggaran" : "sisa anggaran"],
    [`${s.kcal.toLocaleString("id-ID")} kkal`, "total kalori seminggu"],
    [`${s.protein} g`, "total protein"], [`${Math.floor(s.minutes / 60)}j ${s.minutes % 60}m`, "total waktu masak"],
    [C.formatRupiah(s.costPerServing), "biaya per porsi"],
  ].map(([num, lbl]) => `<div class="sum"><div class="num">${num}</div><div class="lbl">${lbl}</div></div>`).join("");
}
$("#btn-suggest").onclick = () => {
  state.plan = C.suggestPlan(state.recipes, {
    budget: Number($("#opt-budget").value) || Infinity,
    servings: Number($("#opt-servings").value) || 2,
    maxMinutes: Number($("#opt-minutes").value) || Infinity,
  });
  save(); renderAll(); toast("Menu seminggu tersusun ✨");
};
$("#btn-clear-plan").onclick = () => { state.plan = []; state.checked = []; save(); renderAll(); };
$("#opt-budget").addEventListener("input", renderPlan);

/* ---------- Belanja + pantry ---------- */
function shoppingItems() { return C.aggregateShoppingList(state.plan, state.recipes, state.pantry); }
function renderShopping() {
  const items = shoppingItems();
  const toBuy = items.filter((i) => !i.coveredByPantry);
  $("#badge-belanja").textContent = toBuy.length || "";
  $("#shopping-empty").hidden = items.length > 0;
  $("#shopping-list").innerHTML = items.map((i) => {
    const key = `${C.normalizeName(i.name)}|${i.base}`;
    const done = state.checked.includes(key);
    return `<li class="${done ? "done" : ""}">
      <input type="checkbox" data-check="${esc(key)}" ${done ? "checked" : ""} ${i.coveredByPantry ? "disabled" : ""}>
      <span><span class="name">${esc(i.name)}</span>
      ${i.coveredByPantry ? `<span class="covered">✓ tercukupi stok dapur</span>` : ""}
      ${i.pantryUsed ? `<span class="from">stok dipakai: ${esc(C.formatAmount(i.pantryUsed, i.base))}</span>` : ""}
      <span class="from">untuk: ${esc(i.fromRecipes.join(", "))}</span></span>
      <span class="amt"><b>${esc(i.display)}</b><span class="from">${C.formatRupiah(i.cost)}</span></span></li>`;
  }).join("");
  $("#shopping-list").querySelectorAll("[data-check]").forEach((cb) => cb.onchange = () => {
    state.checked = cb.checked ? [...state.checked, cb.dataset.check] : state.checked.filter((k) => k !== cb.dataset.check);
    save(); renderShopping();
  });
  const total = toBuy.reduce((s, i) => s + i.cost, 0);
  $("#shopping-total").textContent = items.length ? `Total estimasi belanja: ${C.formatRupiah(total)} · ${toBuy.length} bahan dibeli, ${items.length - toBuy.length} tercukupi stok` : "";
  $("#pantry-list").innerHTML = state.pantry.map((p, idx) =>
    `<li><span>${esc(p.name)}</span><span>${esc(C.formatAmount(C.toBase(p.amount, p.unit).amount, C.toBase(p.amount, p.unit).base))}
     <button class="btn ghost danger" data-pantry-del="${idx}">✕</button></span></li>`).join("") ||
    `<li class="meta">Stok kosong.</li>`;
  $("#pantry-list").querySelectorAll("[data-pantry-del]").forEach((b) => b.onclick = () => {
    state.pantry.splice(Number(b.dataset.pantryDel), 1); save(); renderAll();
  });
}
$("#pantry-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const parsed = C.parseIngredientLine($("#pantry-input").value);
  if (!parsed) return;
  const existing = state.pantry.find((p) => C.normalizeName(p.name) === C.normalizeName(parsed.name) && C.toBase(1, p.unit).base === C.toBase(1, parsed.unit).base);
  if (existing) {
    const total = C.toBase(existing.amount, existing.unit).amount + C.toBase(parsed.amount, parsed.unit).amount;
    existing.amount = total; existing.unit = C.toBase(1, parsed.unit).base;
  } else state.pantry.push(parsed);
  $("#pantry-input").value = ""; save(); renderAll(); toast("Stok ditambahkan 🧺");
});
function download(name, text, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
$("#btn-csv").onclick = () => download("daftar-belanja-dapurku.csv", C.shoppingToCSV(shoppingItems()), "text/csv");
$("#btn-copy-list").onclick = async () => {
  try { await navigator.clipboard.writeText("Daftar Belanja DapurKu\n" + C.shoppingToText(shoppingItems())); toast("Daftar belanja tersalin 📋"); }
  catch { toast("Gagal menyalin — izinkan akses clipboard."); }
};
$("#btn-print").onclick = () => window.print();

/* ---------- Analitik ---------- */
function renderAnalytics() {
  const map = byId();
  const s = C.planSummary(state.plan, state.recipes);
  $("#analytics-cards").innerHTML = summaryCards(s, Number($("#opt-budget").value) || 0);
  const perDay = C.DAYS.map((day) => {
    const e = state.plan.find((p) => p.day === day);
    const n = e && map[e.recipeId] ? C.nutrition(map[e.recipeId], e.servings) : { cost: 0, kcal: 0 };
    return { day, ...n };
  });
  const bars = (key, fmt, cls) => {
    const max = Math.max(1, ...perDay.map((d) => d[key]));
    return perDay.map((d) => `<div class="bar-wrap"><span class="bar-val">${d[key] ? fmt(d[key]) : ""}</span>
      <div class="bar ${cls}" style="height:${Math.max(2, (d[key] / max) * 110)}px"></div>
      <span class="bar-lbl">${d.day.slice(0, 3)}</span></div>`).join("");
  };
  $("#chart-cost").innerHTML = bars("cost", (v) => `${Math.round(v / 1000)}rb`, "");
  $("#chart-kcal").innerHTML = bars("kcal", (v) => v.toLocaleString("id-ID"), "kcal");
  const tags = Object.entries(s.tagCount).sort((a, b) => b[1] - a[1]);
  $("#tag-breakdown").innerHTML = tags.length
    ? tags.map(([t, n]) => `<span class="tag" style="margin:.2rem">${esc(t)} × ${n}</span>`).join("")
    : `<p class="empty">Belum ada menu direncanakan.</p>`;
}

/* ---------- Ekspor / impor / reset ---------- */
$("#btn-export").onclick = () => download("dapurku-backup.json", C.exportState(state), "application/json");
$("#file-import").addEventListener("change", async (e) => {
  const file = e.target.files[0]; if (!file) return;
  const result = C.importState(await file.text());
  if (!result.ok) { toast(`Impor gagal: ${result.error}`); return; }
  state = result.state; save(); renderAll(); toast("Data berhasil diimpor ✅");
  e.target.value = "";
});
$("#btn-reset").onclick = () => {
  if (!confirm("Reset ke resep contoh? Data kamu saat ini akan diganti.")) return;
  localStorage.removeItem(LS_KEY); state = load(); save(); renderAll(); toast("Kembali ke data contoh.");
};

function renderAll() { renderRecipes(); renderPlan(); renderShopping(); renderAnalytics(); }
renderAll();
