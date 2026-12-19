'use strict';
/* QueryLab — UI utama. State (database, riwayat, query tersimpan) disimpan di
   localStorage. Fitur grafik & tantangan dimuat terpisah (chart.js, challenges.js)
   lewat hook window.QueryLabExtras. */
(function () {
  const Engine = window.QueryLabEngine;
  const Data = window.QueryLabData;
  const Util = window.QueryLabUtil;
  const LS = { db: 'querylab.db.v1', history: 'querylab.history.v1', saved: 'querylab.saved.v1' };

  const $ = (id) => document.getElementById(id);
  const editor = $('editor');

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* penuh: abaikan */ }
  }

  let db = load(LS.db, null);
  if (!db || !db.tables || typeof db.tables !== 'object') db = Data.sampleDb();
  let history = load(LS.history, []);
  let saved = load(LS.saved, []);
  let lastResult = null;
  let sortState = { column: null, dir: 1 };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  /* ---------- Skema ---------- */
  function renderSchema() {
    const names = Object.keys(db.tables);
    $('schema').innerHTML = names.length ? names.map((name) => {
      const t = db.tables[name];
      const cols = t.columns.map((c) =>
        '<button type="button" class="schema-col" data-insert="' + esc(name + '.' + c.name) + '" title="Sisipkan ' + esc(name + '.' + c.name) + '">' +
        '<span>' + esc(c.name) + '</span><span class="type">' + esc(c.type) + '</span></button>').join('');
      return '<div class="schema-table">' +
        '<button type="button" class="schema-head" data-preview="' + esc(name) + '" title="Pratinjau isi tabel">' +
        '<span>▦ ' + esc(name) + '</span><span class="rows">' + t.rows.length + ' baris</span></button>' +
        '<div class="schema-cols">' + cols + '</div></div>';
    }).join('') : '<p class="empty">Tidak ada tabel. Buat dengan CREATE TABLE atau impor CSV.</p>';

    $('schema').querySelectorAll('[data-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.value = 'SELECT * FROM ' + btn.dataset.preview + ';';
        syncLineNumbers();
        runQuery();
      });
    });
    $('schema').querySelectorAll('[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => insertAtCursor(btn.dataset.insert));
    });
  }

  function insertAtCursor(text) {
    const start = editor.selectionStart || editor.value.length;
    const before = editor.value.slice(0, start);
    const sep = before && !/[\s(,]$/.test(before) ? ' ' : '';
    editor.value = before + sep + text + editor.value.slice(editor.selectionEnd || start);
    editor.focus();
    const pos = start + sep.length + text.length;
    editor.setSelectionRange(pos, pos);
    syncLineNumbers();
  }

  /* ---------- Contoh ---------- */
  function renderExamples() {
    $('examples').innerHTML = Data.EXAMPLES.map((ex, i) =>
      '<div class="example"><div class="title">' + esc(ex.title) + '</div>' +
      '<div class="desc">' + esc(ex.desc) + '</div>' +
      '<button type="button" class="btn btn-ghost btn-small" data-example="' + i + '">Muat ke editor</button></div>'
    ).join('');
    $('examples').querySelectorAll('[data-example]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.value = Data.EXAMPLES[Number(btn.dataset.example)].sql;
        syncLineNumbers();
        editor.focus();
        setStatus('', '');
      });
    });
  }

  /* ---------- Status & hasil ---------- */
  function setStatus(kind, html) {
    const el = $('status');
    el.className = 'status' + (kind ? ' show ' + kind : '');
    el.innerHTML = html;
  }

  function renderResults() {
    const box = $('results');
    if (!lastResult || lastResult.kind !== 'select') {
      box.innerHTML = '<p class="empty">' +
        (lastResult ? esc(lastResult.message) + '. Jalankan SELECT untuk melihat isi tabel.' : 'Belum ada hasil.') + '</p>';
      $('export-csv').disabled = true;
      $('export-json').disabled = true;
      $('result-meta').textContent = '';
      $('plan-box').hidden = !lastResult;
      if (lastResult) $('plan').innerHTML = lastResult.plan.map((p) => '<li>' + esc(p) + '</li>').join('');
      if (window.QueryLabExtras && window.QueryLabExtras.onResult) window.QueryLabExtras.onResult(null);
      return;
    }
    const { columns, rows } = lastResult;
    $('result-meta').textContent = rows.length + ' baris × ' + columns.length + ' kolom' +
      (lastResult.ms != null ? ' · ' + lastResult.ms.toFixed(1) + ' ms' : '') +
      ' · klik judul kolom untuk mengurutkan';
    $('export-csv').disabled = rows.length === 0;
    $('export-json').disabled = rows.length === 0;
    if (!rows.length) {
      box.innerHTML = '<p class="empty">Query berhasil, tapi hasilnya 0 baris. Coba longgarkan WHERE-nya.</p>';
    } else {
      const head = columns.map((c) => {
        const arrow = sortState.column === c ? ' <span class="arrow">' + (sortState.dir === 1 ? '▲' : '▼') + '</span>' : '';
        return '<th data-sort="' + esc(c) + '" title="Urutkan menurut ' + esc(c) + '">' + esc(c) + arrow + '</th>';
      }).join('');
      const body = rows.map((r) => '<tr>' + columns.map((c) => {
        const v = r[c];
        if (v === null || v === undefined) return '<td class="null">NULL</td>';
        const cls = typeof v === 'number' ? ' class="num"' : '';
        return '<td' + cls + ' title="' + esc(Util.formatValue(v)) + '">' + esc(Util.formatValue(v)) + '</td>';
      }).join('') + '</tr>').join('');
      box.innerHTML = '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
      box.querySelectorAll('[data-sort]').forEach((th) => {
        th.addEventListener('click', () => sortBy(th.dataset.sort));
      });
    }
    $('plan-box').hidden = false;
    $('plan').innerHTML = lastResult.plan.map((p) => '<li>' + esc(p) + '</li>').join('');
    if (window.QueryLabExtras && window.QueryLabExtras.onResult) window.QueryLabExtras.onResult(lastResult);
  }

  function sortBy(column) {
    if (!lastResult) return;
    if (sortState.column === column) sortState.dir = -sortState.dir;
    else sortState = { column, dir: 1 };
    lastResult.rows.sort((a, b) => sortState.dir * Engine.compareForSort(a[column], b[column]));
    renderResults();
  }

  /* ---------- Jalankan query ---------- */
  function runQuery(silent) {
    const sql = editor.value.trim();
    if (!sql) { setStatus('err', 'Editor masih kosong — tulis query dulu, atau muat contoh di kiri.'); return; }
    const t0 = performance.now();
    try {
      const result = Engine.execute(db, sql);
      result.ms = performance.now() - t0;
      lastResult = result;
      sortState = { column: null, dir: 1 };
      if (result.kind !== 'select') { store(LS.db, db); renderSchema(); }
      setStatus('ok', '✅ <b>' + esc(result.message) + '</b> (' + result.ms.toFixed(1) + ' ms)');
      if (!silent) pushHistory(sql, true, result.message);
    } catch (err) {
      lastResult = null;
      let html = '❌ <b>' + esc(err.message) + '</b>';
      if (err.pos != null && err.pos >= 0) {
        const upto = sql.slice(0, err.pos);
        const line = upto.split('\n').length;
        const col = err.pos - upto.lastIndexOf('\n');
        html += '<pre>' + esc(sql.split('\n')[line - 1] || '') + '\n' +
          ' '.repeat(Math.max(0, col - 1)) + '<span class="caret">▲ di sini (baris ' + line + ', kolom ' + col + ')</span></pre>';
      }
      setStatus('err', html);
      if (!silent) pushHistory(sql, false, err.message);
    }
    renderResults();
  }

  function pushHistory(sql, ok, note) {
    history.unshift({ sql, ok, note, at: new Date().toISOString() });
    history = history.slice(0, 30);
    store(LS.history, history);
    renderHistory();
  }

  function renderHistory() {
    $('history').innerHTML = history.length ? history.map((h, i) =>
      '<div class="query-item' + (h.ok ? '' : ' failed') + '">' +
      '<div class="q-meta">' + (h.ok ? '✅' : '❌') + ' ' + esc(new Date(h.at).toLocaleTimeString('id-ID')) +
      ' · ' + esc(h.note || '') + '</div>' +
      '<pre>' + esc(h.sql) + '</pre>' +
      '<div class="q-actions"><button type="button" class="btn btn-ghost btn-small" data-hist="' + i + '">Muat lagi</button></div></div>'
    ).join('') : '<p class="empty">Query yang kamu jalankan akan muncul di sini.</p>';
    $('history').querySelectorAll('[data-hist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.value = history[Number(btn.dataset.hist)].sql;
        syncLineNumbers();
        editor.focus();
      });
    });
  }

  /* ---------- Query tersimpan ---------- */
  function renderSaved() {
    $('saved').innerHTML = saved.length ? saved.map((s, i) =>
      '<div class="query-item"><div class="q-name">' + esc(s.name) + '</div>' +
      '<pre>' + esc(s.sql) + '</pre>' +
      '<div class="q-actions">' +
      '<button type="button" class="btn btn-ghost btn-small" data-load-saved="' + i + '">Muat</button>' +
      '<button type="button" class="btn btn-ghost btn-small" data-run-saved="' + i + '">Muat &amp; jalankan</button>' +
      '<button type="button" class="btn btn-ghost btn-small" data-del-saved="' + i + '">Hapus</button>' +
      '</div></div>'
    ).join('') : '<p class="empty">Belum ada. Tulis query lalu tekan “Simpan query”.</p>';
    const bind = (attr, fn) => $('saved').querySelectorAll('[' + attr + ']').forEach((b) =>
      b.addEventListener('click', () => fn(Number(b.getAttribute(attr)))));
    bind('data-load-saved', (i) => { editor.value = saved[i].sql; syncLineNumbers(); editor.focus(); });
    bind('data-run-saved', (i) => { editor.value = saved[i].sql; syncLineNumbers(); runQuery(); });
    bind('data-del-saved', (i) => { saved.splice(i, 1); store(LS.saved, saved); renderSaved(); });
  }

  /* ---------- Unduh / impor ---------- */
  function download(filename, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  $('export-csv').addEventListener('click', () => {
    if (lastResult) download('hasil-query.csv', Util.toCsv(lastResult.columns, lastResult.rows), 'text/csv');
  });
  $('export-json').addEventListener('click', () => {
    if (lastResult) download('hasil-query.json', JSON.stringify(lastResult.rows, null, 2), 'application/json');
  });
  $('export-db').addEventListener('click', () => {
    download('querylab-database.json', JSON.stringify(db, null, 2), 'application/json');
    setStatus('ok', '✅ Database diekspor sebagai JSON (' + Object.keys(db.tables).length + ' tabel).');
  });

  $('import-csv').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    file.text().then((text) => {
      try {
        const table = Util.tableFromCsv(text);
        let name = file.name.replace(/\.csv$/i, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'tabel_impor';
        if (/^[0-9]/.test(name)) name = 't_' + name;
        let candidate = name; let k = 2;
        while (Object.keys(db.tables).some((t) => t.toLowerCase() === candidate.toLowerCase())) {
          candidate = name + '_' + (k++);
        }
        db.tables[candidate] = table;
        store(LS.db, db);
        renderSchema();
        editor.value = 'SELECT * FROM ' + candidate + ' LIMIT 20;';
        syncLineNumbers();
        runQuery();
        setStatus('ok', '✅ CSV diimpor jadi tabel <b>' + esc(candidate) + '</b> (' + table.rows.length +
          ' baris, kolom: ' + table.columns.map((c) => esc(c.name) + ' ' + c.type).join(', ') + ').');
      } catch (err) {
        setStatus('err', '❌ Gagal impor CSV: ' + esc(err.message));
      }
    });
  });

  $('reset-db').addEventListener('click', () => {
    if (!confirm('Kembalikan database ke data contoh kampus? Tabel impor & perubahanmu akan hilang.')) return;
    db = Data.sampleDb();
    store(LS.db, db);
    renderSchema();
    lastResult = null;
    renderResults();
    setStatus('ok', '↺ Database dikembalikan ke data contoh (dosen, mata_kuliah, mahasiswa, nilai).');
  });

  /* ---------- Editor ---------- */
  function syncLineNumbers() {
    const lines = editor.value.split('\n').length;
    $('line-numbers').textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    $('line-numbers').scrollTop = editor.scrollTop;
  }
  editor.addEventListener('input', syncLineNumbers);
  editor.addEventListener('scroll', () => { $('line-numbers').scrollTop = editor.scrollTop; });
  editor.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); runQuery(); }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      insertAtCursor('  ');
    }
  });

  $('run').addEventListener('click', () => runQuery());
  $('clear-editor').addEventListener('click', () => { editor.value = ''; syncLineNumbers(); editor.focus(); });
  $('save-query').addEventListener('click', () => {
    const sql = editor.value.trim();
    if (!sql) { setStatus('err', 'Tidak ada query untuk disimpan — editor kosong.'); return; }
    const name = prompt('Nama query tersimpan:', sql.split('\n')[0].slice(0, 48));
    if (name === null) return;
    saved.unshift({ name: name.trim() || 'Query tanpa nama', sql });
    store(LS.saved, saved);
    renderSaved();
    setStatus('ok', '💾 Query disimpan sebagai <b>' + esc(saved[0].name) + '</b>.');
  });
  $('clear-history').addEventListener('click', () => {
    history = [];
    store(LS.history, history);
    renderHistory();
  });

  /* ---------- Mulai ---------- */
  renderSchema();
  renderExamples();
  renderHistory();
  renderSaved();
  editor.value = Data.EXAMPLES[3].sql; // GROUP BY + HAVING: langsung terlihat menarik
  syncLineNumbers();
  runQuery(true);

  // Diekspos untuk chart.js & challenges.js
  window.QueryLabApp = {
    getDb: () => db,
    getEditorSql: () => editor.value,
    setEditorSql: (sql) => { editor.value = sql; syncLineNumbers(); },
    runQuery,
    esc,
  };
})();
