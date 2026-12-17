const { test } = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");
const { SEED_RECIPES } = require("../js/data.js");

const ayam = SEED_RECIPES.find((r) => r.id === "nasi-ayam-teriyaki");
const nasgor = SEED_RECIPES.find((r) => r.id === "nasi-goreng");

test("konversi satuan ke basis", () => {
  assert.deepEqual(C.toBase(1.5, "kg"), { amount: 1500, base: "g", kind: "mass" });
  assert.equal(C.toBase(2, "sdm").amount, 30);
  assert.equal(C.toBase(1, "sdt").amount, 5);
  assert.equal(C.toBase(1, "l").amount, 1000);
  assert.equal(C.toBase(3, "butir").base, "butir");
  assert.equal(C.toBase(2, "ons").amount, 200);
});

test("format jumlah manusiawi", () => {
  assert.equal(C.formatAmount(1500, "g"), "1,5 kg");
  assert.equal(C.formatAmount(250, "g"), "250 g");
  assert.equal(C.formatAmount(2000, "ml"), "2 l");
  assert.equal(C.formatAmount(3, "butir"), "3 butir");
  assert.equal(C.formatRupiah(125000), "Rp125.000");
});

test("parse baris bahan berbagai format", () => {
  assert.deepEqual(C.parseIngredientLine("200 g ayam fillet"), { name: "Ayam Fillet", amount: 200, unit: "g" });
  assert.deepEqual(C.parseIngredientLine("2 butir telur"), { name: "Telur", amount: 2, unit: "butir" });
  assert.deepEqual(C.parseIngredientLine("beras 1,5 kg"), { name: "Beras", amount: 1.5, unit: "kg" });
  assert.deepEqual(C.parseIngredientLine("3 siung bawang putih"), { name: "Bawang Putih", amount: 3, unit: "siung" });
  assert.equal(C.parseIngredientLine("   "), null);
});

test("validasi resep", () => {
  assert.equal(C.validateRecipe(ayam).ok, true);
  assert.equal(C.validateRecipe({ name: "", servings: 0, minutes: 0, ingredients: [] }).ok, false);
  assert.equal(C.validateRecipe({ name: "X", servings: 1, minutes: 5, ingredients: [{ name: "A", amount: 0, unit: "g" }] }).ok, false);
});

test("skala porsi menggandakan bahan dan biaya", () => {
  const doubled = C.scaledIngredients(ayam, 4); // resep dasar 2 porsi
  assert.equal(doubled.find((i) => i.name === "Ayam fillet").amount, 600);
  const n2 = C.nutrition(ayam, 2), n4 = C.nutrition(ayam, 4);
  assert.equal(n4.cost, n2.cost * 2);
  assert.equal(n4.kcalPerServing, n2.kcalPerServing);
});

test("agregasi belanja menggabung bahan sama lintas resep", () => {
  const items = C.aggregateShoppingList(
    [{ recipeId: ayam.id, servings: 2 }, { recipeId: nasgor.id, servings: 2 }], SEED_RECIPES);
  const beras = items.find((i) => i.name === "Beras");
  assert.equal(beras.amount, 450); // 200 + 250 g
  assert.deepEqual(beras.fromRecipes.sort(), ["Nasi Ayam Teriyaki", "Nasi Goreng Spesial"]);
  const kecap = items.find((i) => i.name === "Kecap Manis");
  assert.equal(kecap.amount, 75); // 3 sdm + 2 sdm = 75 ml
  assert.equal(kecap.base, "ml");
});

test("stok dapur mengurangi dan menutup kebutuhan", () => {
  const items = C.aggregateShoppingList(
    [{ recipeId: ayam.id, servings: 2 }], SEED_RECIPES,
    [{ name: "beras", amount: 1, unit: "kg" }, { name: "ayam fillet", amount: 100, unit: "g" }]);
  const beras = items.find((i) => i.name === "Beras");
  assert.equal(beras.amount, 0);
  assert.equal(beras.coveredByPantry, true);
  const ayamItem = items.find((i) => i.name === "Ayam Fillet");
  assert.equal(ayamItem.amount, 200); // 300 - 100
  assert.equal(ayamItem.pantryUsed, 100);
  assert.ok(ayamItem.cost < 18000); // biaya ikut berkurang proporsional
});

test("satuan berbeda untuk bahan sama tetap tergabung", () => {
  const r1 = { id: "a", name: "A", servings: 1, minutes: 5, ingredients: [{ name: "Santan", amount: 0.5, unit: "l", cost: 10000 }] };
  const r2 = { id: "b", name: "B", servings: 1, minutes: 5, ingredients: [{ name: "santan", amount: 200, unit: "ml", cost: 4000 }] };
  const items = C.aggregateShoppingList([{ recipeId: "a", servings: 1 }, { recipeId: "b", servings: 1 }], [r1, r2]);
  assert.equal(items.length, 1);
  assert.equal(items[0].amount, 700);
  assert.equal(items[0].cost, 14000);
});

test("ringkasan rencana", () => {
  const s = C.planSummary([{ recipeId: ayam.id, servings: 2 }, { recipeId: nasgor.id, servings: 4 }], SEED_RECIPES);
  assert.equal(s.meals, 2);
  assert.equal(s.servings, 6);
  assert.equal(s.minutes, 40);
  assert.ok(s.cost > 0 && s.kcal > 0 && s.costPerServing > 0);
  assert.equal(s.tagCount.ayam, 1);
});

test("pencarian dan filter resep", () => {
  assert.ok(C.searchRecipes(SEED_RECIPES, "ayam").length >= 3);
  const ayamCepat = C.searchRecipes(SEED_RECIPES, "ayam cepat");
  assert.ok(ayamCepat.length >= 2);
  assert.ok(ayamCepat.every((r) => r.tags.includes("cepat") &&
    (r.name.toLowerCase().includes("ayam") || r.ingredients.some((i) => i.name.toLowerCase().includes("ayam")))));
  assert.ok(C.searchRecipes(SEED_RECIPES, "", { tag: "vegetarian" }).every((r) => r.tags.includes("vegetarian")));
  assert.ok(C.searchRecipes(SEED_RECIPES, "", { maxMinutes: 15 }).every((r) => r.minutes <= 15));
  assert.ok(C.searchRecipes(SEED_RECIPES, "", { onlyFav: true }).every((r) => r.favorite));
  assert.equal(C.searchRecipes(SEED_RECIPES, "pizza").length, 0);
});

test("susun otomatis: 7 hari, variasi, hormati anggaran longgar", () => {
  const plan = C.suggestPlan(SEED_RECIPES, { budget: 500000, servings: 2, maxMinutes: 60 });
  assert.equal(plan.length, 7);
  assert.deepEqual(plan.map((p) => p.day), C.DAYS);
  const unique = new Set(plan.map((p) => p.recipeId));
  assert.ok(unique.size >= 5, `variasi kurang: ${unique.size}`);
  assert.ok(plan.every((p) => SEED_RECIPES.find((r) => r.id === p.recipeId).minutes <= 60));
});

test("susun otomatis menghindari tag terlarang", () => {
  const plan = C.suggestPlan(SEED_RECIPES, { budget: 9999999, servings: 2, avoidTags: ["pedas"] });
  assert.ok(plan.every((p) => !SEED_RECIPES.find((r) => r.id === p.recipeId).tags.includes("pedas")));
});

test("anggaran ketat memilih yang murah", () => {
  const tight = C.planSummary(C.suggestPlan(SEED_RECIPES, { budget: 120000, servings: 2, maxMinutes: 120 }), SEED_RECIPES);
  const loose = C.planSummary(C.suggestPlan(SEED_RECIPES, { budget: 9999999, servings: 2, maxMinutes: 120 }), SEED_RECIPES);
  assert.ok(tight.cost <= loose.cost);
});

test("ekspor CSV dan teks belanja", () => {
  const items = C.aggregateShoppingList([{ recipeId: ayam.id, servings: 2 }], SEED_RECIPES);
  const csv = C.shoppingToCSV(items);
  assert.ok(csv.startsWith("Bahan,Jumlah"));
  assert.ok(csv.includes('"Beras",200,g'));
  assert.ok(C.shoppingToText(items).includes("- Beras: 200 g"));
});

test("ekspor-impor state roundtrip dan penolakan file asing", () => {
  const state = { recipes: SEED_RECIPES, plan: [{ day: "Senin", recipeId: ayam.id, servings: 2 }], pantry: [], checked: [] };
  const back = C.importState(C.exportState(state));
  assert.equal(back.ok, true);
  assert.equal(back.state.recipes.length, SEED_RECIPES.length);
  assert.equal(back.state.plan.length, 1);
  assert.equal(C.importState("{}").ok, false);
  assert.equal(C.importState("bukan json").ok, false);
});

test("semua resep contoh valid dan punya nutrisi", () => {
  for (const r of SEED_RECIPES) {
    assert.equal(C.validateRecipe(r).ok, true, r.name);
    const n = C.nutrition(r);
    assert.ok(n.kcalPerServing > 100 && n.costPerServing > 0, r.name);
  }
});
