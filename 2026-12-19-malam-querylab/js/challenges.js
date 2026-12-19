'use strict';
/* QueryLab — tantangan SQL berpenilaian otomatis.
   Jawaban user dijalankan pada salinan database contoh yang BERSIH (bukan
   database user yang mungkin sudah diubah), lalu himpunan barisnya dibandingkan
   dengan query referensi: urutan baris & nama alias bebas, urutan kolom penting,
   angka dibulatkan 2 desimal. Progres "selesai" disimpan di localStorage. */
(function () {
  const Engine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js') : window.QueryLabEngine;
  const Data = (typeof module !== 'undefined' && module.exports)
    ? require('./data.js') : window.QueryLabData;
  const LS_KEY = 'querylab.challenges.v1';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function normalize(result) {
    return result.rows.map((r) => result.columns.map((c) => {
      const v = r[c];
      if (typeof v === 'number') return Math.round(v * 100) / 100;
      return v === undefined ? null : v;
    }).map((v) => JSON.stringify(v)).join('|')).sort();
  }

  /* Murni & bisa diuji: kembalikan {ok, message}. */
  function checkAnswer(challenge, sql) {
    let mine;
    try {
      mine = Engine.execute(Data.sampleDb(), sql);
    } catch (err) {
      return { ok: false, message: 'Query-mu error: ' + err.message };
    }
    if (mine.kind !== 'select') {
      return { ok: false, message: 'Tantangan ini butuh query SELECT, bukan ' + mine.kind.toUpperCase() + '.' };
    }
    const expected = Engine.execute(Data.sampleDb(), challenge.reference);
    if (mine.columns.length !== expected.columns.length) {
      return {
        ok: false,
        message: 'Jumlah kolom belum pas: jawabanmu ' + mine.columns.length +
          ' kolom, yang diminta ' + expected.columns.length + ' kolom. Baca lagi soalnya.',
      };
    }
    const a = normalize(mine);
    const b = normalize(expected);
    if (a.length !== b.length) {
      return {
        ok: false,
        message: 'Jumlah baris belum pas: jawabanmu ' + a.length + ' baris, seharusnya ' +
          b.length + ' baris. Periksa kondisi WHERE/HAVING-mu.',
      };
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return {
          ok: false,
          message: 'Barisnya belum cocok. Contoh baris yang diharapkan ada tapi tidak ketemu di jawabanmu: ' +
            b[i].split('|').join(', ') + '.',
        };
      }
    }
    return { ok: true, message: 'Benar! 🎉 Hasil query-mu sama persis dengan jawaban referensi (' + b.length + ' baris).' };
  }

  function loadSolved() {
    try { return JSON.parse(window.localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; }
  }

  function init() {
    const card = document.getElementById('challenges-card');
    const box = document.getElementById('challenges');
    if (!card || !box || !window.QueryLabApp) return;
    const solved = loadSolved();
    card.hidden = false;
    box.innerHTML = Data.CHALLENGES.map((c) =>
      '<div class="challenge' + (solved[c.id] ? ' solved' : '') + '" id="challenge-' + c.id + '">' +
      '<div class="title">' + (solved[c.id] ? '✅ ' : '') + esc(c.title) +
      '<span class="level">' + esc(c.level) + '</span></div>' +
      '<div class="task">' + esc(c.task) + '</div>' +
      '<button type="button" class="btn btn-primary btn-small check-btn" data-check="' + c.id + '">Periksa jawaban di editor</button> ' +
      '<button type="button" class="btn btn-ghost btn-small" data-hint="' + c.id + '">Petunjuk</button>' +
      '<div class="hint-text" id="hint-' + c.id + '">💡 ' + esc(c.hint) + '</div>' +
      '<div class="verdict" id="verdict-' + c.id + '" role="status"></div></div>'
    ).join('') +
    '<p class="hint" id="challenge-progress"></p>';

    function renderProgress() {
      const done = Data.CHALLENGES.filter((c) => solved[c.id]).length;
      document.getElementById('challenge-progress').textContent =
        'Progres: ' + done + ' dari ' + Data.CHALLENGES.length + ' tantangan selesai.' +
        (done === Data.CHALLENGES.length ? ' Semua beres — kamu siap lanjut ke SQL sungguhan! 🏆' : '');
    }
    renderProgress();

    box.querySelectorAll('[data-hint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('hint-' + btn.dataset.hint).classList.toggle('show');
      });
    });
    box.querySelectorAll('[data-check]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const challenge = Data.CHALLENGES.find((c) => c.id === btn.dataset.check);
        const sql = window.QueryLabApp.getEditorSql().trim();
        const verdict = document.getElementById('verdict-' + challenge.id);
        if (!sql) {
          verdict.className = 'verdict no';
          verdict.textContent = 'Editor masih kosong — tulis dulu query jawabanmu.';
          return;
        }
        const res = checkAnswer(challenge, sql);
        verdict.className = 'verdict ' + (res.ok ? 'ok' : 'no');
        verdict.textContent = (res.ok ? '✅ ' : '❌ ') + res.message;
        if (res.ok && !solved[challenge.id]) {
          solved[challenge.id] = true;
          try { window.localStorage.setItem(LS_KEY, JSON.stringify(solved)); } catch (e) { /* abaikan */ }
          document.getElementById('challenge-' + challenge.id).classList.add('solved');
          renderProgress();
        }
      });
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { checkAnswer, normalize };
  }
  if (typeof document !== 'undefined') init();
})();
