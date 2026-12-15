// app.js — UI Leksika: dasbor, sesi belajar SM-2, kuis, manajer deck.
// Logika murni ada di srs.js & deck.js (diuji terpisah); file ini hanya DOM + localStorage.
import {
  todayKey, review, buildQueue, forecast, deckStats, categoryStats,
  hardestCards, studyStreak, cardStatus, previewIntervals,
} from './srs.js';
import {
  createCard, updateCard, removeCard, listCategories, queryCards,
  exportJSON, exportCSV, importJSON, importCSV,
  makeMultipleChoice, makeTypingQuiz, checkTyping, sampleDeck,
} from './deck.js';

const LS_CARDS = 'leksika.cards.v1';
const LS_DAYS = 'leksika.activeDays.v1';
const LS_LIMIT = 'leksika.newLimit.v1';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_LABEL = { new: 'Baru', due: 'Jatuh tempo', learning: 'Belajar', mastered: 'Dikuasai' };

let cards = loadCards();
let activeDays = loadDays();
let queue = [];
let queueDone = 0;
let revealed = false;
let quiz = null;

function loadCards() {
  try {
    const raw = localStorage.getItem(LS_CARDS);
    if (raw) { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) return parsed; }
  } catch { /* data rusak -> mulai dari deck contoh */ }
  return sampleDeck();
}
function loadDays() {
  try { const p = JSON.parse(localStorage.getItem(LS_DAYS) || '[]'); return Array.isArray(p) ? p : []; }
  catch { return []; }
}
function save() {
  localStorage.setItem(LS_CARDS, JSON.stringify(cards));
  localStorage.setItem(LS_DAYS, JSON.stringify(activeDays));
}
function markActiveToday() {
  const t = todayKey();
  if (!activeDays.includes(t)) { activeDays.push(t); activeDays.sort(); }
}

// ---------- Tabs ----------
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
function switchTab(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'dashboard') renderDashboard();
  if (name === 'study') startSession();
  if (name === 'deck') renderDeck();
}
$('startStudyBtn').addEventListener('click', () => switchTab('study'));

// ---------- Dasbor ----------
function renderDashboard() {
  const today = todayKey();
  const s = deckStats(cards, today);
  $('streakBadge').textContent = `🔥 ${studyStreak(activeDays, today)} hari`;
  $('duePill').textContent = s.due + Math.min(s.new, Number($('newLimit').value || 10));
  const tiles = [
    [s.total, 'total kartu', ''], [s.due, 'jatuh tempo hari ini', 'hot'],
    [s.new, 'kartu baru', ''], [s.learning, 'sedang dipelajari', ''],
    [s.mastered, 'dikuasai (interval ≥ 21 hari)', 'good'],
    [s.retention === null ? '—' : `${s.retention}%`, 'retensi review terakhir', 'good'],
    [s.avgEf || '—', 'rata-rata faktor kemudahan', ''], [s.reviews, 'total review', ''],
  ];
  $('statCards').innerHTML = tiles.map(([n, l, cls]) =>
    `<div class="stat ${cls}"><div class="num">${n}</div><div class="lbl">${l}</div></div>`).join('');
  drawForecast(forecast(cards, today, 14));
  const cats = categoryStats(cards, today);
  $('categoryBars').innerHTML = cats.length ? cats.map((c) => `
    <div class="cat-row"><span>${esc(c.category)}</span>
      <div class="bar"><div style="width:${c.masteryPct}%"></div></div>
      <span>${c.mastered}/${c.total} dikuasai</span></div>`).join('')
    : '<p class="hint">Deck kosong.</p>';
  const hard = hardestCards(cards, 5);
  $('hardestList').innerHTML = hard.length ? hard.map((c) =>
    `<li><b>${esc(c.front)}</b> — ${esc(c.back)} <span>(${c.srs.lapses}× lupa, EF ${c.srs.ef})</span></li>`).join('')
    : '<li>Belum ada review. Mulai sesi belajar pertamamu!</li>';
}

function drawForecast(buckets) {
  const cv = $('forecastChart'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, pad = 34;
  ctx.clearRect(0, 0, W, H);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const bw = (W - pad * 2) / buckets.length;
  ctx.font = '11px system-ui'; ctx.textAlign = 'center';
  buckets.forEach((b, i) => {
    const h = ((H - pad * 2) * b.count) / max;
    const x = pad + i * bw;
    ctx.fillStyle = i === 0 ? '#ffb340' : '#4cc9a7';
    ctx.beginPath();
    ctx.roundRect(x + 3, H - pad - h, bw - 6, Math.max(h, 2), 4);
    ctx.fill();
    ctx.fillStyle = '#e8ecf6';
    if (b.count) ctx.fillText(String(b.count), x + bw / 2, H - pad - h - 5);
    ctx.fillStyle = '#9aa7c4';
    ctx.fillText(b.date.slice(8), x + bw / 2, H - pad + 15);
    if (i === 0) ctx.fillText('hari ini', x + bw / 2, H - 6);
  });
}

// ---------- Sesi belajar ----------
$('newLimit').value = localStorage.getItem(LS_LIMIT) || 10;
$('newLimit').addEventListener('change', () => {
  localStorage.setItem(LS_LIMIT, $('newLimit').value);
  startSession(); renderDashboard();
});

function startSession() {
  queue = buildQueue(cards, todayKey(), Number($('newLimit').value || 10));
  queueDone = 0;
  showCurrent();
}

function showCurrent() {
  revealed = false;
  const total = queueDone + queue.length;
  $('studyProgress').textContent = total
    ? `Kartu ${Math.min(queueDone + 1, total)} dari ${total} · selesai ${queueDone}`
    : 'Tidak ada antrean';
  $('studyBar').style.width = total ? `${(queueDone / total) * 100}%` : '100%';
  $('gradeRow').classList.add('hidden');
  const card = queue[0];
  if (!card) {
    $('fcTag').textContent = 'Selesai 🎉';
    $('fcFront').textContent = queueDone ? 'Kerja bagus!' : 'Semua beres';
    $('fcBack').classList.add('hidden');
    $('fcHint').textContent = 'Tidak ada kartu jatuh tempo / baru tersisa hari ini. Naikkan batas kartu baru atau tambah kartu di tab Deck.';
    $('studyMsg').textContent = '';
    return;
  }
  $('fcTag').textContent = `${card.category} · ${STATUS_LABEL[cardStatus(card)]}`;
  $('fcFront').textContent = card.front;
  $('fcBack').innerHTML = `${esc(card.back)}${card.example ? `<span class="example">“${esc(card.example)}”</span>` : ''}`;
  $('fcBack').classList.add('hidden');
  $('fcHint').textContent = 'Klik kartu / tekan spasi untuk melihat arti';
  $('studyMsg').textContent = card.srs.reviews
    ? `Interval sekarang ${card.srs.interval} hari · EF ${card.srs.ef} · ${card.srs.lapses}× lupa`
    : 'Kartu baru — nilai seberapa mudah kamu mengingatnya setelah melihat arti.';
}

function reveal() {
  if (!queue[0] || revealed) return;
  revealed = true;
  $('fcBack').classList.remove('hidden');
  $('fcHint').textContent = 'Seberapa baik kamu mengingatnya? (tombol 0–5)';
  const preview = previewIntervals(queue[0].srs);
  document.querySelectorAll('.grade').forEach((btn) => {
    const g = btn.dataset.grade;
    btn.querySelector('small').dataset.base ??= btn.querySelector('small').textContent;
    btn.querySelector('small').textContent = `${btn.querySelector('small').dataset.base} · ${preview[g]} hari`;
  });
  $('gradeRow').classList.remove('hidden');
}
$('flashcard').addEventListener('click', reveal);
document.addEventListener('keydown', (e) => {
  if (!$('tab-study').classList.contains('active')) return;
  if (e.code === 'Space') { e.preventDefault(); reveal(); }
  if (revealed && /^[0-5]$/.test(e.key)) gradeCurrent(Number(e.key));
});
document.querySelectorAll('.grade').forEach((btn) =>
  btn.addEventListener('click', () => gradeCurrent(Number(btn.dataset.grade))));

function gradeCurrent(grade) {
  const card = queue[0];
  if (!card || !revealed) return;
  const today = todayKey();
  const idx = cards.findIndex((c) => c.id === card.id);
  const wasNew = cards[idx].srs.reviews === 0;
  cards[idx] = {
    ...cards[idx],
    srs: review(cards[idx].srs, grade, today),
    introducedOn: wasNew ? today : cards[idx].introducedOn,
  };
  markActiveToday();
  save();
  queue.shift();
  // Nilai < 3: kartu muncul lagi di akhir sesi supaya benar-benar dihafal hari ini.
  if (grade < 3) queue.push(cards[idx]); else queueDone += 1;
  showCurrent();
  renderDashboard();
}

// ---------- Kuis ----------
$('quizStart').addEventListener('click', () => {
  const mode = $('quizMode').value;
  const count = Number($('quizCount').value);
  try {
    const questions = mode === 'mc' ? makeMultipleChoice(cards, count) : makeTypingQuiz(cards, count);
    quiz = { mode, questions, idx: 0, score: 0 };
    $('quizScore').textContent = '';
    renderQuestion();
  } catch (e) {
    $('quizArea').innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
});

function renderQuestion() {
  const area = $('quizArea');
  if (!quiz || quiz.idx >= quiz.questions.length) {
    const pct = quiz ? Math.round((quiz.score / quiz.questions.length) * 100) : 0;
    area.innerHTML = quiz ? `<p class="quiz-q">Selesai! Skor ${quiz.score}/${quiz.questions.length} (${pct}%)</p>
      <p class="hint">${pct >= 80 ? 'Mantap — pertahankan streak belajarmu.' : 'Kartu yang salah akan lebih sering muncul di sesi belajar SM-2.'}</p>` : '';
    if (quiz) { markActiveToday(); save(); renderDashboard(); }
    quiz = null;
    return;
  }
  const q = quiz.questions[quiz.idx];
  $('quizScore').textContent = `Soal ${quiz.idx + 1}/${quiz.questions.length} · skor ${quiz.score}`;
  if (quiz.mode === 'mc') {
    area.innerHTML = `<p class="hint">Apa arti kata ini?</p><p class="quiz-q">${esc(q.prompt)}</p>
      ${q.example ? `<p class="hint">“${esc(q.example)}”</p>` : ''}
      <div class="options">${q.options.map((o) =>
        `<button class="option" data-id="${o.id}">${esc(o.text)}</button>`).join('')}</div>
      <p class="quiz-feedback"></p>`;
    area.querySelectorAll('.option').forEach((btn) => btn.addEventListener('click', () => {
      const correct = btn.dataset.id === q.answerId;
      area.querySelectorAll('.option').forEach((b) => {
        b.disabled = true;
        if (b.dataset.id === q.answerId) b.classList.add('correct');
        else if (b === btn) b.classList.add('wrong');
      });
      if (correct) quiz.score += 1;
      area.querySelector('.quiz-feedback').textContent = correct ? '✅ Benar!' : '❌ Belum tepat — yang hijau jawabannya.';
      setTimeout(() => { quiz.idx += 1; renderQuestion(); }, 1100);
    }));
  } else {
    area.innerHTML = `<p class="hint">Ketik kata bahasa Inggrisnya (kategori: ${esc(q.hint)})</p>
      <p class="quiz-q">${esc(q.prompt)}</p>
      <div class="typing-row"><input id="typingInput" autocomplete="off" placeholder="jawabanmu…">
      <button class="btn primary" id="typingCheck">Cek</button></div>
      <p class="quiz-feedback"></p>`;
    const input = $('typingInput');
    input.focus();
    const check = () => {
      const verdict = checkTyping(input.value, q.answer);
      const fb = area.querySelector('.quiz-feedback');
      if (verdict === 'exact') { quiz.score += 1; fb.textContent = '✅ Tepat!'; }
      else if (verdict === 'close') { quiz.score += 0.5; fb.textContent = `🟡 Hampir — ejaan yang benar: ${q.answer}`; }
      else fb.textContent = `❌ Jawabannya: ${q.answer}`;
      input.disabled = true; $('typingCheck').disabled = true;
      setTimeout(() => { quiz.idx += 1; renderQuestion(); }, 1400);
    };
    $('typingCheck').addEventListener('click', check);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
  }
}

// ---------- Deck ----------
function renderDeck() {
  const cats = listCategories(cards);
  $('catList').innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join('');
  const sel = $('filterCategory');
  const keep = sel.value;
  sel.innerHTML = '<option value="">Semua kategori</option>' +
    cats.map((c) => `<option ${c === keep ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const rows = queryCards(cards, {
    search: $('searchBox').value, category: sel.value,
    status: $('filterState').value, sort: $('sortBy').value,
  });
  $('deckBody').innerHTML = rows.length ? rows.map((c) => {
    const st = cardStatus(c);
    return `<tr><td><b>${esc(c.front)}</b></td><td>${esc(c.back)}</td><td>${esc(c.category)}</td>
      <td><span class="badge ${st}">${STATUS_LABEL[st]}</span></td>
      <td>${c.srs.interval} hari</td><td>${c.srs.ef}</td><td>${c.srs.due}</td>
      <td><button class="row-btn" data-edit="${c.id}" title="Edit">✏️</button>
          <button class="row-btn" data-del="${c.id}" title="Hapus">🗑️</button></td></tr>`;
  }).join('') : '<tr><td colspan="8" class="hint">Tidak ada kartu yang cocok. Tambah kartu baru atau longgarkan filter.</td></tr>';
  $('deckCount').textContent = `Menampilkan ${rows.length} dari ${cards.length} kartu.`;
  $('deckBody').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => startEdit(b.dataset.edit)));
  $('deckBody').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const card = cards.find((c) => c.id === b.dataset.del);
    if (confirm(`Hapus kartu "${card.front}"? Jadwal review-nya ikut hilang.`)) {
      cards = removeCard(cards, card.id); save(); renderDeck(); renderDashboard();
    }
  }));
}
['searchBox', 'filterCategory', 'filterState', 'sortBy'].forEach((id) =>
  $(id).addEventListener('input', renderDeck));

$('cardForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = { front: $('fFront').value, back: $('fBack').value, category: $('fCategory').value, example: $('fExample').value };
  try {
    if ($('fId').value) cards = updateCard(cards, $('fId').value, input);
    else cards = [...cards, createCard(input, cards)];
    save(); resetForm(); renderDeck(); renderDashboard();
    $('deckMsg').textContent = 'Kartu tersimpan ✅';
  } catch (err) { $('formError').textContent = err.message; }
});
function startEdit(id) {
  const c = cards.find((x) => x.id === id);
  if (!c) return;
  $('fId').value = c.id; $('fFront').value = c.front; $('fBack').value = c.back;
  $('fCategory').value = c.category; $('fExample').value = c.example;
  $('formTitle').textContent = `Edit kartu: ${c.front}`;
  $('saveBtn').textContent = 'Simpan perubahan';
  $('cancelEdit').classList.remove('hidden');
  $('fFront').focus();
}
function resetForm() {
  $('cardForm').reset(); $('fId').value = ''; $('formError').textContent = '';
  $('formTitle').textContent = 'Tambah kartu'; $('saveBtn').textContent = 'Simpan kartu';
  $('cancelEdit').classList.add('hidden');
}
$('cancelEdit').addEventListener('click', resetForm);

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
$('exportJson').addEventListener('click', () => download('leksika-deck.json', exportJSON(cards), 'application/json'));
$('exportCsv').addEventListener('click', () => download('leksika-deck.csv', exportCSV(cards), 'text/csv'));
$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const result = file.name.toLowerCase().endsWith('.csv')
      ? importCSV(text, cards) : importJSON(text, cards);
    cards = result.cards; save(); renderDeck(); renderDashboard();
    $('deckMsg').textContent = `Impor selesai: ${result.report.added} kartu ditambahkan` +
      (result.report.skipped.length ? `, ${result.report.skipped.length} dilewati (${result.report.skipped.slice(0, 3).join('; ')}${result.report.skipped.length > 3 ? '; …' : ''})` : '') + '.';
  } catch (err) { $('deckMsg').textContent = `Impor gagal: ${err.message}`; }
  e.target.value = '';
});
$('resetSample').addEventListener('click', () => {
  if (!confirm('Ganti seluruh deck dengan 32 kartu contoh? Progres review akan hilang.')) return;
  cards = sampleDeck(); save(); renderDeck(); renderDashboard();
  $('deckMsg').textContent = 'Deck contoh dimuat ulang.';
});
$('clearAll').addEventListener('click', () => {
  if (!confirm('Hapus SEMUA kartu? Tindakan ini tidak bisa dibatalkan (ekspor dulu bila perlu).')) return;
  cards = []; save(); renderDeck(); renderDashboard();
});

// ---------- Mulai ----------
save();
renderDashboard();
renderDeck();
