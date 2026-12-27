// Pengkabelan UI OtomataKu: kompilasi regex, graf, simulasi langkah demi
// langkah, analisis, ekuivalensi, suite uji, mesin tersimpan (localStorage),
// serta ekspor/impor JSON.

import { RegexParseError, astToString, compressChars } from './regex.js';
import {
  compileRegex,
  completeDFA,
  minimizeDFA,
  simulateNFA,
  simulateDFA,
  enumerateAccepted,
  checkEquivalence,
  dfaAccepts,
} from './automata.js';
import { nfaToGraph, dfaToGraph, renderGraph, setGraphZoom } from './graph.js';

const $ = (id) => document.getElementById(id);

const PRESETS = [
  { name: 'Berakhir “abb”', pattern: '(a|b)*abb', sample: 'ababb' },
  { name: 'Identifier', pattern: '[a-z][a-z0-9_]*', sample: 'nama_1' },
  { name: 'Biner habis dibagi 3', pattern: '(0|1(01*0)*1)*', sample: '110' },
  { name: 'Email sederhana', pattern: '[a-z0-9]+@[a-z]+\\.[a-z]{2,3}', sample: 'budi@mail.com' },
  { name: 'Bilangan desimal', pattern: '[0-9]+(\\.[0-9]+)?', sample: '3.14' },
  { name: 'Kata sandi mini', pattern: '[a-z]{4,8}[0-9]{2}', sample: 'rahasia42' },
];

const TESTS_KEY = 'otomataku.tests.v1';
const MACHINES_KEY = 'otomataku.machines.v1';
const DEFAULT_TESTS = [
  { input: 'abb', expect: 'accept' },
  { input: 'aabb', expect: 'accept' },
  { input: 'bababb', expect: 'accept' },
  { input: 'ab', expect: 'reject' },
  { input: '', expect: 'reject' },
];

const state = {
  compiled: null,
  tab: 'dfa',
  showDead: false,
  zoom: 1,
  simSteps: [],
  simIndex: 0,
  simTimer: null,
  simAccepted: false,
  tests: loadJSON(TESTS_KEY, DEFAULT_TESTS),
  machines: loadJSON(MACHINES_KEY, []),
  editingTest: -1,
  testResults: null,
  distinguishing: null,
};

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return structuredClone(fallback);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* localStorage tidak tersedia (mis. mode privat): abaikan dengan tenang */
  }
}

function escapeHTML(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function displayString(text) {
  return text === '' ? 'ε (string kosong)' : text;
}

// ------------------------------------------------------------ kompilasi ----

function currentDFA() {
  if (!state.compiled) return null;
  if (state.tab === 'min') {
    return minimizeDFA(state.compiled.dfa, { removeSink: !state.showDead });
  }
  return state.showDead ? completeDFA(state.compiled.dfa) : state.compiled.dfa;
}

function compileAndRender() {
  stopPlayback();
  const pattern = $('regex-input').value;
  const errorBox = $('regex-error');
  try {
    state.compiled = compileRegex(pattern);
    errorBox.hidden = true;
    $('regex-input').classList.remove('invalid');
    const a = state.compiled.analysis;
    $('regex-ok').textContent =
      `Valid · alfabet {${compressChars(a.alphabet) || '∅'}} · ` +
      `NFA ${a.nfaStates} state → DFA ${a.dfaStates} → minimal ${a.minStates} state.`;
  } catch (err) {
    state.compiled = null;
    $('regex-input').classList.add('invalid');
    $('regex-ok').textContent = '';
    if (err instanceof RegexParseError) {
      const pointer = `${' '.repeat(err.pos)}▲ posisi ${err.pos + 1}`;
      errorBox.textContent = `${err.message}\n${pattern}\n${pointer}`;
      errorBox.style.whiteSpace = 'pre-wrap';
      errorBox.style.fontFamily = 'Consolas, monospace';
    } else {
      errorBox.textContent = `Gagal mengompilasi regex: ${err.message}`;
    }
    errorBox.hidden = false;
  }
  state.testResults = null;
  $('test-summary').textContent = '';
  renderGraphPanel();
  renderAnalysis();
  resetSimulation();
  renderTests();
}

// ----------------------------------------------------------------- graf ----

function activeStateIds() {
  const step = state.simSteps[state.simIndex];
  if (!step) return new Set();
  return new Set(step.activeIds);
}

function renderGraphPanel() {
  const container = $('graph-container');
  if (!state.compiled) {
    container.innerHTML = '<p class="empty-note">Perbaiki pola regex untuk melihat graf automata.</p>';
    return;
  }
  const graph =
    state.tab === 'nfa' ? nfaToGraph(state.compiled.nfa) : dfaToGraph(currentDFA());
  const { svg } = renderGraph(container, graph, { activeStates: activeStateIds() });
  setGraphZoom(svg, state.zoom);
  $('zoom-reset').textContent = `${Math.round(state.zoom * 100)}%`;
}

// ------------------------------------------------------------- simulasi ----

function buildSimSteps() {
  if (!state.compiled) return { steps: [], accepted: false };
  const input = $('sim-input').value;
  if (state.tab === 'nfa') {
    const { accepted, trace } = simulateNFA(state.compiled.nfa, input);
    const steps = trace.map((t) => ({
      char: t.char,
      activeIds: t.states,
      label:
        t.states.length === 0
          ? '∅ (tidak ada state aktif)'
          : `{${t.states.map((id) => `q${id}`).join(', ')}}`,
    }));
    return { steps, accepted };
  }
  const dfa = currentDFA();
  const { accepted, trace } = simulateDFA(dfa, input);
  const steps = trace.map((t) => ({
    char: t.char,
    activeIds: t.state === null ? [] : [t.state],
    label: t.state === null ? 'dead (transisi tidak ada)' : dfa.states[t.state].name,
  }));
  return { steps, accepted };
}

function resetSimulation() {
  stopPlayback();
  const { steps, accepted } = buildSimSteps();
  state.simSteps = steps;
  state.simAccepted = accepted;
  state.simIndex = 0;
  renderSimulation();
}

function renderSimulation() {
  renderGraphPanel();
  const traceList = $('sim-trace');
  const verdict = $('sim-verdict');
  if (!state.compiled || state.simSteps.length === 0) {
    traceList.innerHTML = '';
    verdict.hidden = true;
    $('sim-status').textContent = 'Regex belum valid, simulasi tidak dapat dijalankan.';
    return;
  }
  traceList.innerHTML = state.simSteps
    .map((step, i) => {
      const read = step.char === null ? 'mulai' : `baca '${escapeHTML(step.char)}'`;
      const cls = i === state.simIndex ? ' class="current"' : '';
      return `<li${cls}>${read} → ${escapeHTML(step.label)}</li>`;
    })
    .join('');
  const total = state.simSteps.length - 1;
  $('sim-status').textContent =
    `Langkah ${state.simIndex} dari ${total} pada tab ${tabName()} ` +
    `untuk input ${JSON.stringify($('sim-input').value)}.`;
  const finished = state.simIndex >= total;
  verdict.hidden = !finished;
  if (finished) {
    verdict.textContent = state.simAccepted
      ? `✓ DITERIMA — ${JSON.stringify($('sim-input').value)} termasuk bahasa regex ini.`
      : `✗ DITOLAK — ${JSON.stringify($('sim-input').value)} tidak termasuk bahasa regex ini.`;
    verdict.className = `verdict ${state.simAccepted ? 'accepted' : 'rejected'}`;
  }
}

function tabName() {
  return { nfa: 'ε-NFA', dfa: 'DFA', min: 'DFA minimal' }[state.tab];
}

function stepSimulation() {
  if (state.simIndex < state.simSteps.length - 1) {
    state.simIndex++;
    renderSimulation();
  }
}

function stopPlayback() {
  if (state.simTimer !== null) {
    clearInterval(state.simTimer);
    state.simTimer = null;
    $('sim-play').textContent = '▶ Putar';
  }
}

function togglePlayback() {
  if (state.simTimer !== null) {
    stopPlayback();
    return;
  }
  if (!state.compiled) return;
  if (state.simIndex >= state.simSteps.length - 1) state.simIndex = 0;
  $('sim-play').textContent = '⏸ Jeda';
  renderSimulation();
  state.simTimer = setInterval(() => {
    if (state.simIndex >= state.simSteps.length - 1) {
      stopPlayback();
      return;
    }
    stepSimulation();
    if (state.simIndex >= state.simSteps.length - 1) stopPlayback();
  }, 750);
}

// -------------------------------------------------------------- analisis ----

function renderAnalysis() {
  const grid = $('stats-grid');
  const list = $('analysis-list');
  if (!state.compiled) {
    grid.innerHTML = '';
    list.innerHTML = '<dt>Status</dt><dd>Regex belum valid.</dd>';
    $('enum-result').textContent = 'Belum dijalankan.';
    return;
  }
  const a = state.compiled.analysis;
  const card = (value, label) =>
    `<div class="stat-card"><span class="value">${value}</span><span class="label">${label}</span></div>`;
  grid.innerHTML = [
    card(a.nfaStates, `state ε-NFA · ${a.nfaTransitions} transisi`),
    card(a.dfaStates, `state DFA · ${a.dfaTransitions} transisi`),
    card(a.minStates, `state DFA minimal · ${a.minTransitions} transisi`),
    card(a.alphabet.length, 'simbol alfabet'),
  ].join('');
  const rows = [
    ['Alfabet Σ', a.alphabet.length ? `{${compressChars(a.alphabet)}}` : '∅ (kosong)'],
    ['Struktur AST', astToString(state.compiled.ast)],
    ['Menerima string kosong?', a.acceptsEmpty ? 'Ya' : 'Tidak'],
    ['Bahasa kosong?', a.languageEmpty ? 'Ya, tidak ada string yang diterima' : 'Tidak'],
    [
      'String diterima terpendek',
      a.shortest === null ? '— (bahasa kosong)' : displayString(a.shortest),
    ],
  ];
  list.innerHTML = rows
    .map(([k, v]) => `<dt>${escapeHTML(k)}</dt><dd>${escapeHTML(v)}</dd>`)
    .join('');
}

function runEnumeration() {
  const out = $('enum-result');
  if (!state.compiled) {
    out.textContent = 'Regex belum valid.';
    return;
  }
  const maxLength = Math.min(10, Math.max(0, Number($('enum-length').value) || 0));
  const { strings, truncated } = enumerateAccepted(state.compiled.dfa, maxLength, 100);
  if (strings.length === 0) {
    out.textContent = `Tidak ada string diterima dengan panjang ≤ ${maxLength}.`;
    return;
  }
  out.textContent =
    `${strings.length} string (panjang ≤ ${maxLength}): ` +
    strings.map(displayString).join(', ') +
    (truncated ? ' … (dibatasi 100 hasil pertama)' : '');
}

// ----------------------------------------------------------- ekuivalensi ----

function runEquivalence() {
  const out = $('equiv-result');
  const useButton = $('equiv-use');
  state.distinguishing = null;
  useButton.hidden = true;
  const patternA = $('regex-input').value;
  const patternB = $('regex-b-input').value;
  try {
    const result = checkEquivalence(patternA, patternB);
    if (result.equivalent) {
      out.innerHTML =
        '✓ <strong>Ekuivalen.</strong> Kedua regex menerima bahasa yang persis sama ' +
        `(diperiksa atas alfabet {${escapeHTML(compressChars(result.alphabet))}}).`;
    } else {
      state.distinguishing = result.distinguishingString;
      useButton.hidden = false;
      const who = result.acceptedBy === 'first' ? 'regex utama' : 'regex pembanding';
      out.innerHTML =
        `✗ <strong>Tidak ekuivalen.</strong> String pembeda terpendek: ` +
        `<code>${escapeHTML(displayString(result.distinguishingString))}</code> — ` +
        `diterima oleh ${who}, ditolak oleh yang lain.`;
    }
  } catch (err) {
    out.textContent =
      err instanceof RegexParseError
        ? `Regex tidak valid (posisi ${err.pos + 1}): ${err.message}`
        : `Gagal memeriksa: ${err.message}`;
  }
}

// -------------------------------------------------------------- suite uji ----

function renderTests() {
  const list = $('test-list');
  $('test-empty').hidden = state.tests.length > 0;
  list.innerHTML = state.tests
    .map((test, i) => {
      const result = state.testResults?.[i];
      const resultBadge = result
        ? `<span class="badge ${result.pass ? 'pass' : 'fail'}">${result.pass ? 'Lulus' : 'Gagal'} · aktual ${result.actual ? 'diterima' : 'ditolak'}</span>`
        : '';
      return `<li>
        <span class="grow"><code>${escapeHTML(displayString(test.input))}</code></span>
        <span class="badge ${test.expect}">${test.expect === 'accept' ? 'harus diterima' : 'harus ditolak'}</span>
        ${resultBadge}
        <button type="button" class="small" data-edit-test="${i}">Edit</button>
        <button type="button" class="small danger" data-delete-test="${i}">Hapus</button>
      </li>`;
    })
    .join('');
}

function runTests() {
  const summary = $('test-summary');
  if (!state.compiled) {
    summary.textContent = 'Regex utama belum valid, suite tidak dapat dijalankan.';
    return;
  }
  if (state.tests.length === 0) {
    summary.textContent = 'Suite kosong, tidak ada kasus untuk dijalankan.';
    return;
  }
  state.testResults = state.tests.map((test) => {
    const actual = dfaAccepts(state.compiled.dfa, test.input);
    return { actual, pass: actual === (test.expect === 'accept') };
  });
  const passed = state.testResults.filter((r) => r.pass).length;
  summary.textContent =
    passed === state.tests.length
      ? `✓ Semua lulus: ${passed}/${state.tests.length} kasus sesuai ekspektasi.`
      : `${passed}/${state.tests.length} lulus, ${state.tests.length - passed} gagal. Periksa badge pada tiap kasus.`;
  renderTests();
}

function submitTest(event) {
  event.preventDefault();
  const entry = { input: $('test-input').value, expect: $('test-expect').value };
  if (state.editingTest >= 0) {
    state.tests[state.editingTest] = entry;
    cancelEditTest();
  } else {
    state.tests.push(entry);
  }
  state.testResults = null;
  $('test-input').value = '';
  saveJSON(TESTS_KEY, state.tests);
  renderTests();
}

function cancelEditTest() {
  state.editingTest = -1;
  $('test-submit').textContent = 'Tambah kasus';
  $('test-cancel-edit').hidden = true;
  $('test-input').value = '';
}

// --------------------------------------------------------- mesin tersimpan ----

function renderMachines() {
  const list = $('machine-list');
  $('machine-empty').hidden = state.machines.length > 0;
  list.innerHTML = state.machines
    .map(
      (machine, i) => `<li>
        <span class="grow"><strong>${escapeHTML(machine.name)}</strong>
          <span class="sub"><code>${escapeHTML(machine.pattern)}</code></span></span>
        <button type="button" class="small" data-load-machine="${i}">Muat</button>
        <button type="button" class="small danger" data-delete-machine="${i}">Hapus</button>
      </li>`,
    )
    .join('');
}

function saveMachine() {
  const pattern = $('regex-input').value;
  const name = $('machine-name').value.trim() || pattern || '(regex kosong)';
  const existing = state.machines.findIndex((m) => m.name === name);
  if (existing >= 0) state.machines[existing] = { name, pattern };
  else state.machines.push({ name, pattern });
  $('machine-name').value = '';
  saveJSON(MACHINES_KEY, state.machines);
  renderMachines();
}

// ------------------------------------------------------------ ekspor/impor ----

function exportJSON() {
  const payload = {
    app: 'OtomataKu',
    version: 1,
    regex: $('regex-input').value,
    tests: state.tests,
    machines: state.machines,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'otomataku-suite.json';
  link.click();
  URL.revokeObjectURL(url);
  $('test-summary').textContent = 'JSON suite + mesin tersimpan berhasil diekspor.';
}

async function importJSON(file) {
  const summary = $('test-summary');
  try {
    const payload = JSON.parse(await file.text());
    if (!payload || typeof payload !== 'object') throw new Error('isi file bukan objek JSON');
    const tests = Array.isArray(payload.tests) ? payload.tests : [];
    const machines = Array.isArray(payload.machines) ? payload.machines : [];
    state.tests = tests
      .filter((t) => t && typeof t.input === 'string')
      .map((t) => ({ input: t.input, expect: t.expect === 'reject' ? 'reject' : 'accept' }));
    state.machines = machines
      .filter((m) => m && typeof m.name === 'string' && typeof m.pattern === 'string')
      .map((m) => ({ name: m.name, pattern: m.pattern }));
    if (typeof payload.regex === 'string') $('regex-input').value = payload.regex;
    saveJSON(TESTS_KEY, state.tests);
    saveJSON(MACHINES_KEY, state.machines);
    compileAndRender();
    renderMachines();
    summary.textContent =
      `Impor berhasil: ${state.tests.length} kasus uji dan ${state.machines.length} mesin dimuat.`;
  } catch (err) {
    summary.textContent = `Impor gagal: ${err.message}. Pastikan file adalah ekspor JSON OtomataKu.`;
  }
}

// ----------------------------------------------------------------- preset ----

function renderPresets() {
  $('preset-list').innerHTML = PRESETS.map(
    (preset, i) =>
      `<button type="button" class="chip" data-preset="${i}" title="${escapeHTML(preset.pattern)}">${escapeHTML(preset.name)}</button>`,
  ).join('');
}

// ------------------------------------------------------------------ wiring ----

function init() {
  renderPresets();
  renderMachines();

  $('regex-input').addEventListener('input', compileAndRender);
  $('preset-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-preset]');
    if (!button) return;
    const preset = PRESETS[Number(button.dataset.preset)];
    $('regex-input').value = preset.pattern;
    $('sim-input').value = preset.sample;
    compileAndRender();
  });

  document.querySelectorAll('[data-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      state.tab = button.dataset.tab;
      document.querySelectorAll('[data-tab]').forEach((b) => {
        b.classList.toggle('active', b === button);
        b.setAttribute('aria-selected', String(b === button));
      });
      resetSimulation();
    });
  });
  $('show-dead').addEventListener('change', (event) => {
    state.showDead = event.target.checked;
    resetSimulation();
  });

  $('zoom-in').addEventListener('click', () => {
    state.zoom = Math.min(2.5, state.zoom + 0.25);
    renderGraphPanel();
  });
  $('zoom-out').addEventListener('click', () => {
    state.zoom = Math.max(0.4, state.zoom - 0.25);
    renderGraphPanel();
  });
  $('zoom-reset').addEventListener('click', () => {
    state.zoom = 1;
    renderGraphPanel();
  });

  $('sim-input').addEventListener('input', resetSimulation);
  $('sim-play').addEventListener('click', togglePlayback);
  $('sim-step').addEventListener('click', () => {
    stopPlayback();
    stepSimulation();
  });
  $('sim-reset').addEventListener('click', resetSimulation);

  $('enum-run').addEventListener('click', runEnumeration);
  $('equiv-run').addEventListener('click', runEquivalence);
  $('equiv-use').addEventListener('click', () => {
    if (state.distinguishing === null) return;
    $('sim-input').value = state.distinguishing;
    resetSimulation();
    $('sim-input').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  $('test-form').addEventListener('submit', submitTest);
  $('test-cancel-edit').addEventListener('click', cancelEditTest);
  $('test-run').addEventListener('click', runTests);
  $('test-list').addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit-test]');
    const del = event.target.closest('[data-delete-test]');
    if (edit) {
      const i = Number(edit.dataset.editTest);
      state.editingTest = i;
      $('test-input').value = state.tests[i].input;
      $('test-expect').value = state.tests[i].expect;
      $('test-submit').textContent = 'Simpan perubahan';
      $('test-cancel-edit').hidden = false;
      $('test-input').focus();
    }
    if (del) {
      state.tests.splice(Number(del.dataset.deleteTest), 1);
      state.testResults = null;
      saveJSON(TESTS_KEY, state.tests);
      renderTests();
    }
  });

  $('machine-save').addEventListener('click', saveMachine);
  $('machine-list').addEventListener('click', (event) => {
    const load = event.target.closest('[data-load-machine]');
    const del = event.target.closest('[data-delete-machine]');
    if (load) {
      $('regex-input').value = state.machines[Number(load.dataset.loadMachine)].pattern;
      compileAndRender();
    }
    if (del) {
      state.machines.splice(Number(del.dataset.deleteMachine), 1);
      saveJSON(MACHINES_KEY, state.machines);
      renderMachines();
    }
  });

  $('export-json').addEventListener('click', exportJSON);
  $('import-json').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) importJSON(file);
    event.target.value = '';
  });

  compileAndRender();
}

init();
