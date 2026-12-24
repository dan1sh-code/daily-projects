/* SitasiKu — lapisan UI: CRUD, cari/filter, dashboard canvas, duplikat,
   daftar pustaka, impor/ekspor, localStorage. Logika murni ada di core.js. */
(function () {
  'use strict';
  const C = window.SitasiCore;
  const LS_KEY = 'sitasiku-entries-v1';
  const COLORS = ['#f0a832', '#4cc2ff', '#3ddc97', '#ff6b7a', '#b18cff', '#ffd479', '#5ee0d2', '#ff9f6e', '#9aa7c4'];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  let entries = load();
  let style = 'apa';

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw).map(C.normalizeEntry);
    } catch (e) { /* localStorage tidak tersedia */ }
    return C.sampleData();
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(entries)); } catch (e) { /* abaikan */ }
  }

  function currentFilter() {
    return {
      query: $('search').value,
      type: $('filter-type').value,
      tag: $('filter-tag').value || null,
      sort: $('sort').value,
      minScore: $('only-incomplete').checked ? null : null,
    };
  }
  function visible() {
    let list = C.searchEntries(entries, currentFilter());
    if ($('only-incomplete').checked) {
      list = list.filter((e) => C.completeness(e).score < 100);
    }
    return list;
  }

  function renderStats() {
    const s = C.stats(entries);
    const cards = [
      [s.total, 'total referensi'],
      [s.avgScore + '%', 'rata-rata kelengkapan'],
      [s.complete, 'entri lengkap 100%'],
      [s.doiCoverage + '%', 'punya DOI'],
      [s.recentShare + '%', 'terbit 5 tahun terakhir'],
      [s.medianYear || '—', 'tahun median'],
      [s.duplicatePairs, 'pasangan duplikat'],
    ];
    $('stats').innerHTML = cards.map(([v, l]) =>
      '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>').join('');
    drawYearChart(s.byYear);
    drawTypeChart(s.byType);
    const mini = (title, rows) => '<p class="mini-title">' + title + '</p><ul class="mini-list">' +
      (rows.length ? rows.map((r) => '<li><span>' + esc(r.name) + '</span><b>' + r.count + '</b></li>').join('')
        : '<li><span>—</span></li>') + '</ul>';
    $('top-lists').innerHTML = mini('Penulis', s.topAuthors.slice(0, 5)) +
      mini('Venue / penerbit', s.topVenues.slice(0, 5));
  }

  function setupCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 320, h = 180;
    cv.width = w * dpr; cv.height = h * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    return { ctx, w, h };
  }
  function drawYearChart(byYear) {
    const { ctx, w, h } = setupCanvas($('chart-year'));
    ctx.clearRect(0, 0, w, h);
    if (!byYear.length) { ctx.fillStyle = '#9aa7c4'; ctx.fillText('Belum ada data tahun.', 8, 24); return; }
    const max = Math.max.apply(null, byYear.map((d) => d.count));
    const pad = 26, bw = Math.max(10, (w - pad * 2) / byYear.length - 6);
    byYear.forEach((d, i) => {
      const bh = (h - 48) * d.count / max;
      const x = pad + i * ((w - pad * 2) / byYear.length);
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fillRect(x, h - 30 - bh, bw, bh);
      ctx.fillStyle = '#e8ecf6'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(d.count), x + bw / 2, h - 36 - bh);
      ctx.fillStyle = '#9aa7c4';
      ctx.fillText(String(d.name), x + bw / 2, h - 12);
    });
  }
  function drawTypeChart(byType) {
    const { ctx, w, h } = setupCanvas($('chart-type'));
    ctx.clearRect(0, 0, w, h);
    const total = byType.reduce((s, d) => s + d.count, 0);
    if (!total) { $('type-legend').innerHTML = ''; return; }
    let angle = -Math.PI / 2;
    const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 8;
    byType.forEach((d, i) => {
      const sweep = d.count / total * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, angle, angle + sweep); ctx.closePath();
      ctx.fillStyle = COLORS[i % COLORS.length]; ctx.fill();
      angle += sweep;
    });
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = '#171e2e'; ctx.fill();
    ctx.fillStyle = '#e8ecf6'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(total), cx, cy + 7);
    $('type-legend').innerHTML = byType.map((d, i) =>
      '<li><i style="background:' + COLORS[i % COLORS.length] + '"></i>' +
      esc(C.TYPE_LABEL[d.name] || d.name) + ' (' + d.count + ')</li>').join('');
  }

  function renderDuplicates() {
    const pairs = C.findDuplicates(entries);
    $('dup-panel').hidden = !pairs.length;
    $('dup-count').textContent = pairs.length + ' pasangan';
    const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
    $('dup-list').innerHTML = pairs.map((p, i) => {
      const a = byId[p.aId], b = byId[p.bId];
      return '<div class="dup"><div><strong>' + esc(p.reason) + '</strong> · kemiripan ' +
        Math.round(p.score * 100) + '%<br>1) ' + esc(a.title) + ' (' + esc(a.year || '?') + ')' +
        '<br>2) ' + esc(b.title) + ' (' + esc(b.year || '?') + ')</div>' +
        '<div class="row"><button class="btn small primary" data-merge="' + i + '" type="button">Gabungkan</button>' +
        '<button class="btn small danger" data-del-dup="' + esc(b.id) + '" type="button">Hapus no. 2</button></div></div>';
    }).join('');
    $('dup-list').querySelectorAll('[data-merge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = pairs[Number(btn.dataset.merge)];
        const a = byId[p.aId], b = byId[p.bId];
        entries = entries.filter((e) => e.id !== b.id)
          .map((e) => (e.id === a.id ? C.mergeEntries(a, b) : e));
        save(); renderAll();
      });
    });
    $('dup-list').querySelectorAll('[data-del-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        entries = entries.filter((e) => e.id !== btn.dataset.delDup);
        save(); renderAll();
      });
    });
  }

  function renderList() {
    const list = visible();
    $('result-count').textContent = 'Menampilkan ' + list.length + ' dari ' + entries.length + ' referensi.';
    $('empty').hidden = list.length > 0;
    $('entry-list').innerHTML = list.map((e, i) => {
      const comp = C.completeness(e);
      const cls = comp.score === 100 ? '' : comp.score >= 70 ? 'mid' : 'low';
      return '<article class="entry"><div class="entry-head"><h3>' + esc(e.title || '(tanpa judul)') +
        '</h3><div class="score"><span>' + comp.score + '% lengkap</span>' +
        '<span class="meter"><i class="' + cls + '" style="width:' + comp.score + '%"></i></span></div></div>' +
        '<p class="meta">' + esc(e.authors.join(', ') || 'Penulis belum diisi') +
        (e.venue ? ' · ' + esc(e.venue) : '') + (e.publisher ? ' · ' + esc(e.publisher) : '') + '</p>' +
        '<div class="chips"><span class="chip type">' + esc(C.TYPE_LABEL[e.type]) + '</span>' +
        '<span class="chip">' + esc(e.year || 'tahun ?') + '</span>' +
        (e.key ? '<span class="chip">\\cite{' + esc(e.key) + '}</span>' : '') +
        (e.doi ? '<span class="chip">doi:' + esc(e.doi) + '</span>' : '') +
        e.tags.map((t) => '<span class="chip tag" data-tag="' + esc(t) + '">#' + esc(t) + '</span>').join('') +
        '</div>' +
        (comp.missing.length ? '<p class="meta">Kurang: ' + esc(comp.missing.join(', ')) + '</p>' : '') +
        '<div class="cite">' + esc(C.formatCitation(e, style, i + 1)) + '</div>' +
        '<div class="entry-actions">' +
        '<button class="btn small" data-copy="' + esc(e.id) + '" type="button">Salin sitasi</button>' +
        '<button class="btn small" data-intext="' + esc(e.id) + '" type="button">Salin sitasi dalam teks ' +
        esc(C.inTextCitation(e, style, i + 1)) + '</button>' +
        '<button class="btn small" data-edit="' + esc(e.id) + '" type="button">Edit</button>' +
        '<button class="btn small danger" data-delete="' + esc(e.id) + '" type="button">Hapus</button>' +
        '</div></article>';
    }).join('');

    const on = (attr, fn) => $('entry-list').querySelectorAll('[' + attr + ']')
      .forEach((el) => el.addEventListener('click', () => fn(el)));
    on('data-copy', (el) => {
      const e = entries.find((x) => x.id === el.dataset.copy);
      copyText(C.formatCitation(e, style, list.indexOf(e) + 1), el);
    });
    on('data-intext', (el) => {
      const e = entries.find((x) => x.id === el.dataset.intext);
      copyText(C.inTextCitation(e, style, list.indexOf(e) + 1), el);
    });
    on('data-edit', (el) => openEditor(entries.find((x) => x.id === el.dataset.edit)));
    on('data-delete', (el) => {
      const e = entries.find((x) => x.id === el.dataset.delete);
      if (confirm('Hapus referensi "' + e.title + '"?')) {
        entries = entries.filter((x) => x.id !== e.id); save(); renderAll();
      }
    });
    on('data-tag', (el) => { $('filter-tag').value = el.dataset.tag; renderList(); });
  }

  function renderBibliography() {
    $('bibliography').textContent = entries.length
      ? C.bibliography(entries, style)
      : '(daftar pustaka kosong)';
  }
  function renderCoauthor() {
    const g = C.coauthorGraph(entries);
    $('coauthor').innerHTML = '<p class="mini-title">Kolaborasi penulis terkuat</p>' +
      (g.edges.length
        ? '<ul class="mini-list">' + g.edges.slice(0, 6).map((e) =>
          '<li><span>' + esc(e.a) + ' × ' + esc(e.b) + '</span><b>' + e.weight + ' karya</b></li>').join('') + '</ul>'
        : '<p class="hint">Belum ada karya berpenulis ganda.</p>');
  }
  function renderTagFilter() {
    const tags = C.stats(entries).topTags.map((t) => t.name);
    const current = $('filter-tag').value;
    $('filter-tag').innerHTML = '<option value="">Semua tag</option>' +
      tags.map((t) => '<option' + (t === current ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  }
  function renderAll() {
    renderStats(); renderDuplicates(); renderTagFilter();
    renderList(); renderBibliography(); renderCoauthor();
  }

  function copyText(text, btn) {
    const done = () => {
      if (btn) { const old = btn.textContent; btn.textContent = 'Tersalin ✓';
        setTimeout(() => { btn.textContent = old; }, 1400); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* abaikan */ }
    ta.remove(); done();
  }
  function download(name, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 800);
  }

  /* ---------- Editor ---------- */
  function openEditor(entry) {
    const e = entry || C.normalizeEntry({});
    $('editor-title').textContent = entry ? 'Edit referensi' : 'Referensi baru';
    $('f-id').value = entry ? e.id : '';
    $('f-title').value = e.title;
    $('f-authors').value = e.authors.join('; ');
    $('f-type').value = e.type;
    $('f-year').value = e.year || '';
    $('f-venue').value = e.venue;
    $('f-publisher').value = e.publisher;
    $('f-key').value = e.key;
    $('f-volume').value = e.volume;
    $('f-number').value = e.number;
    $('f-pages').value = e.pages;
    $('f-doi').value = e.doi;
    $('f-url').value = e.url;
    $('f-tags').value = e.tags.join(', ');
    $('form-error').textContent = '';
    $('editor').showModal();
  }
  $('editor-form').addEventListener('submit', (ev) => {
    if (ev.submitter && ev.submitter.value === 'cancel') return;
    ev.preventDefault();
    const entry = C.normalizeEntry({
      id: $('f-id').value || undefined,
      title: $('f-title').value,
      authors: $('f-authors').value.split(';').map((s) => s.trim()).filter(Boolean),
      type: $('f-type').value,
      year: $('f-year').value,
      venue: $('f-venue').value,
      publisher: $('f-publisher').value,
      key: $('f-key').value,
      volume: $('f-volume').value,
      number: $('f-number').value,
      pages: $('f-pages').value,
      doi: $('f-doi').value,
      url: $('f-url').value,
      tags: $('f-tags').value,
    });
    const problems = C.validateEntry(entry);
    if (problems.length) { $('form-error').textContent = problems.join(' '); return; }
    if (!entry.key) entry.key = C.generateKey(entry, entries.filter((x) => x.id !== entry.id));
    const idx = entries.findIndex((x) => x.id === entry.id);
    if (idx >= 0) entries[idx] = entry; else entries.unshift(entry);
    save(); $('editor').close(); renderAll();
  });

  /* ---------- Impor / ekspor ---------- */
  function importText(text) {
    const res = C.parseAny(text);
    if (!res.entries.length) {
      $('import-note').textContent = 'Gagal: ' + (res.errors.join(' ') || 'tidak ada entri terbaca.');
      return;
    }
    const before = entries.length;
    res.entries.forEach((e) => {
      if (!e.key) e.key = C.generateKey(e, entries);
      entries.push(e);
    });
    save(); renderAll();
    const dup = C.findDuplicates(entries).length;
    $('import-note').textContent = 'Berhasil mengimpor ' + res.entries.length +
      ' entri (' + res.format + '), total sekarang ' + entries.length +
      ' (sebelumnya ' + before + ').' +
      (dup ? ' Ada ' + dup + ' pasangan duplikat — cek panel di atas.' : '') +
      (res.errors.length ? ' Catatan: ' + res.errors.join(' ') : '');
  }
  $('btn-import').addEventListener('click', () => importText($('import-text').value));
  $('import-file').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    file.text().then((text) => { $('import-text').value = text; importText(text); });
  });
  document.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.export;
      if (kind === 'bib') download('referensi.bib', C.exportBibTeX(entries), 'text/plain');
      if (kind === 'json') download('referensi.json', C.exportJSON(entries), 'application/json');
      if (kind === 'csv') download('referensi.csv', C.toCSV(entries), 'text/csv');
    });
  });
  $('btn-clear').addEventListener('click', () => {
    if (confirm('Kosongkan semua referensi? Tindakan ini tidak bisa dibatalkan.')) {
      entries = []; save(); renderAll();
    }
  });
  $('btn-sample').addEventListener('click', () => {
    entries = C.sampleData(); save(); renderAll();
  });
  $('btn-add').addEventListener('click', () => openEditor(null));
  $('btn-copy-bib').addEventListener('click', () => {
    copyText(C.bibliography(entries, style), null);
    $('copy-note').textContent = 'Daftar pustaka (' + style.toUpperCase() + ') tersalin.';
  });

  /* ---------- Inisialisasi ---------- */
  $('filter-type').innerHTML = '<option value="all">Semua tipe</option>' +
    C.TYPES.map((t) => '<option value="' + t + '">' + C.TYPE_LABEL[t] + '</option>').join('');
  $('f-type').innerHTML = C.TYPES.map((t) =>
    '<option value="' + t + '">' + C.TYPE_LABEL[t] + '</option>').join('');
  ['search', 'filter-type', 'filter-tag', 'sort', 'only-incomplete'].forEach((id) => {
    $(id).addEventListener('input', renderList);
    $(id).addEventListener('change', renderList);
  });
  $('style').addEventListener('change', () => {
    style = $('style').value; renderList(); renderBibliography();
  });
  window.addEventListener('resize', renderStats);
  save();
  renderAll();
})();
