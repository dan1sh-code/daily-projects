'use strict';
/* NadaKu app — UI + WebAudio + localStorage. Logika murni ada di core.js. */
const C = window.NadaCore;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const LS_SAVED = 'nadaku.saved.v1';
const LS_QUIZ = 'nadaku.quiz.v1';

const state = {
  rootName: 'C',
  scaleId: 'mayor',
  mode: 'mayor', // untuk analisis harmoni: mayor/minor
  selected: new Set(), // midi piano terpilih
  progression: [],
  saved: load(LS_SAVED, []),
  quizHistory: load(LS_QUIZ, []),
  quiz: null,
  quizAnswered: false,
};

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* penuh/diblokir: abaikan */ }
}
const keyRootPc = () => C.ROOTS.find((r) => r.name === state.rootName).pc;
const preferFlat = () => state.rootName.includes('b');

/* ---------------- Audio ---------------- */
let audioCtx = null;
function ctx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function playNote(midi, when = 0, dur = 0.9, gainPeak = 0.16) {
  const ac = ctx();
  const t = ac.currentTime + when;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.value = C.midiToFreq(midi);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(gainPeak, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t); osc.stop(t + dur + 0.05);
}
const playNotes = (midis, stagger = 0, dur = 0.9) =>
  midis.forEach((m, i) => playNote(m, i * stagger, dur));
function chordMidis(chord, base = 60) {
  const root = base + C.mod12(chord.rootPc - base);
  const notes = C.CHORDS[chord.quality].intervals.map((i) => root + i);
  if (chord.bassPc !== null && chord.bassPc !== undefined) {
    notes.unshift(root - 12 + C.mod12(chord.bassPc - chord.rootPc));
  }
  return notes;
}
function playProgression(voicings) {
  const step = 0.85;
  voicings.forEach((notes, i) => {
    notes.forEach((m) => playNote(m, i * step, step + 0.25));
    setTimeout(() => highlightChord(i), i * step * 1000);
  });
  setTimeout(() => highlightChord(-1), voicings.length * step * 1000);
}
function highlightChord(i) {
  document.querySelectorAll('.prog-chord').forEach((el, j) =>
    el.classList.toggle('playing', j === i));
}

/* ---------------- Statistik header ---------------- */
function renderStats() {
  const q = C.quizStats(state.quizHistory);
  $('stats').innerHTML = [
    [state.saved.length, 'progresi tersimpan'],
    [state.progression.length, 'akor di progresi'],
    [q.total ? Math.round(q.accuracy * 100) + '%' : '—', 'akurasi telinga'],
    [q.bestStreak, 'streak terbaik'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
}

/* ---------------- Kunci, skala, circle ---------------- */
function renderKeyControls() {
  $('key-root').innerHTML = C.ROOTS.map((r) =>
    `<option ${r.name === state.rootName ? 'selected' : ''}>${r.name}</option>`).join('');
  $('key-scale').innerHTML = Object.entries(C.SCALES).map(([id, s]) =>
    `<option value="${id}" ${id === state.scaleId ? 'selected' : ''}>${s.label}</option>`).join('');
  $('sample-prog').innerHTML = C.SAMPLES.map((s) =>
    `<option value="${s.id}">${esc(s.label)}</option>`).join('');
}

function renderScale() {
  const notes = C.scaleNotes(state.rootName, state.scaleId);
  $('scale-chips').innerHTML = notes.map((n) =>
    `<span class="chip ${n.degree === 1 ? 'root' : ''}">${esc(n.name)}<small>derajat ${n.degree}</small></span>`).join('');
  const info = C.circleInfo(state.rootName);
  const acc = info.accidentals === 0 ? 'tanpa kres/mol'
    : info.accidentals > 0 ? `${info.accidentals} kres (♯)` : `${-info.accidentals} mol (♭)`;
  $('key-info').textContent =
    `Kunci ${state.rootName} mayor: ${acc} · minor relatif ${info.relativeMinor} · `
    + `dominan ${info.dominant} · subdominan ${info.subdominant}. `
    + `Analisis harmoni memakai mode ${state.mode}.`;
  renderDiatonic();
  renderCircle();
  renderPiano();
}

function renderDiatonic() {
  const list = C.diatonicChords(state.rootName, state.mode);
  $('diatonic').innerHTML = list.map((d, i) => {
    const name = C.chordName(d.rootPc, d.quality, { preferFlat: preferFlat() });
    const name7 = d.quality7
      ? C.chordName(d.rootPc, d.quality7, { preferFlat: preferFlat() }) : null;
    return `<div class="diatonic">
      <span class="roman">${esc(d.roman)}</span>
      <span class="name">${esc(name)}${name7 ? ` <span class="muted small">/ ${esc(name7)}</span>` : ''}</span>
      <span class="fn">${esc(d.fn)}</span>
      <span class="row">
        <button type="button" data-hear="${i}" aria-label="Dengar ${esc(name)}">▶</button>
        <button type="button" data-add="${i}" aria-label="Tambah ${esc(name)}">＋ triad</button>
        ${name7 ? `<button type="button" data-add7="${i}" aria-label="Tambah ${esc(name7)}">＋ 7</button>` : ''}
      </span></div>`;
  }).join('');
  $('diatonic').querySelectorAll('[data-hear]').forEach((b) => b.addEventListener('click', () => {
    const d = list[Number(b.dataset.hear)];
    playNotes(chordMidis({ rootPc: d.rootPc, quality: d.quality, bassPc: null }));
  }));
  const add = (idx, seventh) => {
    const d = list[idx];
    state.progression.push({
      rootPc: d.rootPc, quality: seventh ? d.quality7 : d.quality,
      bassPc: null, preferFlat: preferFlat(),
    });
    renderProgression();
  };
  $('diatonic').querySelectorAll('[data-add]').forEach((b) =>
    b.addEventListener('click', () => add(Number(b.dataset.add), false)));
  $('diatonic').querySelectorAll('[data-add7]').forEach((b) =>
    b.addEventListener('click', () => add(Number(b.dataset.add7), true)));
}

function polar(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}
function arcPath(cx, cy, rOuter, rInner, a0, a1) {
  const [x0, y0] = polar(cx, cy, rOuter, a0);
  const [x1, y1] = polar(cx, cy, rOuter, a1);
  const [x2, y2] = polar(cx, cy, rInner, a1);
  const [x3, y3] = polar(cx, cy, rInner, a0);
  return `M${x0},${y0} A${rOuter},${rOuter} 0 0 1 ${x1},${y1} L${x2},${y2} A${rInner},${rInner} 0 0 0 ${x3},${y3} Z`;
}
function renderCircle() {
  const cx = 130; const cy = 130;
  let svg = '';
  C.CIRCLE.forEach((name, i) => {
    const a0 = i * 30 + 1; const a1 = (i + 1) * 30 - 1; const mid = i * 30 + 15;
    const active = name === state.rootName;
    const fill = active ? '#ffb340' : (i % 2 ? '#2c2150' : '#362a63');
    const [lx, ly] = polar(cx, cy, 104, mid);
    const [mx, my] = polar(cx, cy, 70, mid);
    const minor = C.circleInfo(name).relativeMinor;
    svg += `<path d="${arcPath(cx, cy, 126, 86, a0, a1)}" fill="${fill}" data-key="${name}">
        <title>Kunci ${name} mayor</title></path>
      <text x="${lx}" y="${ly + 4}" text-anchor="middle" ${active ? 'fill="#231300"' : ''}>${name}</text>
      <path d="${arcPath(cx, cy, 84, 56, a0, a1)}" fill="${active ? '#7c5cff' : '#241b42'}" data-key="${name}">
        <title>${minor} (minor relatif ${name})</title></path>
      <text class="minor-label" x="${mx}" y="${my + 3}" text-anchor="middle">${minor}</text>`;
  });
  $('circle').innerHTML = svg;
  $('circle').querySelectorAll('[data-key]').forEach((p) =>
    p.addEventListener('click', () => {
      state.rootName = p.dataset.key;
      renderKeyControls(); renderScale(); renderProgression();
    }));
}

/* ---------------- Piano & deteksi ---------------- */
const PIANO_LOW = 60; // C4
const PIANO_HIGH = 83; // B5
function renderPiano() {
  const scalePcs = new Set(C.scaleNotes(state.rootName, state.scaleId).map((n) => n.pc));
  const whites = [];
  for (let m = PIANO_LOW; m <= PIANO_HIGH; m += 1) {
    if (![1, 3, 6, 8, 10].includes(C.mod12(m))) whites.push(m);
  }
  const whiteW = 100 / whites.length;
  let html = whites.map((m) =>
    `<button type="button" class="key-white ${state.selected.has(m) ? 'on' : ''} ${scalePcs.has(C.mod12(m)) ? 'in-scale' : ''}"
       data-midi="${m}" aria-pressed="${state.selected.has(m)}" aria-label="Nada ${C.midiName(m, preferFlat())}">
       ${C.mod12(m) === 0 ? C.midiName(m, preferFlat()) : ''}</button>`).join('');
  for (let m = PIANO_LOW; m <= PIANO_HIGH; m += 1) {
    if (![1, 3, 6, 8, 10].includes(C.mod12(m))) continue;
    const whitesBefore = whites.filter((w) => w < m).length;
    html += `<button type="button" class="key-black ${state.selected.has(m) ? 'on' : ''}"
      style="left:${whitesBefore * whiteW}%;width:${whiteW * 0.62}%"
      data-midi="${m}" aria-pressed="${state.selected.has(m)}"
      aria-label="Nada ${C.midiName(m, preferFlat())}">${C.nameForPc(m, preferFlat())}</button>`;
  }
  $('piano').innerHTML = html;
  $('piano').querySelectorAll('[data-midi]').forEach((b) =>
    b.addEventListener('click', () => {
      const midi = Number(b.dataset.midi);
      if (state.selected.has(midi)) state.selected.delete(midi);
      else { state.selected.add(midi); playNote(midi); }
      renderPiano(); renderDetection();
    }));
}

function detected() {
  const midis = [...state.selected].sort((a, b) => a - b);
  if (midis.length < 2) return { midis, candidates: [] };
  return { midis, candidates: C.detectChord(midis.map(C.mod12), C.mod12(midis[0])) };
}
const INVERSION_LABEL = ['posisi dasar', 'inversi 1', 'inversi 2', 'inversi 3', 'inversi 4'];
function renderDetection() {
  const { midis, candidates } = detected();
  $('add-detected').disabled = !candidates.length;
  if (!midis.length) {
    $('detection').innerHTML = '<span class="muted">Belum ada nada dipilih. Coba nyalakan C–E–G, lalu tambahkan A dan pindahkan bassnya.</span>';
    return;
  }
  const names = midis.map((m) => C.midiName(m, preferFlat())).join(' · ');
  if (!candidates.length) {
    $('detection').innerHTML = `<span class="muted">Nada: ${esc(names)}</span><br>`
      + 'Kombinasi ini belum membentuk akor baku yang dikenal NadaKu — coba tambah/kurangi satu nada.';
    return;
  }
  const [best, ...rest] = candidates;
  $('detection').innerHTML =
    `<span class="muted">Nada: ${esc(names)}</span><br>`
    + `<span class="big">${esc(best.name)}</span> <span class="badge good">${esc(best.label)}</span>`
    + `<span class="badge">${INVERSION_LABEL[best.inversion] || ''}</span>`
    + (rest.length ? `<br><span class="muted small">Tafsir lain: ${rest.map((r) => esc(r.name)).join(', ')}</span>` : '');
}

/* ---------------- Progresi ---------------- */
function renderProgression() {
  const chords = state.progression;
  const analysis = C.analyzeProgression(chords, keyRootPc(), state.mode);
  $('progression').innerHTML = chords.length ? analysis.rows.map((r, i) =>
    `<div class="prog-chord">
       <div class="name">${esc(r.name)}</div>
       <div class="roman">${esc(r.roman)}${r.chromatic ? ' <span title="Di luar kunci">✦</span>' : ''}</div>
       <div class="fn">${esc(r.fn)}</div>
       <div class="row">
         <button type="button" data-move="${i}:-1" aria-label="Geser kiri" ${i === 0 ? 'disabled' : ''}>←</button>
         <button type="button" data-hear-prog="${i}" aria-label="Dengar akor">▶</button>
         <button type="button" data-move="${i}:1" aria-label="Geser kanan" ${i === chords.length - 1 ? 'disabled' : ''}>→</button>
         <button type="button" data-del="${i}" aria-label="Hapus akor">✕</button>
       </div></div>`).join('')
    : '<div class="empty">Progresi masih kosong — tambah dari akor diatonik, piano, ketik manual, atau muat contoh.</div>';

  $('progression').querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', () => { chords.splice(Number(b.dataset.del), 1); renderProgression(); }));
  $('progression').querySelectorAll('[data-move]').forEach((b) =>
    b.addEventListener('click', () => {
      const [i, d] = b.dataset.move.split(':').map(Number);
      [chords[i], chords[i + d]] = [chords[i + d], chords[i]];
      renderProgression();
    }));
  $('progression').querySelectorAll('[data-hear-prog]').forEach((b) =>
    b.addEventListener('click', () => playNotes(chordMidis(chords[Number(b.dataset.hearProg)]))));

  renderAnalysis(analysis);
  renderSuggestions();
  renderVoiceLeading();
  renderStats();
}

function renderAnalysis(analysis) {
  if (!state.progression.length) { $('analysis').innerHTML = ''; return; }
  const total = state.progression.length;
  const colors = { Tonika: '#3ddc97', Subdominan: '#ffb340', Dominan: '#ff6b81' };
  const bar = Object.entries(analysis.fnCounts).map(([fn, n]) =>
    `<div style="width:${(n / total) * 100}%;background:${colors[fn]}" title="${fn}: ${n}"></div>`).join('');
  const rows = analysis.rows.map((r, i) =>
    `<tr><td>${i + 1}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.roman)}</td>
     <td>${esc(r.fn)}</td><td>${C.chordPcs(r.chord.rootPc, r.chord.quality)
       .map((pc) => C.nameForPc(pc, preferFlat())).join('–')}</td>
     <td>${r.chromatic ? '✦ kromatik (di luar kunci)' : 'diatonik'}</td></tr>`).join('');
  $('analysis').innerHTML = `
    <h3>Analisis di kunci ${esc(state.rootName)} ${state.mode}</h3>
    <div class="fn-bar" role="img" aria-label="Proporsi fungsi harmoni">${bar}</div>
    <p class="muted small">${Object.entries(analysis.fnCounts).map(([f, n]) => `${f} ${n}`).join(' · ')}
      ${analysis.chromatic ? `· ${analysis.chromatic} akor kromatik ✦` : '· semua diatonik'}
      ${analysis.cadence ? `· <b>${esc(analysis.cadence.label)}</b>` : ''}</p>
    <table><thead><tr><th>#</th><th>Akor</th><th>Angka Romawi</th><th>Fungsi</th><th>Nada</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function renderSuggestions() {
  const list = C.suggestNext(state.progression, keyRootPc(), state.mode, state.rootName);
  $('suggestions').innerHTML = `<h3>Saran akor berikutnya</h3><div class="suggest-grid">`
    + list.map((s, i) => `<button type="button" class="suggest" data-suggest="${i}">
        <b>＋ ${esc(s.name)}</b> <span class="badge">${esc(s.roman)}</span>
        <span>${esc(s.reason)}</span></button>`).join('') + '</div>';
  $('suggestions').querySelectorAll('[data-suggest]').forEach((b) =>
    b.addEventListener('click', () => {
      state.progression.push({ ...list[Number(b.dataset.suggest)].chord, preferFlat: preferFlat() });
      renderProgression();
    }));
}

function renderVoiceLeading() {
  if (state.progression.length < 2) { $('voice-leading').innerHTML = ''; return; }
  const vl = C.smoothVoiceLeading(state.progression);
  const savedPct = vl.naiveCost ? Math.round((1 - vl.totalCost / vl.naiveCost) * 100) : 0;
  $('voice-leading').innerHTML = `<h3>Voice leading halus (inversi optimal)</h3>
    <p class="muted small">Total gerak suara ${vl.totalCost} semitone vs ${vl.naiveCost} kalau semua posisi dasar
    ${savedPct > 0 ? `— hemat ${savedPct}% gerakan, terdengar lebih menyatu` : ''}.</p>
    <div class="chips">${vl.voicings.map((v, i) =>
      `<span class="chip">${esc(C.formatChord(state.progression[i]))}<small>${v.map((m) => C.midiName(m, preferFlat())).join(' ')}</small></span>`)
      .join('<span aria-hidden="true">→</span>')}</div>`;
}

/* ---------------- Koleksi ---------------- */
function renderSaved() {
  const items = C.searchSaved(state.saved, $('search').value, $('sort').value);
  $('saved-list').innerHTML = items.length ? items.map((item) => {
    const a = C.analyzeProgression(item.chords,
      C.ROOTS.find((r) => r.name === item.keyRoot).pc, item.mode);
    return `<div class="saved-item">
      <div>
        <span class="title">${esc(item.name)}</span>
        <span class="badge">${esc(item.keyRoot)} ${item.mode}</span>
        ${item.tags.map((t) => `<span class="badge">#${esc(t)}</span>`).join('')}
        <div class="chords">${esc(C.formatProgression(item.chords))}</div>
        <div class="muted small">${a.rows.map((r) => esc(r.roman)).join(' – ')}
          · ${new Date(item.createdAt).toLocaleDateString('id-ID')}</div>
      </div>
      <div class="controls">
        <button type="button" data-load="${esc(item.id)}">Muat</button>
        <button type="button" data-play-saved="${esc(item.id)}">▶</button>
        <button type="button" data-del-saved="${esc(item.id)}">Hapus</button>
      </div></div>`;
  }).join('')
    : `<div class="empty">${state.saved.length
      ? 'Tidak ada yang cocok dengan pencarianmu.'
      : 'Belum ada progresi tersimpan — buat satu di atas lalu simpan.'}</div>`;

  const byId = (id) => state.saved.find((x) => x.id === id);
  $('saved-list').querySelectorAll('[data-load]').forEach((b) =>
    b.addEventListener('click', () => {
      const item = byId(b.dataset.load);
      state.rootName = item.keyRoot; state.mode = item.mode;
      state.scaleId = item.mode;
      state.progression = item.chords.map((c) => ({ ...c }));
      renderKeyControls(); renderScale(); renderProgression();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  $('saved-list').querySelectorAll('[data-play-saved]').forEach((b) =>
    b.addEventListener('click', () =>
      playProgression(C.smoothVoiceLeading(byId(b.dataset.playSaved).chords).voicings)));
  $('saved-list').querySelectorAll('[data-del-saved]').forEach((b) =>
    b.addEventListener('click', () => {
      state.saved = state.saved.filter((x) => x.id !== b.dataset.delSaved);
      store(LS_SAVED, state.saved); renderSaved(); renderStats();
    }));
}

/* ---------------- Latihan telinga ---------------- */
function playQuiz() {
  if (!state.quiz) return;
  if (state.quiz.type === 'interval') playNotes(state.quiz.notes, 0.55, 0.8);
  else playNotes(state.quiz.notes, 0.12, 1.2);
}
function renderQuizStats() {
  const q = C.quizStats(state.quizHistory);
  if (!q.total) {
    $('quiz-stats').textContent = 'Belum ada riwayat — jawab soal pertamamu.';
    return;
  }
  const per = Object.entries(q.byType).map(([t, v]) =>
    `${t}: ${v.correct}/${v.total}`).join(' · ');
  $('quiz-stats').textContent =
    `Total ${q.total} soal · benar ${q.correct} (${Math.round(q.accuracy * 100)}%) · streak terbaik ${q.bestStreak} · ${per}`;
}
function newQuiz() {
  const type = $('quiz-type').value;
  const level = Number($('quiz-level').value);
  const rng = C.mulberry32((Math.random() * 2 ** 31) >>> 0);
  state.quiz = type === 'interval' ? C.intervalQuestion(rng, level) : C.chordQuestion(rng, level);
  state.quizAnswered = false;
  $('quiz-replay').disabled = false;
  $('quiz').innerHTML = `<p>${type === 'interval'
    ? 'Dengarkan dua nada berurutan — interval apa itu?'
    : 'Dengarkan akornya — kualitas apa itu?'}</p>
    <div class="quiz-options">${state.quiz.options.map((o) =>
      `<button type="button" data-answer="${esc(o)}">${esc(o)}</button>`).join('')}</div>
    <p id="quiz-feedback" aria-live="polite"></p>`;
  $('quiz').querySelectorAll('[data-answer]').forEach((b) =>
    b.addEventListener('click', () => answerQuiz(b)));
  playQuiz();
}
function answerQuiz(btn) {
  if (state.quizAnswered) return;
  state.quizAnswered = true;
  const correct = btn.dataset.answer === state.quiz.answer;
  state.quizHistory.push({ type: state.quiz.type, correct, at: Date.now() });
  store(LS_QUIZ, state.quizHistory);
  $('quiz').querySelectorAll('[data-answer]').forEach((b) => {
    if (b.dataset.answer === state.quiz.answer) b.classList.add('correct');
    else if (b === btn) b.classList.add('wrong');
    b.disabled = true;
  });
  $('quiz-feedback').textContent = correct
    ? '✅ Benar! Tekan “Soal baru” untuk lanjut.'
    : `❌ Belum tepat — jawabannya ${state.quiz.answer}. Putar ulang untuk menghafal bunyinya.`;
  renderQuizStats(); renderStats();
}

/* ---------------- Wiring ---------------- */
function init() {
  // Data contoh pertama kali: dua progresi supaya koleksi tidak kosong.
  if (!state.saved.length && !localStorage.getItem(LS_SAVED)) {
    const mk = (id, name, tags, keyRoot, mode, sampleId) => ({
      id, name, tags, keyRoot, mode, createdAt: Date.now(),
      chords: C.sampleProgression(sampleId, keyRoot).chords,
    });
    state.saved = [
      mk('contoh-pop', 'Pop ceria (contoh)', ['pop', 'contoh'], 'C', 'mayor', 'pop'),
      mk('contoh-jazz', 'Jazz ii–V–I (contoh)', ['jazz', 'contoh'], 'Bb', 'mayor', 'jazz'),
    ];
    store(LS_SAVED, state.saved);
  }
  state.progression = C.sampleProgression('pop', 'C').chords;

  renderKeyControls(); renderScale(); renderDetection();
  renderProgression(); renderSaved(); renderQuizStats(); renderStats();

  $('key-root').addEventListener('change', (e) => {
    state.rootName = e.target.value; renderScale(); renderProgression();
  });
  $('key-scale').addEventListener('change', (e) => {
    state.scaleId = e.target.value;
    if (state.scaleId === 'mayor' || state.scaleId === 'minor') state.mode = state.scaleId;
    renderScale(); renderProgression();
  });
  $('play-scale').addEventListener('click', () => {
    const notes = C.scaleNotes(state.rootName, state.scaleId);
    const base = 60 + C.mod12(keyRootPc() - 60);
    const midis = notes.map((n) => base + n.step);
    playNotes([...midis, base + 12], 0.32, 0.7);
  });
  $('clear-notes').addEventListener('click', () => {
    state.selected.clear(); renderPiano(); renderDetection();
  });
  $('play-notes').addEventListener('click', () =>
    playNotes([...state.selected].sort((a, b) => a - b)));
  $('add-detected').addEventListener('click', () => {
    const { midis, candidates } = detected();
    if (!candidates.length) return;
    const best = candidates[0];
    state.progression.push({
      rootPc: best.rootPc, quality: best.quality,
      bassPc: best.inversion ? C.mod12(midis[0]) : null, preferFlat: preferFlat(),
    });
    renderProgression();
  });
  $('load-sample').addEventListener('click', () => {
    const s = C.sampleProgression($('sample-prog').value, state.rootName);
    state.mode = s.mode; state.scaleId = s.mode;
    state.progression = s.chords;
    renderKeyControls(); renderScale(); renderProgression();
  });
  $('add-chord-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const parsed = C.parseChordSymbol($('chord-input').value);
    if (!parsed) {
      $('prog-error').textContent = `Simbol “${$('chord-input').value}” tidak dikenal. Contoh: Am7, F#dim, Bb, G/B.`;
      return;
    }
    $('prog-error').textContent = '';
    $('chord-input').value = '';
    state.progression.push(parsed);
    renderProgression();
  });
  $('parse-prog').addEventListener('click', () => {
    const { chords, errors } = C.parseProgressionText($('prog-input').value);
    if (errors.length) {
      $('prog-error').textContent = `Tidak dikenal: ${errors.join(', ')} — progresi tidak diubah.`;
      return;
    }
    if (!chords.length) { $('prog-error').textContent = 'Isi dulu progresinya, mis. C Am F G.'; return; }
    $('prog-error').textContent = '';
    state.progression = chords;
    renderProgression();
  });
  $('play-prog').addEventListener('click', () =>
    playProgression(state.progression.map((c) => chordMidis(c))));
  $('play-smooth').addEventListener('click', () =>
    playProgression(C.smoothVoiceLeading(state.progression).voicings));
  const transpose = (n) => {
    state.progression = C.transposeChords(state.progression, n);
    renderProgression();
  };
  $('transpose-up').addEventListener('click', () => transpose(1));
  $('transpose-down').addEventListener('click', () => transpose(-1));
  $('clear-prog').addEventListener('click', () => { state.progression = []; renderProgression(); });
  $('copy-prog').addEventListener('click', async () => {
    const text = C.formatProgression(state.progression);
    try { await navigator.clipboard.writeText(text); $('prog-error').textContent = `Tersalin: ${text}`; }
    catch { $('prog-error').textContent = `Salin manual: ${text}`; }
  });
  $('save-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.progression.length) {
      $('prog-error').textContent = 'Progresi kosong — tambahkan akor dulu sebelum menyimpan.';
      return;
    }
    state.saved.unshift({
      id: `p-${Date.now()}`, name: $('save-name').value.trim(),
      tags: $('save-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      keyRoot: state.rootName, mode: state.mode,
      chords: state.progression.map((c) => ({ ...c })), createdAt: Date.now(),
    });
    store(LS_SAVED, state.saved);
    $('save-name').value = ''; $('save-tags').value = '';
    renderSaved(); renderStats();
  });
  $('search').addEventListener('input', renderSaved);
  $('sort').addEventListener('change', renderSaved);
  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.saved, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'nadaku-progresi.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const result = C.validateSaved(JSON.parse(await file.text()));
      if (!result.ok) { $('prog-error').textContent = `Impor gagal: ${result.error}`; return; }
      const ids = new Set(state.saved.map((x) => x.id));
      state.saved = [...result.items.filter((x) => !ids.has(x.id)), ...state.saved];
      store(LS_SAVED, state.saved);
      renderSaved(); renderStats();
      $('prog-error').textContent = `Impor berhasil: ${result.items.length} progresi.`;
    } catch { $('prog-error').textContent = 'Impor gagal: file bukan JSON yang valid.'; }
    e.target.value = '';
  });
  $('quiz-start').addEventListener('click', newQuiz);
  $('quiz-replay').addEventListener('click', playQuiz);
}

document.addEventListener('DOMContentLoaded', init);
