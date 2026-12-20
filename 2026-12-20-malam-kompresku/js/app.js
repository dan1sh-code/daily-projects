/**
 * KompresKu — lapisan UI. Semua perhitungan ada di core.js (murni,
 * teruji); berkas ini hanya mengelola state, render, animasi pohon,
 * riwayat eksperimen localStorage, dan impor/ekspor.
 */
import {
  MAX_TEXT_LENGTH,
  PRESETS,
  analyzeText,
  codeTableToCSV,
  deserializeExperiment,
  displayChar,
  serializeExperiment,
  validateText,
} from "./core.js";
import { renderComparisonChart, renderHuffmanTree } from "./charts.js";

const STORAGE_KEY = "kompresku:experiments:v1";

const el = (id) => document.getElementById(id);
const els = {
  input: el("input-text"),
  counter: el("char-counter"),
  error: el("input-error"),
  warning: el("input-warning"),
  presetList: el("preset-list"),
  statsGrid: el("stats-grid"),
  roundtripBadge: el("roundtrip-badge"),
  bitstream: el("bitstream"),
  decodeCheck: el("decode-check"),
  insightList: el("insight-list"),
  tree: el("tree-container"),
  animPlay: el("btn-anim-play"),
  animPrev: el("btn-anim-prev"),
  animNext: el("btn-anim-next"),
  animSlider: el("anim-slider"),
  animLabel: el("anim-step-label"),
  animDesc: el("anim-description"),
  codeBody: el("code-table-body"),
  codeEmpty: el("code-table-empty"),
  chart: el("comparison-chart"),
  comparisonBody: el("comparison-body"),
  winnerBadge: el("winner-badge"),
  rleSummary: el("rle-summary"),
  rleRuns: el("rle-runs"),
  lz77Summary: el("lz77-summary"),
  lz77Tokens: el("lz77-tokens"),
  experimentName: el("experiment-name"),
  historySearch: el("history-search"),
  historyList: el("history-list"),
  historyEmpty: el("history-empty"),
  toast: el("toast"),
};

const state = {
  analysis: null,
  animStep: 0,
  animTimer: null,
  experiments: loadExperiments(),
};

const fmtInt = (n) => Math.round(n).toLocaleString("id-ID");
const fmtDec = (n, digits = 2) =>
  n.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fmtPct = (n) => `${fmtDec(n, 1)}%`;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

let toastTimer = null;
function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

/* ---------------------------------------------------------------- */
/* Riwayat eksperimen (localStorage CRUD + cari)                     */
/* ---------------------------------------------------------------- */

function loadExperiments() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistExperiments() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.experiments));
  } catch {
    toast("localStorage penuh — eksperimen tidak bisa disimpan di peramban ini.");
  }
}

function renderHistory() {
  const query = els.historySearch.value.trim().toLowerCase();
  const items = state.experiments.filter((exp) =>
    !query ||
    exp.name.toLowerCase().includes(query) ||
    exp.text.toLowerCase().includes(query) ||
    exp.winner.toLowerCase().includes(query));
  els.historyEmpty.hidden = items.length > 0;
  els.historyEmpty.textContent = state.experiments.length === 0
    ? "Belum ada eksperimen tersimpan. Analisis sebuah teks lalu tekan “Simpan eksperimen ini”."
    : "Tidak ada eksperimen yang cocok dengan pencarian.";
  els.historyList.innerHTML = items.map((exp) => `
    <article class="history-item" data-id="${escapeHtml(exp.id)}">
      <div>
        <h3>${escapeHtml(exp.name)}</h3>
        <div class="history-meta">
          <span>${escapeHtml(new Date(exp.createdAt).toLocaleString("id-ID"))}</span>
          <span class="badge">${fmtInt(exp.symbolCount)} simbol</span>
          <span class="badge">${fmtInt(exp.uniqueCount)} unik</span>
          <span class="badge badge-amber">Pemenang: ${escapeHtml(exp.winner)}</span>
          <span class="badge ${exp.savingPct > 0 ? "badge-ok" : "badge-bad"}">Hemat ${fmtPct(exp.savingPct)}</span>
        </div>
        <p class="history-preview">${escapeHtml(exp.text.slice(0, 220))}</p>
      </div>
      <div class="history-actions">
        <button class="btn btn-small" type="button" data-action="load">Muat</button>
        <button class="btn btn-small" type="button" data-action="rename">Ganti nama</button>
        <button class="btn btn-small" type="button" data-action="export">Ekspor</button>
        <button class="btn btn-small btn-danger" type="button" data-action="delete">Hapus</button>
      </div>
    </article>`).join("");
}

function saveCurrentExperiment() {
  if (!state.analysis) {
    toast("Belum ada analisis untuk disimpan — masukkan teks dulu.");
    return;
  }
  const a = state.analysis;
  const name = els.experimentName.value.trim() ||
    `Eksperimen ${new Date().toLocaleString("id-ID")}`;
  state.experiments.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    createdAt: new Date().toISOString(),
    text: a.text,
    symbolCount: a.symbolCount,
    uniqueCount: a.uniqueCount,
    entropy: a.stats.entropy,
    originalBits: a.stats.originalBits,
    huffmanBits: a.stats.huffmanBits,
    savingPct: a.comparison.winner.savingPct,
    winner: a.comparison.winner.name,
  });
  els.experimentName.value = "";
  persistExperiments();
  renderHistory();
  toast(`Eksperimen “${name}” tersimpan.`);
}

els.historyList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = button.closest(".history-item");
  const exp = state.experiments.find((e) => e.id === item?.dataset.id);
  if (!exp) return;
  const action = button.dataset.action;
  if (action === "load") {
    els.input.value = exp.text;
    markActivePreset(null);
    runAnalysis();
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast(`Eksperimen “${exp.name}” dimuat.`);
  } else if (action === "rename") {
    const name = prompt("Nama baru eksperimen:", exp.name);
    if (name && name.trim()) {
      exp.name = name.trim();
      persistExperiments();
      renderHistory();
    }
  } else if (action === "export") {
    download(`kompresku-${slugify(exp.name)}.json`, serializeExperiment(exp), "application/json");
  } else if (action === "delete") {
    if (confirm(`Hapus eksperimen “${exp.name}”?`)) {
      state.experiments = state.experiments.filter((e) => e.id !== exp.id);
      persistExperiments();
      renderHistory();
      toast("Eksperimen dihapus.");
    }
  }
});
els.historySearch.addEventListener("input", renderHistory);

/* ---------------------------------------------------------------- */
/* Preset                                                            */
/* ---------------------------------------------------------------- */

function renderPresets() {
  els.presetList.innerHTML = PRESETS.map((preset) => `
    <button class="preset-btn" type="button" data-preset="${preset.id}">
      <strong>${escapeHtml(preset.name)}</strong>
      <span>${escapeHtml(preset.description)}</span>
    </button>`).join("");
}

function markActivePreset(id) {
  for (const btn of els.presetList.querySelectorAll(".preset-btn")) {
    btn.classList.toggle("active", btn.dataset.preset === id);
  }
}

els.presetList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-preset]");
  if (!button) return;
  const preset = PRESETS.find((p) => p.id === button.dataset.preset);
  if (!preset) return;
  els.input.value = preset.text;
  markActivePreset(preset.id);
  runAnalysis();
});

/* ---------------------------------------------------------------- */
/* Render analisis                                                   */
/* ---------------------------------------------------------------- */

function statCard(label, value, note = "", highlight = false) {
  return `<div class="stat${highlight ? " highlight" : ""}">
    <div class="stat-label">${escapeHtml(label)}</div>
    <div class="stat-value">${escapeHtml(value)}</div>
    ${note ? `<div class="stat-note">${escapeHtml(note)}</div>` : ""}
  </div>`;
}

function renderStats(a) {
  const s = a.stats;
  els.statsGrid.innerHTML = [
    statCard("Simbol", fmtInt(s.symbolCount), `${fmtInt(s.uniqueCount)} simbol unik`),
    statCard("Ukuran asli", `${fmtInt(s.originalBits)} bit`, "8 bit per simbol"),
    statCard("Payload Huffman", `${fmtInt(s.huffmanBits)} bit`, `rasio ${fmtDec(s.ratio, 3)}`, true),
    statCard("Penghematan", fmtPct(s.savingPct), "payload saja"),
    statCard("Entropi", `${fmtDec(s.entropy)} bit`, "batas bawah teoritis / simbol"),
    statCard("Rata-rata kode", `${fmtDec(s.avgLen)} bit`, `efisiensi ${fmtPct(s.efficiency * 100)}`),
    statCard("Overhead tabel", `${fmtInt(s.overheadBits)} bit`, "8 + 4 + panjang kode / simbol"),
    statCard("Total + overhead", `${fmtInt(s.totalWithOverheadBits)} bit`,
      `hemat ${fmtPct(s.savingWithOverheadPct)}`),
    statCard("Titik impas",
      s.breakEvenChars === null ? "tidak pernah" : `${fmtInt(s.breakEvenChars)} simbol`,
      "distribusi sama, overhead tertutup"),
  ].join("");

  const ok = a.roundtripOk && a.rle.decoded === a.text && a.lz77.decoded === a.text;
  els.roundtripBadge.textContent = ok ? "Roundtrip ✓ Huffman · RLE · LZ77" : "Roundtrip GAGAL";
  els.roundtripBadge.className = `badge ${ok ? "badge-ok" : "badge-bad"}`;

  const bits = a.bitstream;
  els.bitstream.textContent = bits.length === 0
    ? "—"
    : bits.length > 4000
      ? `${bits.slice(0, 4000)} … (${fmtInt(bits.length)} bit total, salin untuk versi lengkap)`
      : bits.replace(/(.{8})/g, "$1 ").trim();
  els.decodeCheck.textContent = a.symbolCount === 0
    ? ""
    : `Decode ulang bitstream menghasilkan teks yang ${a.roundtripOk ? "persis sama" : "BERBEDA"} dengan masukan (${fmtInt(bits.length)} bit → ${fmtInt([...a.decoded].length)} simbol).`;
}

function renderInsights(a) {
  els.insightList.innerHTML = a.insights.map((text) => `<li>${escapeHtml(text)}</li>`).join("");
}

function renderCodeTable(a) {
  els.codeEmpty.hidden = a.codesArray.length > 0;
  const maxProb = Math.max(0.0001, ...a.codesArray.map((r) => r.prob));
  els.codeBody.innerHTML = a.codesArray.map((row) => `
    <tr>
      <td class="symbol-cell" title="U+${row.char.codePointAt(0).toString(16).toUpperCase()}">${escapeHtml(displayChar(row.char))}</td>
      <td class="num">${fmtInt(row.count)}</td>
      <td class="num">${fmtPct(row.prob * 100)}
        <div class="prob-bar"><i style="width:${(row.prob / maxProb) * 100}%"></i></div>
      </td>
      <td><code>${escapeHtml(row.code)}</code></td>
      <td class="num">${fmtInt(row.codeLength)} bit</td>
      <td class="num">${fmtInt(row.contributionBits)} bit</td>
    </tr>`).join("");
}

function renderComparison(a) {
  renderComparisonChart(els.chart, a.comparison);
  els.winnerBadge.textContent = `Pemenang: ${a.comparison.winner.name} (${fmtInt(a.comparison.winner.totalBits)} bit)`;
  els.comparisonBody.innerHTML = a.comparison.results.map((r) => `
    <tr class="${r.name === a.comparison.winner.name ? "winner-row" : ""}">
      <td><strong>${escapeHtml(r.name)}</strong>${r.name === a.comparison.winner.name ? " ★" : ""}</td>
      <td class="num">${fmtInt(r.bits)} bit</td>
      <td class="num">${fmtInt(r.totalBits)} bit</td>
      <td class="num">${fmtDec(r.ratio, 3)}</td>
      <td class="num">${fmtPct(r.savingPct)}</td>
      <td>${escapeHtml(r.detail)}</td>
    </tr>`).join("");

  const runs = a.rle.runs;
  els.rleSummary.textContent =
    `${fmtInt(runs.length)} run · ${fmtInt(a.rle.bits)} bit · decode ${a.rle.decoded === a.text ? "persis ✓" : "BERBEDA"}`;
  els.rleRuns.textContent = runs.length === 0
    ? "—"
    : runs.slice(0, 120).map((r) => `${displayChar(r.char)}×${r.count}`).join("  ") +
      (runs.length > 120 ? `  … (${fmtInt(runs.length)} run total)` : "");

  const tokens = a.lz77.tokens;
  const matches = tokens.filter((t) => t.length > 0).length;
  els.lz77Summary.textContent =
    `${fmtInt(tokens.length)} token (${fmtInt(matches)} match, ${fmtInt(tokens.length - matches)} literal) · ` +
    `${fmtInt(a.lz77.bits)} bit · decode ${a.lz77.decoded === a.text ? "persis ✓" : "BERBEDA"}`;
  els.lz77Tokens.textContent = tokens.length === 0
    ? "—"
    : tokens.slice(0, 120).map((t) =>
        t.length === 0
          ? `(${displayChar(t.nextChar)})`
          : `(←${t.offset},${t.length},${t.nextChar === null ? "∅" : displayChar(t.nextChar)})`,
      ).join(" ") + (tokens.length > 120 ? ` … (${fmtInt(tokens.length)} token total)` : "");
}

/* ---------------------------------------------------------------- */
/* Animasi pembangunan pohon                                         */
/* ---------------------------------------------------------------- */

function stopAnimation() {
  if (state.animTimer !== null) {
    clearInterval(state.animTimer);
    state.animTimer = null;
    els.animPlay.textContent = "▶ Putar animasi penggabungan";
  }
}

function renderTreeStep() {
  const a = state.analysis;
  if (!a) return;
  const total = a.merges.length;
  state.animStep = Math.min(Math.max(state.animStep, 0), total);
  els.animSlider.max = String(total);
  els.animSlider.value = String(state.animStep);
  els.animLabel.textContent = `Langkah ${fmtInt(state.animStep)} dari ${fmtInt(total)}`;
  if (state.animStep === 0) {
    renderHuffmanTree(els.tree, a.root);
    els.animDesc.innerHTML = total === 0
      ? "Pohon hanya punya satu daun — tidak ada penggabungan yang perlu dianimasikan."
      : "Pohon final. Tekan putar untuk melihat dua node terkecil digabung berulang kali sampai tersisa satu pohon.";
    return;
  }
  const merge = a.merges[state.animStep - 1];
  renderHuffmanTree(els.tree, a.root, {
    highlightIds: new Set([merge.leftId, merge.rightId, merge.newId]),
  });
  els.animDesc.innerHTML =
    `Langkah ${merge.step}: gabung <strong>${escapeHtml(merge.leftLabel)}</strong> (${fmtInt(merge.leftCount)}) ` +
    `dengan <strong>${escapeHtml(merge.rightLabel)}</strong> (${fmtInt(merge.rightCount)}) ` +
    `menjadi node berbobot <strong>${fmtInt(merge.newCount)}</strong>. ` +
    `Keduanya adalah dua bobot terkecil yang tersisa saat itu.`;
}

els.animPlay.addEventListener("click", () => {
  if (state.animTimer !== null) {
    stopAnimation();
    return;
  }
  if (!state.analysis || state.analysis.merges.length === 0) {
    toast("Tidak ada langkah penggabungan untuk teks ini.");
    return;
  }
  if (state.animStep >= state.analysis.merges.length) state.animStep = 0;
  els.animPlay.textContent = "⏸ Jeda animasi";
  state.animTimer = setInterval(() => {
    state.animStep += 1;
    renderTreeStep();
    if (state.animStep >= state.analysis.merges.length) stopAnimation();
  }, 900);
  renderTreeStep();
});
els.animPrev.addEventListener("click", () => { stopAnimation(); state.animStep -= 1; renderTreeStep(); });
els.animNext.addEventListener("click", () => { stopAnimation(); state.animStep += 1; renderTreeStep(); });
els.animSlider.addEventListener("input", () => {
  stopAnimation();
  state.animStep = Number(els.animSlider.value);
  renderTreeStep();
});

/* ---------------------------------------------------------------- */
/* Analisis utama                                                    */
/* ---------------------------------------------------------------- */

function runAnalysis() {
  stopAnimation();
  const text = els.input.value;
  const symbolCount = [...text].length;
  els.counter.textContent = `${fmtInt(symbolCount)} / ${fmtInt(MAX_TEXT_LENGTH)} simbol`;
  const validation = validateText(text);
  els.error.hidden = validation.ok || symbolCount === 0;
  els.error.textContent = validation.ok ? "" : validation.error;
  els.warning.hidden = validation.warnings.length === 0;
  els.warning.textContent = validation.warnings.join(" ");

  if (!validation.ok) {
    state.analysis = null;
    els.statsGrid.innerHTML = statCard("Menunggu teks", "—", "masukkan teks untuk mulai");
    els.bitstream.textContent = "—";
    els.decodeCheck.textContent = "";
    els.roundtripBadge.textContent = "Roundtrip —";
    els.roundtripBadge.className = "badge";
    els.insightList.innerHTML = "<li>Masukkan teks atau pilih contoh di atas untuk melihat insight.</li>";
    els.codeBody.innerHTML = "";
    els.codeEmpty.hidden = false;
    els.winnerBadge.textContent = "Pemenang: —";
    els.comparisonBody.innerHTML = "";
    els.chart.innerHTML = "";
    els.rleSummary.textContent = "";
    els.rleRuns.textContent = "—";
    els.lz77Summary.textContent = "";
    els.lz77Tokens.textContent = "—";
    renderHuffmanTree(els.tree, null);
    els.animSlider.max = "0";
    els.animLabel.textContent = "Langkah 0 dari 0";
    els.animDesc.textContent = "Pohon akan muncul di sini setelah teks dianalisis.";
    return;
  }

  const analysis = analyzeText(text);
  state.analysis = analysis;
  state.animStep = 0;
  renderStats(analysis);
  renderInsights(analysis);
  renderCodeTable(analysis);
  renderComparison(analysis);
  renderTreeStep();
}

let debounce = null;
els.input.addEventListener("input", () => {
  markActivePreset(null);
  clearTimeout(debounce);
  debounce = setTimeout(runAnalysis, 220);
});
el("btn-analyze").addEventListener("click", runAnalysis);
el("btn-clear").addEventListener("click", () => {
  els.input.value = "";
  markActivePreset(null);
  runAnalysis();
  els.input.focus();
});

/* ---------------------------------------------------------------- */
/* Salin, ekspor, impor                                              */
/* ---------------------------------------------------------------- */

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "eksperimen";
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

el("btn-copy-bits").addEventListener("click", async () => {
  if (!state.analysis) {
    toast("Belum ada bitstream untuk disalin.");
    return;
  }
  try {
    await navigator.clipboard.writeText(state.analysis.bitstream);
    toast(`Bitstream (${fmtInt(state.analysis.bitstream.length)} bit) tersalin.`);
  } catch {
    toast("Peramban menolak akses clipboard — salin manual dari kotak bitstream.");
  }
});

el("btn-export-csv").addEventListener("click", () => {
  if (!state.analysis) {
    toast("Belum ada tabel kode untuk diekspor.");
    return;
  }
  download("kompresku-tabel-kode.csv", codeTableToCSV(state.analysis.codesArray), "text/csv");
  toast("Tabel kode diekspor sebagai CSV.");
});

el("btn-save-experiment").addEventListener("click", saveCurrentExperiment);

el("btn-export-json").addEventListener("click", () => {
  if (!state.analysis) {
    toast("Belum ada analisis untuk diekspor.");
    return;
  }
  const a = state.analysis;
  download("kompresku-eksperimen.json", serializeExperiment({
    name: els.experimentName.value.trim() || "Eksperimen KompresKu",
    createdAt: new Date().toISOString(),
    text: a.text,
    symbolCount: a.symbolCount,
    uniqueCount: a.uniqueCount,
    entropy: a.stats.entropy,
    originalBits: a.stats.originalBits,
    huffmanBits: a.stats.huffmanBits,
    savingPct: a.comparison.winner.savingPct,
    winner: a.comparison.winner.name,
  }), "application/json");
  toast("Eksperimen diekspor sebagai JSON.");
});

el("file-import").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const content = await file.text();
    if (file.name.toLowerCase().endsWith(".json")) {
      const experiment = deserializeExperiment(content);
      els.input.value = experiment.text;
      if (experiment.name) els.experimentName.value = experiment.name;
      toast(`Eksperimen “${experiment.name ?? file.name}” diimpor.`);
    } else {
      els.input.value = content.slice(0, MAX_TEXT_LENGTH * 2);
      toast(`Berkas ${file.name} diimpor sebagai teks.`);
    }
    markActivePreset(null);
    runAnalysis();
  } catch (error) {
    toast(`Impor gagal: ${error.message}`);
  }
});

/* ---------------------------------------------------------------- */
/* Mulai                                                             */
/* ---------------------------------------------------------------- */

renderPresets();
renderHistory();
els.input.value = PRESETS[0].text;
markActivePreset(PRESETS[0].id);
runAnalysis();
