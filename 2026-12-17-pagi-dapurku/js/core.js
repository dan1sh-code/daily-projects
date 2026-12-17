"use strict";
/* DapurKu core logic — pure functions, testable in Node and usable in browser. */
const DapurCore = (() => {
  // unit -> {base, factor}: amount * factor = amount in base unit
  const UNITS = {
    g: { base: "g", factor: 1, kind: "mass" },
    gram: { base: "g", factor: 1, kind: "mass" },
    kg: { base: "g", factor: 1000, kind: "mass" },
    ons: { base: "g", factor: 100, kind: "mass" },
    ml: { base: "ml", factor: 1, kind: "volume" },
    l: { base: "ml", factor: 1000, kind: "volume" },
    liter: { base: "ml", factor: 1000, kind: "volume" },
    sdm: { base: "ml", factor: 15, kind: "volume" },
    sdt: { base: "ml", factor: 5, kind: "volume" },
    gelas: { base: "ml", factor: 240, kind: "volume" },
  };
  const COUNT_UNITS = ["butir", "buah", "siung", "lembar", "potong", "ikat", "bungkus", "kaleng", "batang", "ekor", "papan", "ruas", "pcs"];
  const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  function normalizeName(name) {
    return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  }
  function titleCase(name) {
    return normalizeName(name).replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  }
  function unitInfo(unit) {
    const u = normalizeName(unit);
    if (UNITS[u]) return { ...UNITS[u], unit: u };
    if (COUNT_UNITS.includes(u)) return { base: u, factor: 1, kind: "count", unit: u };
    return { base: u || "pcs", factor: 1, kind: "count", unit: u || "pcs" };
  }
  function toBase(amount, unit) {
    const info = unitInfo(unit);
    return { amount: round2((Number(amount) || 0) * info.factor), base: info.base, kind: info.kind };
  }
  // Human display: 1500 g -> "1,5 kg", 250 ml -> "250 ml", 3 butir -> "3 butir"
  function formatAmount(amount, base) {
    const a = round2(amount);
    const fmt = (n) => String(round2(n)).replace(".", ",");
    if (base === "g" && a >= 1000) return `${fmt(a / 1000)} kg`;
    if (base === "ml" && a >= 1000) return `${fmt(a / 1000)} l`;
    return `${fmt(a)} ${base}`;
  }
  function formatRupiah(n) {
    return "Rp" + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  // Parse "200 g ayam fillet", "2 butir telur", "ayam 500g", "3 siung bawang putih"
  function parseIngredientLine(line) {
    const s = String(line || "").trim();
    if (!s) return null;
    let m = s.match(/^([\d]+(?:[.,]\d+)?)\s*([a-zA-Z]+)?\s+(.+)$/);
    if (m) {
      const amount = parseFloat(m[1].replace(",", "."));
      const maybeUnit = normalizeName(m[2] || "");
      const known = UNITS[maybeUnit] || COUNT_UNITS.includes(maybeUnit);
      if (known) return { name: titleCase(m[3]), amount, unit: maybeUnit };
      return { name: titleCase(`${m[2] || ""} ${m[3]}`), amount, unit: "pcs" };
    }
    m = s.match(/^(.+?)\s+([\d]+(?:[.,]\d+)?)\s*([a-zA-Z]+)$/);
    if (m) return { name: titleCase(m[1]), amount: parseFloat(m[2].replace(",", ".")), unit: normalizeName(m[3]) };
    return { name: titleCase(s), amount: 1, unit: "pcs" };
  }

  function validateRecipe(r) {
    const errors = [];
    if (!r || !String(r.name || "").trim()) errors.push("Nama resep wajib diisi");
    if (!r || !(Number(r.servings) > 0)) errors.push("Porsi harus lebih dari 0");
    if (!r || !(Number(r.minutes) > 0)) errors.push("Waktu masak harus lebih dari 0");
    if (!r || !Array.isArray(r.ingredients) || r.ingredients.length === 0) errors.push("Minimal satu bahan");
    (r?.ingredients || []).forEach((ing, i) => {
      if (!String(ing.name || "").trim()) errors.push(`Bahan ke-${i + 1} tanpa nama`);
      if (!(Number(ing.amount) > 0)) errors.push(`Jumlah ${ing.name || "bahan"} harus lebih dari 0`);
    });
    return { ok: errors.length === 0, errors };
  }

  function scaleFactor(recipe, servings) {
    const base = Number(recipe?.servings) || 1;
    return (Number(servings) || base) / base;
  }
  function scaledIngredients(recipe, servings) {
    const f = scaleFactor(recipe, servings);
    return (recipe.ingredients || []).map((ing) => ({
      ...ing, amount: round2(ing.amount * f),
      kcal: round2((ing.kcal || 0) * f), protein: round2((ing.protein || 0) * f),
      cost: Math.round((ing.cost || 0) * f),
    }));
  }
  function nutrition(recipe, servings) {
    const ings = scaledIngredients(recipe, servings ?? recipe.servings);
    const kcal = round2(ings.reduce((s, i) => s + (i.kcal || 0), 0));
    const protein = round2(ings.reduce((s, i) => s + (i.protein || 0), 0));
    const cost = ings.reduce((s, i) => s + (i.cost || 0), 0);
    const per = Number(servings ?? recipe.servings) || 1;
    return { kcal, protein, cost, kcalPerServing: Math.round(kcal / per), proteinPerServing: round2(protein / per), costPerServing: Math.round(cost / per) };
  }

  /**
   * plan: [{recipeId, servings}] ; recipes: map/array; pantry: [{name, amount, unit}]
   * Returns merged shopping items in base units, pantry stock subtracted.
   */
  function aggregateShoppingList(plan, recipes, pantry = []) {
    const byId = Array.isArray(recipes) ? Object.fromEntries(recipes.map((r) => [r.id, r])) : recipes;
    const merged = new Map();
    for (const entry of plan || []) {
      const recipe = byId[entry.recipeId];
      if (!recipe) continue;
      for (const ing of scaledIngredients(recipe, entry.servings)) {
        const base = toBase(ing.amount, ing.unit);
        const key = `${normalizeName(ing.name)}|${base.base}`;
        const cur = merged.get(key) || { name: titleCase(ing.name), amount: 0, base: base.base, kind: base.kind, cost: 0, fromRecipes: [] };
        cur.amount = round2(cur.amount + base.amount);
        cur.cost += ing.cost || 0;
        if (!cur.fromRecipes.includes(recipe.name)) cur.fromRecipes.push(recipe.name);
        merged.set(key, cur);
      }
    }
    // subtract pantry
    for (const stock of pantry || []) {
      const base = toBase(stock.amount, stock.unit);
      const key = `${normalizeName(stock.name)}|${base.base}`;
      const cur = merged.get(key);
      if (!cur) continue;
      const before = cur.amount;
      cur.pantryUsed = round2(Math.min(before, base.amount));
      cur.amount = round2(Math.max(0, before - base.amount));
      if (before > 0) cur.cost = Math.round(cur.cost * (cur.amount / before));
    }
    return [...merged.values()]
      .map((i) => ({ ...i, display: formatAmount(i.amount, i.base), coveredByPantry: i.amount === 0 }))
      .sort((a, b) => a.coveredByPantry - b.coveredByPantry || a.name.localeCompare(b.name));
  }

  function planSummary(plan, recipes) {
    const byId = Array.isArray(recipes) ? Object.fromEntries(recipes.map((r) => [r.id, r])) : recipes;
    let kcal = 0, protein = 0, cost = 0, minutes = 0, meals = 0, servings = 0;
    const tagCount = {};
    for (const e of plan || []) {
      const r = byId[e.recipeId];
      if (!r) continue;
      const n = nutrition(r, e.servings);
      kcal += n.kcal; protein += n.protein; cost += n.cost; minutes += Number(r.minutes) || 0;
      meals += 1; servings += Number(e.servings) || 0;
      (r.tags || []).forEach((t) => { tagCount[t] = (tagCount[t] || 0) + 1; });
    }
    return {
      meals, servings, kcal: Math.round(kcal), protein: round2(protein), cost, minutes,
      avgKcalPerMeal: meals ? Math.round(kcal / meals) : 0,
      costPerServing: servings ? Math.round(cost / servings) : 0,
      tagCount,
    };
  }

  function searchRecipes(recipes, query = "", filters = {}) {
    const q = normalizeName(query);
    return (recipes || []).filter((r) => {
      if (filters.onlyFav && !r.favorite) return false;
      if (filters.tag && !(r.tags || []).includes(filters.tag)) return false;
      if (filters.maxMinutes && r.minutes > filters.maxMinutes) return false;
      if (filters.maxCostPerServing && nutrition(r).costPerServing > filters.maxCostPerServing) return false;
      if (!q) return true;
      const hay = normalizeName([r.name, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.name)].join(" "));
      return q.split(" ").every((word) => hay.includes(word));
    });
  }

  /**
   * Greedy weekly suggestion: maximize variety (penalize repeated main tag/recipe),
   * respect budget & max minutes when possible.
   */
  function suggestPlan(recipes, opts = {}) {
    const days = opts.days ?? 7, servings = opts.servings ?? 2;
    const budget = opts.budget ?? Infinity, maxMinutes = opts.maxMinutes ?? Infinity;
    const avoid = new Set((opts.avoidTags || []).map(normalizeName));
    let pool = (recipes || []).filter((r) =>
      r.minutes <= maxMinutes && !(r.tags || []).some((t) => avoid.has(normalizeName(t))));
    if (pool.length === 0) pool = [...(recipes || [])];
    const chosen = [], usedCount = {}, tagUsed = {};
    let spent = 0;
    for (let d = 0; d < days; d++) {
      let best = null, bestScore = -Infinity;
      for (const r of pool) {
        const cost = nutrition(r, servings).cost;
        const overBudget = spent + cost > budget;
        let score = (r.favorite ? 15 : 0) - (usedCount[r.id] || 0) * 40;
        (r.tags || []).forEach((t) => { score -= (tagUsed[t] || 0) * 8; });
        score -= cost / 5000; // prefer cheaper
        score -= r.minutes / 10;
        if (overBudget) score -= 1000;
        if (score > bestScore) { bestScore = score; best = r; }
      }
      if (!best) break;
      chosen.push({ day: DAYS[d % 7], recipeId: best.id, servings });
      usedCount[best.id] = (usedCount[best.id] || 0) + 1;
      (best.tags || []).forEach((t) => { tagUsed[t] = (tagUsed[t] || 0) + 1; });
      spent += nutrition(best, servings).cost;
    }
    return chosen;
  }

  function shoppingToCSV(items) {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Bahan", "Jumlah", "Satuan dasar", "Estimasi biaya (Rp)", "Untuk resep"].join(",")];
    for (const i of items) rows.push([esc(i.name), i.amount, i.base, i.cost, esc((i.fromRecipes || []).join("; "))].join(","));
    return rows.join("\n");
  }
  function shoppingToText(items) {
    return items.filter((i) => !i.coveredByPantry)
      .map((i) => `- ${i.name}: ${i.display} (${formatRupiah(i.cost)})`).join("\n");
  }

  function exportState(state) {
    return JSON.stringify({ app: "dapurku", version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2);
  }
  function importState(json) {
    let data;
    try { data = typeof json === "string" ? JSON.parse(json) : json; } catch { return { ok: false, error: "JSON tidak valid" }; }
    if (!data || data.app !== "dapurku" || !Array.isArray(data.recipes)) return { ok: false, error: "Bukan file ekspor DapurKu" };
    const recipes = data.recipes.filter((r) => validateRecipe(r).ok);
    if (recipes.length === 0) return { ok: false, error: "Tidak ada resep valid di file" };
    return {
      ok: true,
      state: {
        recipes,
        plan: Array.isArray(data.plan) ? data.plan.filter((p) => recipes.some((r) => r.id === p.recipeId)) : [],
        pantry: Array.isArray(data.pantry) ? data.pantry : [],
        checked: Array.isArray(data.checked) ? data.checked : [],
      },
    };
  }

  return { UNITS, COUNT_UNITS, DAYS, normalizeName, titleCase, unitInfo, toBase, formatAmount, formatRupiah, parseIngredientLine, validateRecipe, scaleFactor, scaledIngredients, nutrition, aggregateShoppingList, planSummary, searchRecipes, suggestPlan, shoppingToCSV, shoppingToText, exportState, importState, round2 };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DapurCore;
if (typeof window !== "undefined") window.DapurCore = DapurCore;
