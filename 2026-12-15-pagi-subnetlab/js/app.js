// app.js — pengikat UI SubnetLab. Semua perhitungan ada di ip.js/vlsm.js/quiz.js.
import {
  analyze, splitSubnets, prefixForSubnetCount, usableHosts, formatNumber, parseCIDR,
} from './ip.js';
import { planVLSM, planToCSV, splitToCSV, planSummaryText, EXAMPLE_REQUIREMENTS } from './vlsm.js';
import { generateQuestion, checkAnswer, createScore, recordAnswer, accuracy } from './quiz.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`subnetlab:${key}`)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`subnetlab:${key}`, JSON.stringify(value)); } catch { /* mode privat */ }
  },
};

let toastTimer;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} disalin 📋`);
  } catch {
    toast('Gagal menyalin — salin manual ya.');
  }
}

function download(filename, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

/* ================= Tab ================= */
document.querySelectorAll('.tabs [role="tab"]').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tabs [role="tab"]').forEach((t) =>
      t.setAttribute('aria-selected', String(t === tab)));
    document.querySelectorAll('.panel').forEach((panel) => {
      panel.hidden = panel.id !== `tab-${tab.dataset.tab}`;
    });
  });
});

/* ================= Kalkulator ================= */
const PRESETS = ['192.168.1.10/24', '172.16.5.200/22', '10.20.30.40/16', '192.168.10.77/26', '203.0.113.9/29'];
$('presets').innerHTML = PRESETS.map((p) => `<button type="button" data-preset="${p}">${p}</button>`).join('');
$('presets').addEventListener('click', (e) => {
  const preset = e.target.closest('[data-preset]')?.dataset.preset;
  if (preset) { $('cidrInput').value = preset; runCalc(); }
});

let history = store.get('history', []);

function renderHistory() {
  $('historyList').innerHTML = history.length
    ? history.map((h) => `<button type="button" data-history="${esc(h)}">${esc(h)}</button>`).join('')
    : '<span class="empty">Belum ada riwayat. Hasil hitunganmu akan muncul di sini.</span>';
}
$('historyList').addEventListener('click', (e) => {
  const value = e.target.closest('[data-history]')?.dataset.history;
  if (value) { $('cidrInput').value = value; runCalc(); }
});
$('clearHistory').addEventListener('click', () => {
  history = []; store.set('history', history); renderHistory(); toast('Riwayat dibersihkan.');
});

function kvRow(label, value, copyable = false) {
  const btn = copyable ? `<button type="button" class="copy-btn" data-copy="${esc(value)}">salin</button>` : '';
  return `<dt>${label}</dt><dd>${esc(value)}${btn}</dd>`;
}

function renderCalc(info) {
  const warnings = [
    info.isNetworkAddress && '<span class="badge warn">⚠ Ini alamat network, bukan host</span>',
    info.isBroadcastAddress && '<span class="badge warn">⚠ Ini alamat broadcast</span>',
  ].filter(Boolean).join('');
  $('calcResult').innerHTML = `
    <h2>${esc(info.cidr)}</h2>
    <p><span class="badge">Kelas ${esc(info.ipClass)}</span><span class="badge">${esc(info.scope)}</span>${warnings}</p>
    <dl class="kv">
      ${kvRow('Alamat IP', `${info.ip}/${info.prefix}`)}
      ${kvRow('Network', info.network, true)}
      ${kvRow('Broadcast', info.broadcast, true)}
      ${kvRow('Host pertama', info.firstHost, true)}
      ${kvRow('Host terakhir', info.lastHost, true)}
      ${kvRow('Subnet mask', info.netmask, true)}
      ${kvRow('Wildcard mask', info.wildcard)}
      ${kvRow('Total alamat', formatNumber(info.totalAddresses))}
      ${kvRow('Host usable', formatNumber(info.usableHosts))}
      ${kvRow('Bit host', `${info.hostBits} bit`)}
    </dl>`;
  $('heroStats').innerHTML = `
    <span class="stat">Blok <b>${esc(info.cidr)}</b></span>
    <span class="stat"><b>${formatNumber(info.usableHosts)}</b> host usable</span>
    <span class="stat">Rentang <b>${esc(info.firstHost)} – ${esc(info.lastHost)}</b></span>`;

  // Visualisasi bit: 4 oktet, tiap bit diwarnai network/host.
  $('bitView').innerHTML = info.binary.map((octet, octetIndex) => {
    const bits = [...octet].map((bit, bitIndex) => {
      const position = octetIndex * 8 + bitIndex;
      const kind = position < info.prefix ? 'net' : 'host';
      const boundary = position === info.prefix && info.prefix > 0 ? ' boundary' : '';
      return `<span class="bit ${kind}${boundary}">${bit}</span>`;
    }).join('');
    return `<div class="octet"><div class="octet-label">oktet ${octetIndex + 1} · ${esc(info.ip.split('.')[octetIndex])} · mask ${esc(info.netmask.split('.')[octetIndex])}</div><div class="bits">${bits}</div></div>`;
  }).join('');
  const pct = Math.min(100, Math.max(0, info.positionInBlock * 100));
  $('addressBar').innerHTML = `<span class="marker" style="left:${pct}%"></span>`;
  $('addressBarCaption').textContent =
    `${info.network} (network) ← posisi ${info.ip} di ${(pct).toFixed(1)}% blok → ${info.broadcast} (broadcast)`;
}

function runCalc() {
  const errorEl = $('calcError');
  try {
    const info = analyze($('cidrInput').value);
    errorEl.hidden = true;
    renderCalc(info);
    $('prefixRange').value = info.prefix;
    updatePrefixLabel(info.prefix);
    const label = `${info.ip}/${info.prefix}`;
    history = [label, ...history.filter((h) => h !== label)].slice(0, 12);
    store.set('history', history);
    renderHistory();
  } catch (err) {
    errorEl.textContent = `⚠ ${err.message}`;
    errorEl.hidden = false;
  }
}

function updatePrefixLabel(prefix) {
  $('prefixLabel').textContent = `/${prefix}`;
  $('prefixHosts').textContent = formatNumber(usableHosts(prefix));
}

$('calcForm').addEventListener('submit', (e) => { e.preventDefault(); runCalc(); });
$('prefixRange').addEventListener('input', (e) => {
  const prefix = Number(e.target.value);
  updatePrefixLabel(prefix);
  try {
    const { ip } = parseCIDR($('cidrInput').value);
    const dotted = [24, 16, 8, 0].map((s) => (ip >>> s) & 0xff).join('.');
    $('cidrInput').value = `${dotted}/${prefix}`;
    runCalc();
  } catch { /* input belum valid, biarkan pengguna memperbaikinya */ }
});
document.addEventListener('click', (e) => {
  const value = e.target.closest('[data-copy]')?.dataset.copy;
  if (value) copyText(value, value);
});

/* ================= Pecah subnet ================= */
let lastSplit = null;
$('splitForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const errorEl = $('splitError');
  try {
    const base = $('splitBase').value;
    const wanted = Number($('splitCount').value);
    const newPrefix = wanted >= 1
      ? prefixForSubnetCount(parseCIDR(base).prefix, wanted)
      : Number($('splitPrefix').value);
    if (wanted >= 1) $('splitPrefix').value = newPrefix;
    lastSplit = splitSubnets(base, newPrefix);
    errorEl.hidden = true;
    $('splitTitle').textContent = `${lastSplit.base} → /${lastSplit.newPrefix}`;
    $('splitSummary').textContent =
      `${formatNumber(lastSplit.totalSubnets)} subnet (pinjam ${lastSplit.borrowedBits} bit), `
      + `${formatNumber(lastSplit.hostsPerSubnet)} host usable per subnet`
      + (lastSplit.truncated ? ` — menampilkan ${lastSplit.subnets.length} baris pertama.` : '.');
    $('splitTable').innerHTML = `
      <thead><tr><th>No</th><th>CIDR</th><th>Rentang Host</th><th>Broadcast</th><th>Host Usable</th></tr></thead>
      <tbody>${lastSplit.subnets.map((s) => `<tr>
        <td>${s.index}</td><td class="mono">${esc(s.cidr)}</td>
        <td class="mono">${esc(s.firstHost)} – ${esc(s.lastHost)}</td>
        <td class="mono">${esc(s.broadcast)}</td><td>${formatNumber(s.usableHosts)}</td></tr>`).join('')}
      </tbody>`;
    $('splitCsv').disabled = false;
  } catch (err) {
    errorEl.textContent = `⚠ ${err.message}`;
    errorEl.hidden = false;
  }
});
$('splitCsv').addEventListener('click', () => {
  if (lastSplit) download(`subnet-${lastSplit.base.replace('/', '-')}-ke-${lastSplit.newPrefix}.csv`, splitToCSV(lastSplit));
});

/* ================= VLSM ================= */
let requirements = store.get('vlsm-reqs', EXAMPLE_REQUIREMENTS);
let editingId = null;
let lastPlan = null;
const SEGMENT_COLORS = ['#34d399', '#38bdf8', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171'];

function saveRequirements() { store.set('vlsm-reqs', requirements); }

function renderRequirements() {
  $('reqList').innerHTML = requirements.length
    ? requirements.map((r) => `<div class="req">
        <span><b>${esc(r.name)}</b> <span class="meta">· butuh ${formatNumber(r.hosts)} host</span></span>
        <span class="actions">
          <button type="button" class="ghost" data-edit="${esc(r.id)}">✏️ Edit</button>
          <button type="button" class="ghost" data-delete="${esc(r.id)}">🗑 Hapus</button>
        </span></div>`).join('')
    : '<p class="empty">Belum ada segmen. Tambahkan kebutuhan host tiap ruangan/segmen di atas, atau muat contoh kampus.</p>';
}

function renderPlan() {
  const errorEl = $('vlsmError');
  renderRequirements();
  if (!requirements.length) {
    lastPlan = null;
    $('vlsmUsage').innerHTML = '';
    $('vlsmTable').innerHTML = '';
    $('vlsmNote').textContent = 'Rencana alokasi akan muncul setelah ada segmen.';
    errorEl.hidden = true;
    return;
  }
  try {
    lastPlan = planVLSM($('vlsmBase').value, requirements);
    errorEl.hidden = true;
  } catch (err) {
    lastPlan = null;
    errorEl.textContent = `⚠ ${err.message}`;
    errorEl.hidden = false;
    $('vlsmUsage').innerHTML = '';
    $('vlsmTable').innerHTML = '';
    $('vlsmNote').textContent = '';
    return;
  }
  const plan = lastPlan;
  const segments = plan.allocations.map((a, i) => {
    const width = (2 ** (32 - a.prefix)) / plan.totalAddresses * 100;
    return `<div class="usage-seg" style="width:${width}%;background:${SEGMENT_COLORS[i % SEGMENT_COLORS.length]}" title="${esc(a.name)} ${esc(a.cidr)}"></div>`;
  }).join('');
  $('vlsmUsage').innerHTML = `
    <div class="usage">
      <p class="hint">Blok ${esc(plan.base)} terpakai <b>${(plan.usageRatio * 100).toFixed(1)}%</b>
        (${formatNumber(plan.usedAddresses)} dari ${formatNumber(plan.totalAddresses)} alamat),
        sisa bebas ${formatNumber(plan.freeAddresses)} alamat.</p>
      <div class="usage-track">${segments}</div>
      <div class="usage-legend">${plan.allocations.map((a, i) =>
        `<span><span class="sw" style="background:${SEGMENT_COLORS[i % SEGMENT_COLORS.length]}"></span>${esc(a.name)} ${esc(a.cidr)}</span>`).join('')}
      </div>
    </div>`;
  $('vlsmTable').innerHTML = `
    <thead><tr><th>Segmen</th><th>Butuh</th><th>CIDR</th><th>Rentang Host</th><th>Broadcast</th><th>Usable</th><th>Utilisasi</th></tr></thead>
    <tbody>${plan.allocations.map((a) => `<tr>
      <td>${esc(a.name)}</td><td>${formatNumber(a.requestedHosts)}</td>
      <td class="mono">${esc(a.cidr)}</td>
      <td class="mono">${esc(a.firstHost)} – ${esc(a.lastHost)}</td>
      <td class="mono">${esc(a.broadcast)}</td><td>${formatNumber(a.usableHosts)}</td>
      <td>${(a.utilization * 100).toFixed(0)}%</td></tr>`).join('')}
    </tbody>`;
  $('vlsmNote').textContent = plan.freeBlocks.length
    ? `Sisa ruang bebas (masih bisa dialokasikan): ${plan.freeBlocks.map((b) => b.cidr).join(', ')}.`
    : 'Blok induk habis terpakai persis — tidak ada sisa.';
}

$('reqForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('reqName').value.trim();
  const hosts = Number($('reqHosts').value);
  if (!name || !Number.isInteger(hosts) || hosts < 1) return;
  if (editingId) {
    requirements = requirements.map((r) => (r.id === editingId ? { ...r, name, hosts } : r));
    stopEditing();
    toast(`Segmen "${name}" diperbarui.`);
  } else {
    requirements = [...requirements, { id: `seg-${Date.now()}`, name, hosts }];
    toast(`Segmen "${name}" ditambahkan.`);
  }
  $('reqName').value = ''; $('reqHosts').value = '';
  saveRequirements(); renderPlan();
});

function stopEditing() {
  editingId = null;
  $('reqSubmit').textContent = '+ Tambah Segmen';
  $('reqCancel').hidden = true;
}
$('reqCancel').addEventListener('click', () => {
  stopEditing(); $('reqName').value = ''; $('reqHosts').value = '';
});
$('reqList').addEventListener('click', (e) => {
  const editId = e.target.closest('[data-edit]')?.dataset.edit;
  const deleteId = e.target.closest('[data-delete]')?.dataset.delete;
  if (editId) {
    const req = requirements.find((r) => r.id === editId);
    if (req) {
      editingId = editId;
      $('reqName').value = req.name; $('reqHosts').value = req.hosts;
      $('reqSubmit').textContent = '💾 Simpan Perubahan';
      $('reqCancel').hidden = false;
      $('reqName').focus();
    }
  }
  if (deleteId) {
    requirements = requirements.filter((r) => r.id !== deleteId);
    if (editingId === deleteId) stopEditing();
    saveRequirements(); renderPlan();
  }
});
$('vlsmBase').addEventListener('input', renderPlan);
$('vlsmExample').addEventListener('click', () => {
  requirements = EXAMPLE_REQUIREMENTS.map((r) => ({ ...r }));
  $('vlsmBase').value = '192.168.10.0/24';
  saveRequirements(); renderPlan(); toast('Contoh kampus dimuat 🎓');
});
$('vlsmClear').addEventListener('click', () => {
  requirements = []; stopEditing(); saveRequirements(); renderPlan();
});
$('vlsmCsv').addEventListener('click', () => {
  if (lastPlan) download(`vlsm-${lastPlan.base.replace('/', '-')}.csv`, planToCSV(lastPlan));
  else toast('Belum ada rencana yang valid untuk diekspor.');
});
$('vlsmCopy').addEventListener('click', () => {
  if (lastPlan) copyText(planSummaryText(lastPlan), 'Ringkasan VLSM');
  else toast('Belum ada rencana yang valid untuk disalin.');
});

/* ================= Kuis ================= */
let score = store.get('quiz-score', createScore());
let currentQuestion = null;
let answered = false;

function renderScore() {
  const acc = accuracy(score);
  $('quizScore').innerHTML = `
    <span class="stat badge">Skor <b>${score.correct}/${score.total}</b></span>
    <span class="badge">Akurasi <b>${acc === null ? '—' : `${(acc * 100).toFixed(0)}%`}</b></span>
    <span class="badge">🔥 Streak <b>${score.streak}</b> (terbaik ${score.bestStreak})</span>`;
}

function newQuestion() {
  currentQuestion = generateQuestion(Math.random, $('quizLevel').value);
  answered = false;
  $('quizQuestion').textContent = currentQuestion.prompt;
  $('quizAnswer').value = '';
  $('quizFeedback').textContent = '';
  $('quizFeedback').className = '';
  $('quizAnswer').focus();
}

$('quizNext').addEventListener('click', newQuestion);
$('quizLevel').addEventListener('change', newQuestion);
$('quizForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!currentQuestion) { newQuestion(); return; }
  if (answered) { newQuestion(); return; }
  const correct = checkAnswer(currentQuestion, $('quizAnswer').value);
  answered = true;
  score = recordAnswer(score, correct);
  store.set('quiz-score', score);
  renderScore();
  const feedback = $('quizFeedback');
  feedback.className = correct ? 'ok' : 'bad';
  feedback.textContent = correct
    ? `✅ Benar! ${currentQuestion.explanation} Tekan Enter / Soal Baru untuk lanjut.`
    : `❌ Belum tepat — jawaban benar: ${currentQuestion.answer}. ${currentQuestion.explanation}`;
});

/* ================= Mulai ================= */
renderHistory();
runCalc();
renderPlan();
renderScore();
newQuestion();
